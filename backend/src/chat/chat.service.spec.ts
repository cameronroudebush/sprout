import { setupTests } from "@backend/test/helpers.js";
setupTests();

import { ChatPromptService } from "@backend/chat/chat.prompt.service.js";
import { ChatService } from "@backend/chat/chat.service.js";
import { ChatProvider } from "@backend/chat/provider/chat.provider.js";
import { Configuration } from "@backend/config/core.js";
import { SSEService } from "@backend/sse/sse.service.js";
import { TestEntities } from "@backend/test/entities.js";
import { InternalServerErrorException } from "@nestjs/common";
import { Mocked } from "vitest";

describe("ChatService", () => {
  let service: ChatService;
  let sseService: Mocked<SSEService>;
  let promptBuilder: Mocked<ChatPromptService>;
  const user = TestEntities.user;

  beforeEach(() => {
    vi.restoreAllMocks();

    sseService = { sendToUser: vi.fn() } as unknown as Mocked<SSEService>;
    promptBuilder = {} as unknown as Mocked<ChatPromptService>;

    service = new ChatService(sseService, promptBuilder);
    Configuration.server.prompt.baseUrl = "https://generativelanguage.googleapis.com/v1beta/openai";
    Configuration.server.prompt.apiKey = "test-gemini-key";
    Configuration.server.prompt.chatModel = "gemini-chat-model";
    Configuration.server.prompt.overviewModel = "gemini-overview-model";
  });

  it("builds the provider using the configured chat model", async () => {
    const model = await service.getModel(user);
    expect(model).toBeInstanceOf(ChatProvider);
    expect(model.modelName).toBe("gemini-chat-model");
  });

  it("builds the provider using the configured overview model", async () => {
    const model = await service.getModel(user, "overview");
    expect(model).toBeInstanceOf(ChatProvider);
    expect(model.modelName).toBe("gemini-overview-model");
  });

  it("uses the custom endpoint model without selecting a provider type", async () => {
    Configuration.server.prompt.baseUrl = "https://api.example.com/v1";
    Configuration.server.prompt.apiKey = "custom-key";
    Configuration.server.prompt.chatModel = "custom-chat-model";
    Configuration.server.prompt.overviewModel = "custom-overview-model";

    const model = await service.getModel(user);
    expect(model).toBeInstanceOf(ChatProvider);
    expect(model.modelName).toBe("custom-chat-model");
  });

  it("throws when required endpoint configuration is missing", async () => {
    Configuration.server.prompt.baseUrl = "";
    await expect(service.getModel(user)).rejects.toThrow(InternalServerErrorException);
  });

  it("should route weekly email summaries through the configured overview model", async () => {
    const summary = {
      income: 1000,
      expenses: 400,
      transactionCount: 2,
      expenseCategories: [{ name: "Groceries", total: 250, count: 1 }],
    };
    const generateWeeklyEmailSummary = vi.fn().mockResolvedValue("A calm week.");
    vi.spyOn(service, "getModel").mockResolvedValue({ generateWeeklyEmailSummary } as any);

    await expect(service.generateWeeklyEmailSummary(user, summary)).resolves.toBe("A calm week.");

    expect(service.getModel).toHaveBeenCalledWith(user, "overview");
    expect(generateWeeklyEmailSummary).toHaveBeenCalledWith(summary);
  });
});
