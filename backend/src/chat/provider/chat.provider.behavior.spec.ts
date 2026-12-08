import { setupTests } from "@backend/test/helpers.js";
setupTests();

import { ChatPromptService, ChatPromptContent } from "@backend/chat/chat.prompt.service.js";
import { Colors } from "@backend/cash-flow/model/colors.js";
import { ChatTimeframe } from "@backend/chat/model/api/chat.request.dto.js";
import { ChatHistory } from "@backend/chat/model/chat.history.model.js";
import { ChatOverview } from "@backend/chat/model/chat.overview.model.js";
import { ChatOverviewType } from "@backend/chat/model/chat.overview.type.js";
import { ChatProvider, ChatModelType } from "@backend/chat/provider/chat.provider.js";
import { Configuration } from "@backend/config/core.js";
import { SSEEventType } from "@backend/sse/model/event.model.js";
import { SSEService } from "@backend/sse/sse.service.js";
import { TestEntities } from "@backend/test/entities.js";
import { BadRequestException, InternalServerErrorException } from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";
import { Mocked } from "vitest";

const sdkMocks = vi.hoisted(() => ({
  createOpenAICompatible: vi.fn(),
  chatModel: vi.fn(),
  generateText: vi.fn(),
  streamText: vi.fn(),
}));

vi.mock("@ai-sdk/openai-compatible", () => ({ createOpenAICompatible: sdkMocks.createOpenAICompatible }));
vi.mock("ai", () => ({ generateText: sdkMocks.generateText, streamText: sdkMocks.streamText }));

/** Test subclass exposes helpers while exercising the single production provider. */
class TestChatProvider extends ChatProvider {
  contentMock = vi.fn<() => Promise<string>>().mockResolvedValue("Hello Acc_0");
  streamChunks: string[] = [];
  streamError: unknown;
  streamErrors: unknown[] = [];

  constructor(sseService: SSEService, promptBuilder: ChatPromptService, user: typeof TestEntities.user, modelType: ChatModelType = "chat") {
    super(sseService, promptBuilder, user, modelType);
  }

  get modelName(): string {
    return "test-model";
  }

  // Exposes internal helpers so their branches can be asserted directly.
  public runTransform(text: string, idMap: Map<string, string>) {
    return (this as any).transformText(text, idMap);
  }
  public runInject(text: string) {
    return (this as any).injectChartColors(text);
  }
  public runEstimate(contents: ChatPromptContent[]) {
    return (this as any).estimateTokens(contents);
  }
  public runExtract(error: unknown) {
    return (this as any).extractErrorMessage(error);
  }
  public runToUserError(error: unknown) {
    return (this as any).toUserError(error);
  }
  public runIsOverloaded(error: unknown) {
    return (this as any).isOverloadedError(error);
  }
  public runIsQuota(error: unknown) {
    return (this as any).isQuotaError(error);
  }
  public get loggerContext(): string | undefined {
    return (this as any).logger.context;
  }
  public runGenerate(contents: ChatPromptContent[], idMap: Map<string, string>, retries?: number) {
    return (this as any).generateContent(contents, idMap, retries);
  }
}

describe("ChatProvider orchestration", () => {
  let provider: TestChatProvider;
  let sseService: Mocked<SSEService>;
  let promptBuilder: Mocked<ChatPromptService>;
  const user = TestEntities.user;
  const contents: ChatPromptContent[] = [{ role: "user", parts: [{ text: "prompt" }] }];

  beforeEach(() => {
    vi.restoreAllMocks();
    sdkMocks.chatModel.mockReset().mockImplementation((modelName: string) => ({ modelName }));
    sdkMocks.createOpenAICompatible.mockReset().mockReturnValue({ chatModel: sdkMocks.chatModel });
    sdkMocks.generateText.mockReset();
    sdkMocks.streamText.mockReset();

    sseService = { sendToUser: vi.fn() } as unknown as Mocked<SSEService>;
    promptBuilder = {
      buildChatPrompt: vi.fn().mockResolvedValue({ contents, idMap: new Map([["User Checking", "Acc_0"]]) }),
      buildDailyOverviewPrompt: vi.fn().mockResolvedValue({ contents, idMap: new Map() }),
      buildHoldingsOverviewPrompt: vi.fn().mockResolvedValue({ contents, idMap: new Map() }),
      buildBudgetOverviewPrompt: vi.fn().mockResolvedValue({ contents, idMap: new Map() }),
      buildWeeklyEmailSummaryPrompt: vi.fn().mockResolvedValue({ contents, idMap: new Map([["Groceries", "Cat_0"]]) }),
    } as unknown as Mocked<ChatPromptService>;

    Configuration.server.prompt.baseUrl = "https://generativelanguage.googleapis.com/v1beta/openai";
    Configuration.server.prompt.apiKey = "test-gemini-key";
    Configuration.server.prompt.chatModel = "gemini-2.5-flash";
    Configuration.server.prompt.overviewModel = "gemini-2.5-flash-lite";
    provider = new TestChatProvider(sseService, promptBuilder, user);
    sdkMocks.generateText.mockImplementation(async () => ({ text: await provider.contentMock() }));
    sdkMocks.streamText.mockImplementation(() => ({
      textStream: (async function* () {
        const nextError = provider.streamErrors.shift();
        if (nextError) throw nextError;
        if (provider.streamError) throw provider.streamError;
        yield* provider.streamChunks;
      })(),
    }));
  });

  it("should expose the model name and delegate token counting", async () => {
    expect(provider.modelName).toBe("test-model");
    expect(provider.loggerContext).toBe("service:chat:generativelanguage.googleapis.com");
    await expect(provider.countTokens(contents)).resolves.toBeGreaterThan(0);
    expect(provider.runEstimate(contents)).toBeGreaterThan(0);
  });

  it("should run the shared error classifiers", () => {
    expect(provider.runIsOverloaded({ code: 503 })).toBe(true);
    expect(provider.runIsOverloaded({ status: 503 })).toBe(true);
    expect(provider.runIsOverloaded({ statusCode: 503 })).toBe(true);
    expect(provider.runIsOverloaded({ statusCode: "503" })).toBe(true);
    expect(provider.runIsOverloaded({ status: "UNAVAILABLE" })).toBe(true);
    expect(provider.runIsOverloaded({ message: "high demand" })).toBe(true);
    expect(provider.runIsOverloaded({})).toBe(false);

    expect(provider.runIsQuota({ code: 429 })).toBe(true);
    expect(provider.runIsQuota({ status: 429 })).toBe(true);
    expect(provider.runIsQuota({ statusCode: 429 })).toBe(true);
    expect(provider.runIsQuota({ statusCode: "429" })).toBe(true);
    expect(provider.runIsQuota({ message: "You exceeded your current quota" })).toBe(true);
    expect(provider.runIsQuota({ message: "error 429" })).toBe(true);
    expect(provider.runIsQuota({})).toBe(false);
  });

  it("should extract messages from the various provider error shapes", () => {
    expect(provider.runExtract({ error: { message: "Direct error" } })).toBe("Direct error");
    expect(provider.runExtract({ responseBody: '{"error":{"message":"AI SDK error"}}' })).toBe("AI SDK error");
    expect(provider.runExtract({ responseBody: '{"reason":"unknown"}' })).toBe('{"reason":"unknown"}');
    expect(provider.runExtract({ responseBody: "raw response" })).toBe("raw response");
    expect(provider.runExtract(new Error('{"error":{"message":"API Error Msg"}}'))).toBe("API Error Msg");
    expect(
      provider.runExtract({
        error: { message: '{\n  "error": { "message": "temporarily unavailable", "status": "UNAVAILABLE" }\n}' },
      }),
    ).toBe("temporarily unavailable");
    expect(provider.runExtract({ error: { message: '{"reason":"unknown"}' } })).toBe('{"reason":"unknown"}');
    expect(provider.runExtract({ error: { message: 123 } })).toBe("123");
    expect(provider.runExtract(new Error("{ invalid json"))).toBeUndefined();
    expect(provider.runExtract(new Error("plain"))).toBeUndefined();
    expect(provider.runExtract(undefined)).toBeUndefined();
  });

  it("should convert string and empty errors to user-facing errors", () => {
    expect(provider.runToUserError("provider failure").message).toBe("provider failure");
    expect(provider.runToUserError({}).message).toBe("The chat provider failed to generate a response.");
  });

  it("should transform text and inject chart colors", () => {
    const transformed = provider.runTransform(
      "Hello Acc_0, T_0 and Cat_0",
      new Map([
        ["User Checking", "Acc_0"],
        ["Transaction", "T_0"],
        ["Groceries", "Cat_0"],
      ]),
    );
    expect(transformed).toBe("Hello User Checking, Transaction and Groceries");

    const lineChart = '```chart\n{"type":"line","series":[{"label":"Checking"}]}\n```';
    const coloredLineChart = provider.runInject(lineChart);
    expect(coloredLineChart).toContain('"color"');
    expect(coloredLineChart).not.toContain(Colors.chatCardBackgroundColor);

    const unlabeledLine = '```chart\n{"type":"line","series":[{}]}\n```';
    expect(provider.runInject(unlabeledLine)).toContain('"color"');

    const pieChart = '```chart\n{"type":"pie","data":{"Dining":100}}\n```';
    expect(provider.runInject(pieChart)).toContain('"colors"');

    const otherChart = '```chart\n{"type":"bar","data":{}}\n```';
    expect(provider.runInject(otherChart)).toContain('"type": "bar"');

    const invalid = "```chart\n{invalid}\n```";
    expect(provider.runInject(invalid)).toBe(invalid);
  });

  it("should generate and transform non-streamed content", async () => {
    await expect(provider.runGenerate(contents, new Map([["User Checking", "Acc_0"]]))).resolves.toBe("Hello User Checking");
  });

  it("should generate a weekly email summary without persisting an overview", async () => {
    const summary = {
      income: 1000,
      expenses: 400,
      transactionCount: 2,
      expenseCategories: [{ name: "Groceries", total: 250, count: 1 }],
    };
    provider.contentMock.mockResolvedValue("Your week focused on Cat_0.");

    await expect(provider.generateWeeklyEmailSummary(summary)).resolves.toBe("Your week focused on Groceries.");

    expect(promptBuilder.buildWeeklyEmailSummaryPrompt).toHaveBeenCalledWith(user, summary);
    expect(provider.contentMock).toHaveBeenCalledOnce();
  });

  it("should throw when the provider returns empty content", async () => {
    provider.contentMock.mockResolvedValue("");
    await expect(provider.runGenerate(contents, new Map())).rejects.toThrow(InternalServerErrorException);
  });

  it("should tolerate an undefined provider response", async () => {
    provider.contentMock.mockResolvedValueOnce(undefined as unknown as string);
    await expect(provider.runGenerate(contents, new Map())).rejects.toThrow(InternalServerErrorException);
  });

  it("should surface an extracted provider error message", async () => {
    provider.contentMock.mockRejectedValueOnce({ error: { message: "provider boom" } });
    await expect(provider.runGenerate(contents, new Map())).rejects.toThrow("provider boom");
  });

  it("should retry an overloaded provider and eventually succeed", async () => {
    vi.useFakeTimers();
    try {
      provider.contentMock.mockRejectedValueOnce({ code: 503, message: "high demand" }).mockResolvedValueOnce("Recovered");
      const promise = provider.runGenerate(contents, new Map());
      await vi.advanceTimersByTimeAsync(10000);
      await expect(promise).resolves.toBe("Recovered");
    } finally {
      vi.useRealTimers();
    }
  });

  it("should surface a generic failure when the provider stays overloaded", async () => {
    vi.useFakeTimers();
    try {
      provider.contentMock.mockRejectedValue({ code: 503, message: "high demand" });
      const promise = provider.runGenerate(contents, new Map());
      const rejection = expect(promise).rejects.toThrow("high demand");
      await vi.advanceTimersByTimeAsync(30000);
      await rejection;
    } finally {
      vi.useRealTimers();
    }
  });

  it("should throw a ThrottlerException when the provider reports a quota error", async () => {
    provider.contentMock.mockRejectedValue(new Error("429 Too Many Requests"));
    await expect(provider.runGenerate(contents, new Map())).rejects.toThrow(ThrottlerException);
  });

  it("should rethrow unknown provider errors untouched", async () => {
    provider.contentMock.mockRejectedValue(new Error("plain failure"));
    await expect(provider.runGenerate(contents, new Map())).rejects.toThrow("plain failure");
  });

  it("should stream chat content and notify over SSE", async () => {
    provider.streamChunks = ["Hello ", "Acc_0"];

    const chat = new ChatHistory(user, "question", "user");
    chat.update = vi.fn().mockResolvedValue(chat);

    await expect(provider.generateChatContent(chat, ChatTimeframe.threeMonths, false, true)).resolves.toBe("Hello User Checking");
    expect(chat.text).toBe("Hello User Checking");
    expect(chat.model).toBe("test-model");
    expect(sseService.sendToUser).toHaveBeenCalledWith(user, SSEEventType.CHAT, chat);
  });

  it("should skip empty chunks and avoid per-chunk SSE when not streaming", async () => {
    provider.streamChunks = ["", "chunk"];

    const chat = new ChatHistory(user, "question", "user");
    chat.update = vi.fn().mockResolvedValue(chat);

    await provider.generateChatContent(chat, ChatTimeframe.threeMonths, false, false);
    expect(chat.text).toBe("chunk");
    // Only the final update inside `finally` should notify.
    expect(sseService.sendToUser).toHaveBeenCalledTimes(1);
  });

  it("should throttle streamed SSE updates while preserving the final response", async () => {
    provider.streamChunks = ["one", "two", "three"];

    const chat = new ChatHistory(user, "question", "user");
    chat.update = vi.fn().mockResolvedValue(chat);

    await provider.generateChatContent(chat, ChatTimeframe.threeMonths, false, true);

    expect(chat.text).toBe("onetwothree");
    expect(sseService.sendToUser).toHaveBeenCalledTimes(2);
  });

  it("should notify and rethrow when streaming fails", async () => {
    provider.streamError = new Error("Stream fail");

    const chat = new ChatHistory(user, "question", "user");
    chat.update = vi.fn().mockResolvedValue(chat);

    await expect(provider.generateChatContent(chat, ChatTimeframe.threeMonths, false, true)).rejects.toThrow("Stream fail");
    expect(chat.isThinking).toBe(false);
    expect(chat.text).toBe("Stream fail");
    expect(chat.update).toHaveBeenCalled();
  });

  it("should retry an overloaded stream before sending the response", async () => {
    vi.useFakeTimers();
    try {
      provider.streamErrors = [{ code: 503, message: "high demand" }];
      provider.streamChunks = ["Recovered"];
      const chat = new ChatHistory(user, "question", "user");
      chat.update = vi.fn().mockResolvedValue(chat);

      const promise = provider.generateChatContent(chat, ChatTimeframe.threeMonths, false, true);
      await vi.advanceTimersByTimeAsync(5000);
      await expect(promise).resolves.toBe("Recovered");
    } finally {
      vi.useRealTimers();
    }
  });

  it("should send a plain provider message after streamed retries are exhausted", async () => {
    vi.useFakeTimers();
    try {
      provider.streamErrors = [
        { error: { message: '{"error":{"message":"Model is busy","status":"UNAVAILABLE"}}', code: 503 } },
        { error: { message: '{"error":{"message":"Model is busy","status":"UNAVAILABLE"}}', code: 503 } },
        { error: { message: '{"error":{"message":"Model is busy","status":"UNAVAILABLE"}}', code: 503 } },
      ];
      const chat = new ChatHistory(user, "question", "user");
      chat.update = vi.fn().mockResolvedValue(chat);

      const promise = provider.generateChatContent(chat, ChatTimeframe.threeMonths, false, true);
      const rejection = expect(promise).rejects.toThrow();
      await vi.advanceTimersByTimeAsync(30000);
      await rejection;
      expect(chat.text).toBe("Model is busy");
      expect(chat.text).not.toContain('{"');
    } finally {
      vi.useRealTimers();
    }
  });

  it("should map exhausted overloaded and quota stream errors", async () => {
    vi.useFakeTimers();
    try {
      provider.streamErrors = [
        { code: 503, message: "provider busy" },
        { code: 503, message: "provider busy" },
        { code: 503, message: "provider busy" },
      ];
      const overloadedChat = new ChatHistory(user, "question", "user");
      overloadedChat.update = vi.fn().mockResolvedValue(overloadedChat);

      const overloadedPromise = provider.generateChatContent(overloadedChat, ChatTimeframe.threeMonths, false, true);
      const overloadedRejection = expect(overloadedPromise).rejects.toThrow("provider busy");
      await vi.advanceTimersByTimeAsync(15000);
      await overloadedRejection;

      provider.streamErrors = [{ status: 429, message: "quota exceeded" }];
      const quotaChat = new ChatHistory(user, "question", "user");
      quotaChat.update = vi.fn().mockResolvedValue(quotaChat);

      await expect(provider.generateChatContent(quotaChat, ChatTimeframe.threeMonths, false, true)).rejects.toThrow(ThrottlerException);
    } finally {
      vi.useRealTimers();
    }
  });

  it("should create a new overview when none exists", async () => {
    vi.spyOn(ChatOverview, "findOne").mockResolvedValue(null);
    vi.spyOn(ChatOverview.prototype, "insert").mockImplementation(async function (this: ChatOverview) {
      return this;
    });

    const overview = await provider.generateOverview(ChatOverviewType.accounts);
    expect(overview.type).toBe(ChatOverviewType.accounts);
    expect(overview.model).toBe("test-model");
    expect(promptBuilder.buildDailyOverviewPrompt).toHaveBeenCalledWith(user);
  });

  it("should update an existing overview", async () => {
    const existing = new ChatOverview(user, "Old", ChatOverviewType.holdings);
    existing.update = vi.fn().mockResolvedValue(existing);
    vi.spyOn(ChatOverview, "findOne").mockResolvedValue(existing);

    const overview = await provider.generateOverview(ChatOverviewType.holdings);
    expect(promptBuilder.buildHoldingsOverviewPrompt).toHaveBeenCalledWith(user);
    expect(overview.text).toBe("Hello Acc_0");
    expect(existing.model).toBe("test-model");
    expect(existing.update).toHaveBeenCalled();
  });

  it("should use the budget-specific overview prompt", async () => {
    vi.spyOn(ChatOverview, "findOne").mockResolvedValue(null);
    vi.spyOn(ChatOverview.prototype, "insert").mockImplementation(async function (this: ChatOverview) {
      return this;
    });

    const year = new Date().getFullYear();
    const month = new Date().getMonth() + 1;
    const overview = await provider.generateOverview(ChatOverviewType.budgets, { year, month });

    expect(promptBuilder.buildBudgetOverviewPrompt).toHaveBeenCalledWith(user, year, month);
    expect(ChatOverview.findOne).toHaveBeenCalledWith({
      where: { user: { id: user.id }, type: ChatOverviewType.budgets, year, month },
    });
    expect(overview.type).toBe(ChatOverviewType.budgets);
  });

  it("should default budget overviews to current month", async () => {
    vi.spyOn(ChatOverview, "findOne").mockResolvedValue(null);
    vi.spyOn(ChatOverview.prototype, "insert").mockImplementation(async function (this: ChatOverview) {
      return this;
    });

    const now = new Date();
    await provider.generateOverview(ChatOverviewType.budgets);

    expect(promptBuilder.buildBudgetOverviewPrompt).toHaveBeenCalledWith(user, now.getFullYear(), now.getMonth() + 1);
  });

  it("should reject future budget overview periods before building a prompt", async () => {
    const nextMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1);

    await expect(provider.generateOverview(ChatOverviewType.budgets, { year: nextMonth.getFullYear(), month: nextMonth.getMonth() + 1 })).rejects.toThrow(
      BadRequestException,
    );
    expect(promptBuilder.buildBudgetOverviewPrompt).not.toHaveBeenCalled();
  });
});
