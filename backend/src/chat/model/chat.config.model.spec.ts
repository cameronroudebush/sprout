import { setupTests } from "@backend/test/helpers.js";
setupTests();

import { ChatConfig, resolveChatProviderConfig } from "@backend/chat/model/chat.config.model.js";

describe("ChatConfig", () => {
  it("requires endpoint, API key, chat model, and overview model", () => {
    const config = new ChatConfig();
    expect(config.enabled).toBe(false);

    config.baseUrl = "https://api.example.com/v1";
    config.apiKey = "test-key";
    config.chatModel = "chat-model";
    expect(config.enabled).toBe(false);

    config.overviewModel = "overview-model";
    expect(config.enabled).toBe(true);
  });

  it("recognizes OpenCode endpoints for gateway session headers", () => {
    expect(
      resolveChatProviderConfig({
        baseUrl: "https://opencode.ai/zen/go/v1",
        apiKey: "test-key",
        chatModel: "chat-model",
        overviewModel: "overview-model",
      }).isOpenCode,
    ).toBe(true);
    expect(
      resolveChatProviderConfig({
        baseUrl: "https://api.example.com/v1",
        apiKey: "test-key",
        chatModel: "chat-model",
        overviewModel: "overview-model",
      }).isOpenCode,
    ).toBe(false);
  });

  it("resolves empty configuration values safely", () => {
    expect(resolveChatProviderConfig({})).toMatchObject({
      baseUrl: "",
      apiKey: undefined,
      chatModel: "",
      overviewModel: "",
      isOpenCode: false,
      providerName: "custom",
      enabled: false,
    });
  });

  it("should retain chat limits and start disabled without endpoint settings", () => {
    const chat = new ChatConfig();
    expect(chat.maxChatHistory).toBe(10);
    expect(chat.chatRateLimit).toMatchObject({ requests: 30, windowMs: 14_400_000 });
    expect(chat.requestTimeoutMs).toBe(180_000);
    expect(chat.baseUrl).toBe("");
    expect(chat.chatModel).toBe("");
    expect(chat.overviewModel).toBe("");
    expect(chat.enabled).toBe(false);
  });
});
