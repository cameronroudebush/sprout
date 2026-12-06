import { Colors } from "@backend/cash-flow/model/colors";
import { ChatPromptService, WeeklyEmailSummaryData } from "@backend/chat/chat.prompt.service";
import { ChatTimeframe } from "@backend/chat/model/api/chat.request.dto";
import { ChatProviderType } from "@backend/chat/model/chat.config.model";
import { ChatHistory } from "@backend/chat/model/chat.history.model";
import { ChatOverview } from "@backend/chat/model/chat.overview.model";
import { ChatOverviewPeriod, ChatOverviewType, isFutureChatOverviewPeriod, resolveChatOverviewPeriod } from "@backend/chat/model/chat.overview.type";
import { SSEEventType } from "@backend/sse/model/event.model";
import { SSEService } from "@backend/sse/sse.service";
import { User } from "@backend/user/model/user.model";
import { BadRequestException, InternalServerErrorException, Logger } from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";

/** The kind of generation that is being requested from a provider. */
export type ChatModelType = "chat" | "overview";

/** A single role/parts block describing prompt content sent to an LLM. */
export interface ChatPromptContent {
  role: string;
  parts: Array<{ text: string }>;
}

/** Prompt content plus the real-to-generic identifier map used for de-identification. */
export interface ChatPromptResult {
  contents: ChatPromptContent[];
  idMap: Map<string, string>;
}

/**
 * Base class for every LLM provider. It centralizes all provider agnostic behavior
 *  (prompt orchestration, streaming over SSE, de-identification, chart colors, retries
 *  and overview persistence) so concrete providers only implement their transport layer.
 */
export abstract class ChatProvider {
  protected readonly logger: Logger;

  private readonly overviewPromptBuilders: Record<ChatOverviewType, (period?: ChatOverviewPeriod) => Promise<ChatPromptResult>> = {
    [ChatOverviewType.accounts]: () => this.promptBuilder.buildDailyOverviewPrompt(this.user),
    [ChatOverviewType.holdings]: () => this.promptBuilder.buildHoldingsOverviewPrompt(this.user),
    [ChatOverviewType.budgets]: (period) => this.promptBuilder.buildBudgetOverviewPrompt(this.user, period?.year, period?.month),
  };

  constructor(
    protected readonly sseService: SSEService,
    protected readonly promptBuilder: ChatPromptService,
    protected readonly user: User,
    protected readonly modelType: ChatModelType,
    providerType: ChatProviderType,
  ) {
    this.logger = new Logger(`service:chat:${providerType}`);
  }

  /** The resolved model identifier used for outgoing requests. */
  abstract get modelName(): string;

  /** Counts the tokens the given prompt content will consume for this provider. */
  abstract countTokens(contents: ChatPromptContent[]): Promise<number>;

  /** Generates the full text response for the given prompt using the concrete provider. */
  protected abstract generateContentRequest(contents: ChatPromptContent[]): Promise<string>;

  /** Streams incremental text chunks for the given prompt using the concrete provider. */
  protected abstract generateContentStreamRequest(contents: ChatPromptContent[]): AsyncIterable<string>;

  /** Counts tokens and logs how many a content set is going to use. */
  protected async logTokens(contents: ChatPromptContent[], messageType: string) {
    const tokens = await this.countTokens(contents);
    this.logger.debug(`Generating ${messageType} using ${this.modelName} with ${tokens} tokens.`);
  }

  /** Estimates a token count from the serialized prompt, used by providers without a counting endpoint. */
  protected estimateTokens(contents: ChatPromptContent[]): number {
    return Math.ceil(JSON.stringify(contents).length / 4);
  }

  /** Helper to apply dynamic string map replacement and chart color injection. */
  protected transformText(rawText: string, idMap: Map<string, string>): string {
    let transformed = rawText;
    const sortedEntries = Array.from(idMap.entries()).sort((a, b) => b[1].length - a[1].length);
    for (const [realName, genericId] of sortedEntries) transformed = transformed.replaceAll(genericId, realName);
    return this.injectChartColors(transformed);
  }

  /** Determines if the given error indicates the provider is temporarily overloaded. */
  protected isOverloadedError(error: any): boolean {
    const message = this.extractErrorMessage(error) ?? error?.message;
    return Boolean(error?.code === 503 || error?.status === 503 || error?.status === "UNAVAILABLE" || message?.includes("high demand"));
  }

  /** Determines if the given error indicates the caller exceeded their request quota. */
  protected isQuotaError(error: any): boolean {
    return Boolean(
      error?.code === 429 || error?.status === 429 || error?.message?.includes("You exceeded your current quota") || error?.message?.includes("429"),
    );
  }

  /** Extracts a user-facing message from provider specific error shapes when possible. */
  protected extractErrorMessage(error: any): string | undefined {
    if (typeof error?.error?.message === "string") {
      const message = error.error.message.trim();
      if (message.startsWith("{")) {
        try {
          return this.extractErrorMessage(JSON.parse(message)) ?? error.error.message;
        } catch {
          /* Keep the provider message when it is not valid JSON. */
        }
      }
      return error.error.message;
    }
    if (error?.error?.message) return String(error.error.message);
    if (typeof error?.message === "string" && error.message.trim().startsWith("{")) {
      try {
        return this.extractErrorMessage(JSON.parse(error.message));
      } catch {
        /* Keep the original error when the message is not valid JSON. */
      }
    }
    return undefined;
  }

  /** Converts provider-specific failures into a plain user-facing error. */
  protected toUserError(error: unknown): Error {
    if (error instanceof Error && !this.extractErrorMessage(error)) return error;
    const message = this.extractErrorMessage(error) ?? (typeof error === "string" ? error : (error as any)?.message);
    return new Error(message || "The chat provider failed to generate a response.");
  }

  /** Executes a non-streamed generation with overload retries and shared error mapping. */
  protected async generateContent(contents: ChatPromptContent[], idMap: Map<string, string>, maxRetries = 3): Promise<string> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const response = await this.generateContentRequest(contents);
        const aiText = this.transformText(response ?? "", idMap);

        if (!aiText) throw new InternalServerErrorException("Failed to process request to LLM.");
        return aiText;
      } catch (e: any) {
        // Check if the error is a temporary 503 / High Demand issue
        const isOverloaded = this.isOverloadedError(e);

        if (isOverloaded && attempt < maxRetries) {
          const delayMs = attempt * 5000; // Exponential backoff
          this.logger.warn(`Model overloaded (503). Retrying attempt ${attempt}/${maxRetries} in ${delayMs}ms...`);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue; // Loop again
        }

        // Retries exhausted while the model is still overloaded: expose the provider's plain message.
        if (isOverloaded) throw this.toUserError(e);

        // If it's a quota error, surface a throttling exception to the caller
        if (this.isQuotaError(e)) throw new ThrottlerException("You have exceeded your request quota. Try again later.");

        throw this.toUserError(e);
      }
    }

    throw new InternalServerErrorException("Failed to generate content: retry limit reached or invalid configuration.");
  }

  /** Executes a streamed generation with the same bounded overload retry policy. */
  protected async *generateContentStream(contents: ChatPromptContent[], maxRetries = 3): AsyncIterable<string> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        for await (const chunk of this.generateContentStreamRequest(contents)) yield chunk;
        return;
      } catch (e: any) {
        if (this.isOverloadedError(e) && attempt < maxRetries) {
          const delayMs = attempt * 5000;
          this.logger.warn(`Model overloaded (503). Retrying attempt ${attempt}/${maxRetries} in ${delayMs}ms...`);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        if (this.isOverloadedError(e)) throw this.toUserError(e);
        if (this.isQuotaError(e)) throw new ThrottlerException("You have exceeded your request quota. Try again later.");
        throw this.toUserError(e);
      }
    }
  }

  /**
   * Generates chat responses for user requests.
   * @param stream If we should send the data over SSE to update the user on the fly instead of waiting for it to be done.
   */
  async generateChatContent(chat: ChatHistory, timeframe: ChatTimeframe, allowCharts: boolean, stream = true): Promise<string> {
    try {
      chat.model = this.modelName;
      const { contents, idMap } = await this.promptBuilder.buildChatPrompt(this.user, timeframe, allowCharts);
      await this.logTokens(contents, "chat response");

      let rawAccumulatedText = "";
      let lastStreamUpdate = 0;
      const streamUpdateIntervalMs = 50;
      for await (const chunkText of this.generateContentStream(contents)) {
        if (chunkText) {
          rawAccumulatedText += chunkText;
          chat.text = this.transformText(rawAccumulatedText, idMap);
          if (stream && Date.now() - lastStreamUpdate >= streamUpdateIntervalMs) {
            chat.isThinking = false;
            this.sseService.sendToUser(this.user, SSEEventType.CHAT, chat);
            lastStreamUpdate = Date.now();
          }
        }
      }

      return chat.text;
    } catch (e) {
      chat.isThinking = false;
      chat.text = this.toUserError(e).message;
      await chat.update();
      this.sseService.sendToUser(this.user, SSEEventType.CHAT, chat);
      throw e;
    } finally {
      chat.isThinking = false;
      await chat.update();
      this.sseService.sendToUser(this.user, SSEEventType.CHAT, chat);
    }
  }

  /** Single consolidated overview generator that routes prompt building by type. */
  async generateOverview(overviewType: ChatOverviewType, requestedPeriod?: ChatOverviewPeriod): Promise<ChatOverview> {
    const period = resolveChatOverviewPeriod(overviewType, requestedPeriod);
    if (period && isFutureChatOverviewPeriod(period)) throw new BadRequestException("This overview cannot be requested for a future month.");
    const promptResult = await this.overviewPromptBuilders[overviewType](period);

    await this.logTokens(promptResult.contents, `${overviewType} overview`);
    const text = await this.generateContent(promptResult.contents, promptResult.idMap);
    return this.saveOverview(text, overviewType, period);
  }

  /** Generates a one-off weekly email narrative without persisting it as a chat overview. */
  async generateWeeklyEmailSummary(summary: WeeklyEmailSummaryData): Promise<string> {
    const promptResult = await this.promptBuilder.buildWeeklyEmailSummaryPrompt(this.user, summary);
    await this.logTokens(promptResult.contents, "weekly email summary");
    return this.generateContent(promptResult.contents, promptResult.idMap);
  }

  /** Helper to upsert a chat overview by type. */
  private async saveOverview(text: string, type: ChatOverviewType, period?: ChatOverviewPeriod): Promise<ChatOverview> {
    const year = period?.year ?? 0;
    const month = period?.month ?? 0;
    let status = await ChatOverview.findOne({ where: { user: { id: this.user.id }, type, year, month } });
    if (status) {
      status.text = text;
      status.time = new Date();
      status.model = this.modelName;
      await status.update();
    } else {
      status = await new ChatOverview(this.user, text, type, new Date(), this.modelName, year, month).insert();
    }
    return status;
  }

  /** Helper function that allows us to inject colors for charts based on our supported backend colors */
  protected injectChartColors(text: string): string {
    const chartRegex = /```chart\s*([\s\S]*?)\s*```/g;
    return text.replace(chartRegex, (match, jsonString) => {
      try {
        const chartData = JSON.parse(jsonString.trim());
        if (chartData && chartData.type === "line" && Array.isArray(chartData.series)) {
          chartData.series = chartData.series.map((series: any) => ({
            ...series,
            color: Colors.getColorForFeature(series.label || "Default", [Colors.chatCardBackgroundColor]),
          }));
        } else if (chartData && chartData.type === "pie" && chartData.data) {
          const colorMapping: Record<string, string> = {};
          for (const key of Object.keys(chartData.data)) {
            colorMapping[key] = Colors.getColorForFeature(key, [Colors.chatCardBackgroundColor]);
          }
          chartData.colors = colorMapping;
        }
        return `\`\`\`chart\n${JSON.stringify(chartData, null, 2)}\n\`\`\``;
      } catch (e) {
        return match;
      }
    });
  }
}
