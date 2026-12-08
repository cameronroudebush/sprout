import { ConfigurationMetadata } from "@backend/config/model/configuration.metadata";

/** Values used to resolve the shared OpenAI-compatible chat endpoint. */
export interface ChatConfigValues {
  baseUrl?: string;
  apiKey?: string;
  chatModel?: string;
  overviewModel?: string;
}

/** Normalized settings consumed by the shared OpenAI-compatible provider. */
export interface ResolvedChatProviderConfig {
  baseUrl: string;
  apiKey?: string;
  chatModel: string;
  overviewModel: string;
  isOpenCode: boolean;
  providerName: string;
  enabled: boolean;
}

/** Resolves the endpoint and recognizes OpenCode's gateway-specific session behavior. */
export function resolveChatProviderConfig(config: ChatConfigValues): ResolvedChatProviderConfig {
  const baseUrl = config.baseUrl?.trim() ?? "";
  const apiKey = config.apiKey?.trim();
  const chatModel = config.chatModel?.trim() ?? "";
  const overviewModel = config.overviewModel?.trim() ?? "";

  let endpointHost: string | undefined;
  try {
    endpointHost = baseUrl ? new URL(baseUrl).hostname.toLowerCase() : undefined;
  } catch {
    // ChatProvider reports invalid endpoint URLs as a configuration error.
  }

  const isOpenCode = endpointHost === "opencode.ai";
  const enabled = Boolean(baseUrl && apiKey && chatModel && overviewModel);
  return {
    baseUrl,
    apiKey,
    chatModel,
    overviewModel,
    isOpenCode,
    providerName: endpointHost ?? "custom",
    enabled,
  };
}

/** Per-user chat request rate limit. */
export class ChatRateLimitConfig {
  @ConfigurationMetadata.assign({ comment: "Maximum number of chat requests allowed per user during the rate limit window." })
  requests: number = 30;

  @ConfigurationMetadata.assign({ comment: "Duration of the per-user chat rate limit window in milliseconds." })
  windowMs: number = 4 * 60 * 60 * 1000;
}

/** Contains LLM configuration options */
export class ChatConfig {
  @ConfigurationMetadata.assign({
    comment: "The number of chats that should be included in context and kept in the db. We will remove anything over this number.",
  })
  maxChatHistory: number = 10;

  @ConfigurationMetadata.assign({ comment: "Rate limit for chat requests." })
  chatRateLimit = new ChatRateLimitConfig();

  @ConfigurationMetadata.assign({
    comment: [
      "Required OpenAI-compatible chat-completions base URL.",
      "Use the endpoint prefix, not the /chat/completions path (for example https://generativelanguage.googleapis.com/v1beta/openai).",
    ],
  })
  baseUrl: string = "";

  @ConfigurationMetadata.assign({ comment: "Required API key for the configured compatible endpoint." })
  apiKey?: string;

  @ConfigurationMetadata.assign({ comment: "Required model identifier for chat conversations." })
  chatModel: string = "";

  @ConfigurationMetadata.assign({ comment: "Required model identifier for overviews." })
  overviewModel: string = "";

  @ConfigurationMetadata.assign({ comment: "Maximum duration for a chat generation request, in milliseconds." })
  requestTimeoutMs: number = 180_000;

  /** Returns normalized endpoint, credentials, and model selection for current config. */
  get resolvedProvider(): ResolvedChatProviderConfig {
    return resolveChatProviderConfig(this);
  }

  /** Returns if AI chat is enabled. */
  get enabled() {
    return this.resolvedProvider.enabled;
  }
}
