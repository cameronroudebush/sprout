import { setupTests } from "@backend/test/helpers.js";
setupTests();

import { ChatPromptService } from "@backend/chat/chat.prompt.service.js";
import { ChatTimeframe } from "@backend/chat/model/api/chat.request.dto.js";
import { ChatHistory } from "@backend/chat/model/chat.history.model.js";
import { ChatOverview } from "@backend/chat/model/chat.overview.model.js";
import { ChatOverviewType } from "@backend/chat/model/chat.overview.type.js";
import { ChatProvider } from "@backend/chat/provider/chat.provider.js";
import { Configuration } from "@backend/config/core.js";
import { SSEEventType } from "@backend/sse/model/event.model.js";
import { SSEService } from "@backend/sse/sse.service.js";
import { TestEntities } from "@backend/test/entities.js";
import { BadRequestException, InternalServerErrorException } from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";
import { Mocked } from "vitest";

const mocks = vi.hoisted(() => ({
  createOpenAICompatible: vi.fn(),
  chatModel: vi.fn(),
  generateText: vi.fn(),
  streamText: vi.fn(),
}));

vi.mock("@ai-sdk/openai-compatible", () => ({ createOpenAICompatible: mocks.createOpenAICompatible }));
vi.mock("ai", () => ({ generateText: mocks.generateText, streamText: mocks.streamText }));

const contents = [
  { role: "system", parts: [{ text: "Follow financial prompt instructions." }] },
  { role: "user", parts: [{ text: "hello" }] },
  { role: "model", parts: [{ text: "prior" }, { text: "answer" }] },
  { role: "user", parts: [{ text: "again" }] },
];

describe("ChatProvider", () => {
  let provider: ChatProvider;
  let sseService: Mocked<SSEService>;
  let promptBuilder: Mocked<ChatPromptService>;
  const user = TestEntities.user;

  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.chatModel.mockReset().mockImplementation((modelName: string) => ({ modelName }));
    mocks.createOpenAICompatible.mockReset().mockReturnValue({ chatModel: mocks.chatModel });
    mocks.generateText.mockReset().mockResolvedValue({ text: "Generated answer" });
    mocks.streamText.mockReset();

    sseService = { sendToUser: vi.fn() } as unknown as Mocked<SSEService>;
    promptBuilder = {
      buildChatPrompt: vi.fn().mockResolvedValue({ contents, idMap: new Map() }),
      buildDailyOverviewPrompt: vi.fn().mockResolvedValue({ contents, idMap: new Map() }),
      buildHoldingsOverviewPrompt: vi.fn().mockResolvedValue({ contents, idMap: new Map() }),
    } as unknown as Mocked<ChatPromptService>;
    Configuration.server.prompt.baseUrl = "https://generativelanguage.googleapis.com/v1beta/openai";
    Configuration.server.prompt.apiKey = "test-gemini-key";
    Configuration.server.prompt.chatModel = "gemini-2.5-flash";
    Configuration.server.prompt.overviewModel = "gemini-2.5-flash-lite";

    provider = new ChatProvider(sseService, promptBuilder, user, "chat");
  });

  it("configures the selected compatible endpoint and chat model", () => {
    expect(provider.modelName).toBe(Configuration.server.prompt.chatModel);
    expect(mocks.createOpenAICompatible).toHaveBeenCalledWith({
      name: "sprout",
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
      apiKey: "test-gemini-key",
      headers: {},
    });
    expect(mocks.chatModel).toHaveBeenCalledWith(Configuration.server.prompt.chatModel);
  });

  it("configures OpenCode Go endpoint and pseudonymous routing headers", () => {
    Configuration.server.prompt.baseUrl = "https://opencode.ai/zen/go/v1";
    Configuration.server.prompt.apiKey = "test-opencode-key";
    Configuration.server.prompt.chatModel = "opencode-chat-model";
    Configuration.server.prompt.overviewModel = "opencode-overview-model";
    const goProvider = new ChatProvider(sseService, promptBuilder, user, "chat");
    const config = mocks.createOpenAICompatible.mock.calls.at(-1)?.[0];
    const sessionId = config.headers["x-opencode-session"];
    const overviewProvider = new ChatProvider(sseService, promptBuilder, user, "overview");
    const overviewSessionId = mocks.createOpenAICompatible.mock.calls.at(-1)?.[0].headers["x-opencode-session"];

    expect(config).toMatchObject({
      name: "sprout",
      baseURL: "https://opencode.ai/zen/go/v1",
      apiKey: "test-opencode-key",
      headers: {
        "User-Agent": "sprout/1.0",
        "x-opencode-session": expect.stringMatching(/^[a-f0-9]{64}$/),
      },
    });
    expect(overviewSessionId).not.toBe(sessionId);
    expect(mocks.chatModel).toHaveBeenCalledWith(Configuration.server.prompt.chatModel);
    expect(mocks.chatModel).toHaveBeenCalledWith(Configuration.server.prompt.overviewModel);
    expect(goProvider.modelName).toBe(Configuration.server.prompt.chatModel);
    expect(overviewProvider.modelName).toBe(Configuration.server.prompt.overviewModel);
  });

  it("selects the overview model for its configured endpoint", () => {
    Configuration.server.prompt.baseUrl = "https://opencode.ai/zen/v1";
    Configuration.server.prompt.apiKey = "test-opencode-key";
    Configuration.server.prompt.chatModel = "opencode-chat-model";
    Configuration.server.prompt.overviewModel = "opencode-overview-model";
    const zenProvider = new ChatProvider(sseService, promptBuilder, user, "overview");

    expect(zenProvider.modelName).toBe(Configuration.server.prompt.overviewModel);
    expect(mocks.createOpenAICompatible.mock.calls.at(-1)?.[0]).toMatchObject({
      name: "sprout",
      baseURL: "https://opencode.ai/zen/v1",
    });
  });

  it("requires all compatible endpoint settings", () => {
    Configuration.server.prompt.apiKey = "";
    expect(() => new ChatProvider(sseService, promptBuilder, user, "chat")).toThrow(BadRequestException);
  });

  it("uses a custom compatible endpoint and selected models", () => {
    Configuration.server.prompt.baseUrl = "http://localhost:11434/v1/";
    Configuration.server.prompt.apiKey = "local-api-key";
    Configuration.server.prompt.chatModel = "local-chat";
    Configuration.server.prompt.overviewModel = "local-overview";

    const customProvider = new ChatProvider(sseService, promptBuilder, user, "overview");

    expect(customProvider.modelName).toBe("local-overview");
    expect(mocks.createOpenAICompatible).toHaveBeenLastCalledWith({
      name: "sprout",
      baseURL: "http://localhost:11434/v1",
      apiKey: "local-api-key",
      headers: {},
    });
  });

  it("rejects endpoint URLs that do not use HTTP or HTTPS", () => {
    Configuration.server.prompt.baseUrl = "ftp://example.com/v1";
    mocks.createOpenAICompatible.mockClear();

    expect(() => new ChatProvider(sseService, promptBuilder, user, "chat")).toThrow(BadRequestException);
    expect(mocks.createOpenAICompatible).not.toHaveBeenCalled();
  });

  it("estimates prompt token count", async () => {
    await expect(provider.countTokens(contents)).resolves.toBeGreaterThan(0);
  });

  it("generates non-streamed overviews and maps model roles", async () => {
    vi.spyOn(ChatOverview, "findOne").mockResolvedValue(null);
    vi.spyOn(ChatOverview.prototype, "insert").mockImplementation(async function (this: ChatOverview) {
      return this;
    });

    const overview = await provider.generateOverview(ChatOverviewType.accounts);

    expect(overview.text).toBe("Generated answer");
    expect(mocks.generateText).toHaveBeenCalledWith({
      model: { modelName: Configuration.server.prompt.chatModel },
      instructions: "Follow financial prompt instructions.",
      messages: [
        { role: "user", content: "hello" },
        { role: "assistant", content: "prior\nanswer" },
        { role: "user", content: "again" },
      ],
    });
  });

  it("streams chat through AI SDK and sends SSE updates", async () => {
    mocks.streamText.mockReturnValue({
      textStream: (async function* () {
        yield "Hello ";
        yield "there";
      })(),
    });
    const chat = new ChatHistory(user, "question", "user");
    chat.update = vi.fn().mockResolvedValue(chat);

    await expect(provider.generateChatContent(chat, ChatTimeframe.threeMonths, false, true)).resolves.toBe("Hello there");
    expect(sseService.sendToUser).toHaveBeenCalledWith(user, SSEEventType.CHAT, chat);
    expect(mocks.streamText).toHaveBeenCalledWith(expect.objectContaining({ model: { modelName: Configuration.server.prompt.chatModel } }));
  });

  it("passes cancellation to the AI SDK and skips final updates after an abort", async () => {
    const abortController = new AbortController();
    mocks.streamText.mockReturnValue({
      textStream: (async function* () {
        throw abortController.signal.reason;
      })(),
    });
    const chat = new ChatHistory(user, "question", "user");
    chat.update = vi.fn().mockResolvedValue(chat);
    abortController.abort(new Error("request timed out"));

    await expect(provider.generateChatContent(chat, ChatTimeframe.threeMonths, false, true, abortController.signal)).rejects.toThrow("request timed out");

    expect(mocks.streamText).toHaveBeenCalledWith(expect.objectContaining({ abortSignal: abortController.signal }));
    expect(chat.update).not.toHaveBeenCalled();
    expect(sseService.sendToUser).not.toHaveBeenCalled();
  });

  it("maps AI SDK quota errors to throttling errors", async () => {
    const error = Object.assign(new Error("Request failed"), {
      statusCode: 429,
      responseBody: JSON.stringify({ error: { message: "rate limited" } }),
    });
    mocks.generateText.mockRejectedValueOnce(error);
    vi.spyOn(ChatOverview, "findOne").mockResolvedValue(null);

    await expect(provider.generateOverview(ChatOverviewType.accounts)).rejects.toThrow(ThrottlerException);
  });

  it("rejects empty generated content", async () => {
    mocks.generateText.mockResolvedValueOnce({ text: "" });
    vi.spyOn(ChatOverview, "findOne").mockResolvedValue(null);

    await expect(provider.generateOverview(ChatOverviewType.accounts)).rejects.toThrow(InternalServerErrorException);
  });

  it("rejects message roles not supported by the AI SDK chat API", async () => {
    promptBuilder.buildDailyOverviewPrompt.mockResolvedValueOnce({
      contents: [{ role: "function", parts: [{ text: "unsupported" }] }],
      idMap: new Map(),
    });
    vi.spyOn(ChatOverview, "findOne").mockResolvedValue(null);

    await expect(provider.generateOverview(ChatOverviewType.accounts)).rejects.toThrow("Unsupported chat message role: function");
  });
});
