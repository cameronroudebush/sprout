import { Colors } from "@backend/cash-flow/model/colors";
import { ChatPromptService, WeeklyEmailSummaryData, type ChatPromptContent, type ChatPromptResult } from "@backend/chat/chat.prompt.service";
import { ChatTimeframe } from "@backend/chat/model/api/chat.request.dto";
import { ChatHistory } from "@backend/chat/model/chat.history.model";
import { ChatOverview } from "@backend/chat/model/chat.overview.model";
import { ChatOverviewPeriod, ChatOverviewType, isFutureChatOverviewPeriod, resolveChatOverviewPeriod } from "@backend/chat/model/chat.overview.type";
import { resolveChatProviderConfig } from "@backend/chat/model/chat.config.model";
import { Configuration } from "@backend/config/core";
import { SSEEventType } from "@backend/sse/model/event.model";
import { SSEService } from "@backend/sse/sse.service";
import { User } from "@backend/user/model/user.model";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText, streamText, type LanguageModel, type ModelMessage } from "ai";
import { BadRequestException, InternalServerErrorException, Logger } from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";
import { createHash } from "crypto";

/** The kind of generation requested from the selected model. */
export type ChatModelType = "chat" | "overview";

/** Chat prompting, streaming, persistence, and provider transport through the AI SDK. */
export class ChatProvider {
  private readonly logger: Logger;
  private readonly model: LanguageModel;
  private readonly typeName: string;
  private readonly overviewPromptBuilders: Record<ChatOverviewType, (period?: ChatOverviewPeriod) => Promise<ChatPromptResult>> = {
    [ChatOverviewType.accounts]: () => this.promptBuilder.buildDailyOverviewPrompt(this.user),
    [ChatOverviewType.holdings]: () => this.promptBuilder.buildHoldingsOverviewPrompt(this.user),
    [ChatOverviewType.budgets]: (period) => this.promptBuilder.buildBudgetOverviewPrompt(this.user, period?.year, period?.month),
  };

  /** Configures the selected compatible endpoint and model for this user and request type. */
  constructor(
    private readonly sseService: SSEService,
    private readonly promptBuilder: ChatPromptService,
    private readonly user: User,
    modelType: ChatModelType,
  ) {
    const config = resolveChatProviderConfig(Configuration.server.prompt);
    this.logger = new Logger(`service:chat:${config.providerName}`);

    if (!config.enabled) throw new BadRequestException("Configure baseUrl, apiKey, chatModel, and overviewModel to enable chat.");

    let endpoint: URL;
    try {
      endpoint = new URL(config.baseUrl);
      if (endpoint.protocol !== "https:" && endpoint.protocol !== "http:") throw new Error("Unsupported endpoint protocol");
    } catch {
      throw new BadRequestException("The configured LLM baseUrl must be a valid HTTP or HTTPS URL.");
    }

    this.typeName = modelType === "overview" ? config.overviewModel : config.chatModel;

    const headers: Record<string, string> = {};
    if (config.isOpenCode) {
      // OpenCode gateways use this stable, pseudonymous value for session routing and prompt caching.
      headers["User-Agent"] = "sprout/1.0";
      headers["x-opencode-session"] = createHash("sha256").update(`${user.id}:${modelType}`).digest("hex");
    }

    const provider = createOpenAICompatible({
      name: "sprout",
      baseURL: endpoint.toString().replace(/\/+$/, ""),
      apiKey: config.apiKey,
      headers,
    });
    this.model = provider.chatModel(this.typeName);
  }

  /** Returns configured model identifier used in requests and persisted chat records. */
  get modelName(): string {
    return this.typeName;
  }

  /** Generates chat responses, progressively sending updates over SSE when enabled. */
  async generateChatContent(chat: ChatHistory, timeframe: ChatTimeframe, allowCharts: boolean, stream = true, abortSignal?: AbortSignal): Promise<string> {
    try {
      chat.model = this.modelName;
      const { contents, idMap } = await this.promptBuilder.buildChatPrompt(this.user, timeframe, allowCharts);
      await this.logTokens(contents, "chat response");

      let rawText = "";
      let lastStreamUpdate = 0;
      for await (const chunk of this.generateContentStream(contents, abortSignal)) {
        if (!chunk) continue;
        rawText += chunk;
        chat.text = this.transformText(rawText, idMap);
        if (stream && Date.now() - lastStreamUpdate >= 50) {
          chat.isThinking = false;
          this.sseService.sendToUser(this.user, SSEEventType.CHAT, chat);
          lastStreamUpdate = Date.now();
        }
      }
      return chat.text;
    } catch (error) {
      if (abortSignal?.aborted) throw error;
      chat.isThinking = false;
      chat.text = this.toUserError(error).message;
      await chat.update();
      this.sseService.sendToUser(this.user, SSEEventType.CHAT, chat);
      throw error;
    } finally {
      if (!abortSignal?.aborted) {
        chat.isThinking = false;
        await chat.update();
        this.sseService.sendToUser(this.user, SSEEventType.CHAT, chat);
      }
    }
  }

  /** Builds an overview prompt, generates its response, and inserts or updates its record. */
  async generateOverview(overviewType: ChatOverviewType, requestedPeriod?: ChatOverviewPeriod): Promise<ChatOverview> {
    const period = resolveChatOverviewPeriod(overviewType, requestedPeriod);
    if (period && isFutureChatOverviewPeriod(period)) throw new BadRequestException("This overview cannot be requested for a future month.");

    const { contents, idMap } = await this.overviewPromptBuilders[overviewType](period);
    await this.logTokens(contents, `${overviewType} overview`);
    const text = await this.generateContent(contents, idMap);

    const year = period?.year ?? 0;
    const month = period?.month ?? 0;
    let overview = await ChatOverview.findOne({ where: { user: { id: this.user.id }, type: overviewType, year, month } });
    if (overview) {
      overview.text = text;
      overview.time = new Date();
      overview.model = this.modelName;
      await overview.update();
    } else {
      overview = await new ChatOverview(this.user, text, overviewType, new Date(), this.modelName, year, month).insert();
    }
    return overview;
  }

  /** Generates a weekly email narrative without creating a chat overview record. */
  async generateWeeklyEmailSummary(summary: WeeklyEmailSummaryData): Promise<string> {
    const { contents, idMap } = await this.promptBuilder.buildWeeklyEmailSummaryPrompt(this.user, summary);
    await this.logTokens(contents, "weekly email summary");
    return this.generateContent(contents, idMap);
  }

  /** The AI SDK has no provider-neutral token-count endpoint; estimate across providers. */
  async countTokens(contents: ChatPromptContent[]): Promise<number> {
    return this.estimateTokens(contents);
  }

  /** Logs an estimated token count before sending a prompt. */
  private async logTokens(contents: ChatPromptContent[], label: string): Promise<void> {
    this.logger.debug(`Generating ${label} using ${this.modelName} with ${await this.countTokens(contents)} tokens.`);
  }

  /** Estimates token usage from serialized prompt size when provider counting is unavailable. */
  private estimateTokens(contents: ChatPromptContent[]): number {
    return Math.ceil(JSON.stringify(contents).length / 4);
  }

  /** Generates text, retries temporary overloads, and restores de-identified names. */
  private async generateContent(contents: ChatPromptContent[], idMap: Map<string, string>, maxRetries = 3): Promise<string> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const { text } = await generateText({ model: this.model, ...this.toPrompt(contents) });
        const result = this.transformText(text ?? "", idMap);
        if (!result) throw new InternalServerErrorException("Failed to process request to LLM.");
        return result;
      } catch (error) {
        if (this.isOverloadedError(error) && attempt < maxRetries) {
          const delay = attempt * 5000;
          this.logger.warn(`Model overloaded (503). Retrying attempt ${attempt}/${maxRetries} in ${delay}ms...`);
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        this.throwProviderError(error);
      }
    }
    throw new InternalServerErrorException("Failed to generate content: retry limit reached or invalid configuration.");
  }

  /** Streams text chunks and retries when the provider reports temporary overload. */
  private async *generateContentStream(contents: ChatPromptContent[], abortSignal?: AbortSignal, maxRetries = 3): AsyncIterable<string> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const { textStream } = streamText({ model: this.model, ...this.toPrompt(contents), abortSignal });
        yield* textStream;
        return;
      } catch (error) {
        if (abortSignal?.aborted) throw error;
        if (this.isOverloadedError(error) && attempt < maxRetries) {
          const delay = attempt * 5000;
          this.logger.warn(`Model overloaded (503). Retrying attempt ${attempt}/${maxRetries} in ${delay}ms...`);
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        this.throwProviderError(error);
      }
    }
  }

  /** Maps quota and provider failures to exceptions suitable for chat callers. */
  private throwProviderError(error: unknown): never {
    if (this.isOverloadedError(error)) throw this.toUserError(error);
    if (this.isQuotaError(error)) throw new ThrottlerException("You have exceeded your request quota. Try again later.");
    throw this.toUserError(error);
  }

  /** Detects temporary overload responses across AI SDK and provider error shapes. */
  private isOverloadedError(error: any): boolean {
    const status = error?.statusCode ?? error?.status ?? error?.code;
    const message = this.extractErrorMessage(error) ?? error?.message;
    return Boolean(status === 503 || status === "503" || error?.status === "UNAVAILABLE" || message?.includes("high demand"));
  }

  /** Detects provider quota responses so callers receive a throttling error. */
  private isQuotaError(error: any): boolean {
    const status = error?.statusCode ?? error?.status ?? error?.code;
    return Boolean(status === 429 || status === "429" || error?.message?.includes("You exceeded your current quota") || error?.message?.includes("429"));
  }

  /** Extracts useful provider text from AI SDK response bodies and nested errors. */
  private extractErrorMessage(error: any): string | undefined {
    if (typeof error?.responseBody === "string") {
      try {
        return this.extractErrorMessage(JSON.parse(error.responseBody)) ?? error.responseBody;
      } catch {
        return error.responseBody;
      }
    }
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

  /** Converts provider-specific errors into plain errors with user-facing messages. */
  private toUserError(error: unknown): Error {
    if (error instanceof Error && !this.extractErrorMessage(error)) return error;
    const message = this.extractErrorMessage(error) ?? (typeof error === "string" ? error : (error as any)?.message);
    return new Error(message || "The chat provider failed to generate a response.");
  }

  /** Restores de-identified names and injects chart colors into generated text. */
  private transformText(rawText: string, idMap: Map<string, string>): string {
    let text = rawText;
    const entries = Array.from(idMap.entries()).sort((a, b) => b[1].length - a[1].length);
    for (const [realName, genericId] of entries) text = text.replaceAll(genericId, realName);
    return this.injectChartColors(text);
  }

  /** Adds Sprout palette colors to line and pie chart blocks when their JSON is valid. */
  private injectChartColors(text: string): string {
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
          const colors: Record<string, string> = {};
          for (const key of Object.keys(chartData.data)) colors[key] = Colors.getColorForFeature(key, [Colors.chatCardBackgroundColor]);
          chartData.colors = colors;
        }
        return `\`\`\`chart\n${JSON.stringify(chartData, null, 2)}\n\`\`\``;
      } catch {
        return match;
      }
    });
  }

  /** Moves trusted system content to AI SDK instructions and converts remaining prompt messages. */
  private toPrompt(contents: ChatPromptContent[]): { instructions?: string; messages: ModelMessage[] } {
    const instructions: string[] = [];
    const messages: ModelMessage[] = [];

    for (const content of contents) {
      const role = content.role === "model" ? "assistant" : content.role;
      const text = content.parts.map((part) => part.text).join("\n");
      if (role === "system") {
        instructions.push(text);
        continue;
      }
      if (role !== "user" && role !== "assistant") {
        throw new Error(`Unsupported chat message role: ${content.role}`);
      }
      messages.push({ role, content: text });
    }

    const systemInstructions = instructions.join("\n\n");
    return { instructions: systemInstructions || undefined, messages };
  }
}
