import { AuthGuard } from "@backend/auth/guard/auth.guard";
import { ChatService } from "@backend/chat/chat.service";
import { ChatRequestDTO } from "@backend/chat/model/api/chat.request.dto";
import { ChatHistory } from "@backend/chat/model/chat.history.model";
import { ChatOverview } from "@backend/chat/model/chat.overview.model";
import { ChatOverviewPeriod, ChatOverviewType, isFutureChatOverviewPeriod, resolveChatOverviewPeriod } from "@backend/chat/model/chat.overview.type";
import { Configuration } from "@backend/config/core";
import { EnabledGuard } from "@backend/config/guard/enabled.guard";
import { CurrentUser } from "@backend/core/decorator/current-user.decorator";
import { SSEEventType } from "@backend/sse/model/event.model";
import { SSEService } from "@backend/sse/sse.service";
import { User } from "@backend/user/model/user.model";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  Logger,
  ParseEnumPipe,
  ParseIntPipe,
  Post,
  Query,
  RequestTimeoutException,
} from "@nestjs/common";
import { ApiBody, ApiConflictResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags, ApiTooManyRequestsResponse } from "@nestjs/swagger";
import { ThrottlerException, ThrottlerStorage } from "@nestjs/throttler";
import { CronExpressionParser } from "cron-parser";
import { startCase } from "lodash-es";

/** This controller provides the endpoint for chatting with LLM's */
@Controller("chat")
@ApiTags("Chat")
@AuthGuard.attach()
export class ChatController {
  private readonly logger = new Logger("controller:chat");

  constructor(
    private readonly chatService: ChatService,
    private readonly sseService: SSEService,
    @Inject(ThrottlerStorage) private readonly throttlerStorage: ThrottlerStorage,
  ) {}

  @Post("new")
  @ApiOperation({ summary: "Utilizes the LLM prompt engine to help you discuss your finances." })
  @ApiBody({ type: ChatRequestDTO })
  @ApiOkResponse({ description: "Returns the generated text from the prompt." })
  @ApiConflictResponse({ description: "Thrown if the LLM is already running a request for the current user." })
  @ApiTooManyRequestsResponse({ description: "Thrown if the user exceeds the chat request limit." })
  @EnabledGuard.attachDemoMode()
  async new(@CurrentUser() user: User, @Body() data: ChatRequestDTO) {
    const { requests, windowMs } = Configuration.server.prompt.chatRateLimit;
    const rateLimit = await this.throttlerStorage.increment(`chat:${user.id}`, windowMs, requests, windowMs, "chat");
    if (rateLimit.isBlocked || rateLimit.totalHits > requests) throw new ThrottlerException("You have exceeded the chat request limit. Try again later.");

    const isLoading = await ChatHistory.count({ where: { user: { id: user.id }, isThinking: true } });
    if (isLoading > 0) throw new ConflictException("A request is already running. Please try again later");
    if (data.message.trim() === "") throw new BadRequestException("No valid message given");

    this.sseService.sendToUser(user, SSEEventType.CHAT, await new ChatHistory(user, data.message, "user").insert());
    const chat = await new ChatHistory(user, ChatHistory.DEFAULT_MODEL_TEXT, "model", undefined, true).insert();
    this.sseService.sendToUser(user, SSEEventType.CHAT, chat);

    const timeoutMs = Configuration.server.prompt.requestTimeoutMs ?? 180_000;
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    let timeoutError: RequestTimeoutException | undefined;
    const abortController = new AbortController();
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        timeoutError = new RequestTimeoutException("The request to the LLM timed out.");
        abortController.abort(timeoutError);
        reject(timeoutError);
      }, timeoutMs);
    });

    try {
      // Acquire the model inside the guarded block so misconfiguration (e.g. a missing
      // API key, which throws a BadRequestException) still clears the pending state.
      const model = await this.chatService.getModel(user, "chat");
      chat.model = model.modelName;
      if (chat.isThinking) await chat.update();

      // Race the generation against the timeout
      return await Promise.race([model.generateChatContent(chat, data.timeframe, data.allowCharts ?? true, true, abortController.signal), timeoutPromise]);
    } catch (error: any) {
      const requestError = timeoutError ?? error;
      // If the timeout wins (or an unhandled error bubbles up), clean up the pending state
      if (chat.isThinking) {
        chat.isThinking = false;
        chat.text = requestError?.message || "An unexpected timeout or error occurred.";
        await chat.update();
        this.sseService.sendToUser(user, SSEEventType.CHAT, chat);
      }
      throw requestError;
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  @Get("history")
  @ApiOperation({ summary: "Returns the chat history for previous LLM conversations." })
  @ApiOkResponse({ description: "Returns the chat history", type: [ChatHistory] })
  async history(@CurrentUser() user: User) {
    return await ChatHistory.find({ where: { user: { id: user.id } }, order: { time: "DESC" } });
  }

  @Get("overview")
  @AuthGuard.requireWrite()
  @ApiOperation({ summary: "Returns the financial overview for the user based on the specified overview type." })
  @ApiQuery({
    name: "type",
    enum: ChatOverviewType,
    required: false,
    description: "The type of overview to retrieve (defaults to 'accounts').",
  })
  @ApiQuery({ name: "year", required: false, type: Number, description: "Year for monthly budget overviews." })
  @ApiQuery({ name: "month", required: false, type: Number, description: "Month (1-12) for monthly budget overviews." })
  @ApiOkResponse({ description: "Returns the requested chat overview.", type: ChatOverview })
  async getOverview(
    @CurrentUser() user: User,
    @Query("type", new ParseEnumPipe(ChatOverviewType, { optional: true })) type: ChatOverviewType = ChatOverviewType.accounts,
    @Query("year", new ParseIntPipe({ optional: true })) year?: number,
    @Query("month", new ParseIntPipe({ optional: true })) month?: number,
  ) {
    const requestedPeriod = this.getRequestedPeriod(type, year, month);
    const period = resolveChatOverviewPeriod(type, requestedPeriod);
    const periodKey = period ?? { year: 0, month: 0 };
    const status = await ChatOverview.findOne({ where: { user: { id: user.id }, type, ...periodKey } });

    if (status) {
      const now = new Date();
      // Find the last scheduled sync time before NOW using the configured cron schedule
      const cron = Configuration.providers.simpleFIN.syncFrequency;
      const interval = CronExpressionParser.parse(cron, { currentDate: now });
      const lastScheduledSyncTime = interval.prev().toDate();

      const isFresh = new Date(status.time).getTime() >= lastScheduledSyncTime.getTime();
      if (isFresh) return status;
    }

    // Generate a fresh overview if status doesn't exist or is stale
    this.logger.debug(`${startCase(type)} overview out of date, regenerating for user ${user.username}`);
    const model = await this.chatService.getModel(user, "overview");
    return await model.generateOverview(type, period);
  }

  /** Validates chat overview requested periods */
  private getRequestedPeriod(type: ChatOverviewType, year?: number, month?: number): ChatOverviewPeriod | undefined {
    if (year == null && month == null) return undefined;
    if (year == null || month == null || year < 1 || month < 1 || month > 12)
      throw new BadRequestException("A valid year and month (1-12) are required for budget overviews.");
    const period = { year, month };
    if (!resolveChatOverviewPeriod(type, period)) throw new BadRequestException(`Overview type ${type} does not support a year or month.`);
    if (isFutureChatOverviewPeriod(period)) throw new BadRequestException("This overview cannot be requested for a future month.");
    return period;
  }
}
