import { ChatPromptService, WeeklyEmailSummaryData } from "@backend/chat/chat.prompt.service";
import { resolveChatProviderConfig } from "@backend/chat/model/chat.config.model";
import { ChatModelType, ChatProvider } from "@backend/chat/provider/chat.provider";
import { Configuration } from "@backend/config/core";
import { SSEService } from "@backend/sse/sse.service";
import { User } from "@backend/user/model/user.model";
import { Injectable, InternalServerErrorException } from "@nestjs/common";

/** A service that provides reusable functions to LLM prompting capabilities */
@Injectable()
export class ChatService {
  constructor(
    private readonly sseService: SSEService,
    private readonly promptBuilder: ChatPromptService,
  ) {}

  /**
   * Gets the provider for the given user's LLM configuration.
   * @param modelType The type of model we want to use based on the configuration. Allows more complex
   *  models to be used for chat while overviews can use more basic ones, if configured so. By default, they use the same.
   */
  async getModel(user: User, modelType: ChatModelType = "chat"): Promise<ChatProvider> {
    const config = resolveChatProviderConfig(Configuration.server.prompt);
    if (!config.enabled) {
      throw new InternalServerErrorException("Invalid LLM model configuration");
    }
    return new ChatProvider(this.sseService, this.promptBuilder, user, modelType);
  }

  /** Generates a short, non-persisted email narrative with the configured overview model. */
  async generateWeeklyEmailSummary(user: User, summary: WeeklyEmailSummaryData): Promise<string> {
    const model = await this.getModel(user, "overview");
    return model.generateWeeklyEmailSummary(summary);
  }
}
