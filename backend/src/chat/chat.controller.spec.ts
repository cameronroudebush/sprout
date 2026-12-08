import { setupTests } from "@backend/test/helpers.js";
setupTests();

import { ChatController } from "@backend/chat/chat.controller.js";
import { ChatService } from "@backend/chat/chat.service.js";
import { ChatTimeframe } from "@backend/chat/model/api/chat.request.dto.js";
import { ChatHistory } from "@backend/chat/model/chat.history.model.js";
import { ChatOverview } from "@backend/chat/model/chat.overview.model.js";
import { ChatOverviewType } from "@backend/chat/model/chat.overview.type.js";
import { Configuration } from "@backend/config/core.js";
import { SSEEventType } from "@backend/sse/model/event.model.js";
import { SSEService } from "@backend/sse/sse.service.js";
import { TestEntities } from "@backend/test/entities.js";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { ThrottlerException, ThrottlerStorage } from "@nestjs/throttler";
import { Mocked } from "vitest";

describe("ChatController", () => {
  let controller: ChatController;
  let chatService: Mocked<ChatService>;
  let sseService: Mocked<SSEService>;
  let throttlerStorage: Mocked<ThrottlerStorage>;
  const user = TestEntities.user;

  beforeEach(() => {
    vi.restoreAllMocks();
    Configuration.server.prompt = { chatRateLimit: { requests: 30, windowMs: 14_400_000 }, requestTimeoutMs: 180_000 } as any;

    chatService = {
      getModel: vi.fn(),
    } as any;

    sseService = {
      sendToUser: vi.fn(),
    } as any;

    throttlerStorage = {
      increment: vi.fn().mockResolvedValue({ totalHits: 1, isBlocked: false }),
    } as unknown as Mocked<ThrottlerStorage>;

    controller = new ChatController(chatService, sseService, throttlerStorage);
  });

  describe("new", () => {
    it("should throw ConflictException if user has thinking history item", async () => {
      vi.spyOn(ChatHistory, "count").mockResolvedValue(1);

      await expect(controller.new(user, { message: "Hello", timeframe: ChatTimeframe.threeMonths })).rejects.toThrow(ConflictException);
    });

    it("should throw BadRequestException if message is empty string or whitespace", async () => {
      vi.spyOn(ChatHistory, "count").mockResolvedValue(0);

      await expect(controller.new(user, { message: "   ", timeframe: ChatTimeframe.threeMonths })).rejects.toThrow(BadRequestException);
    });

    it("should create user message and model placeholder, then call model.generateChatContent", async () => {
      vi.spyOn(ChatHistory, "count").mockResolvedValue(0);

      const userChat = ChatHistory.fromPlain({ id: "user-msg", text: "Hello", user });
      userChat.insert = vi.fn().mockResolvedValue(userChat);

      const modelChat = ChatHistory.fromPlain({ id: "model-msg", text: "...", isThinking: true, user });
      modelChat.insert = vi.fn().mockResolvedValue(modelChat);
      modelChat.update = vi.fn().mockResolvedValue(modelChat);

      vi.spyOn(ChatHistory.prototype, "insert").mockResolvedValueOnce(userChat).mockResolvedValueOnce(modelChat);

      const mockModel = {
        modelName: "test-model",
        generateChatContent: vi.fn().mockResolvedValue("AI Response"),
      };
      chatService.getModel.mockResolvedValue(mockModel as any);

      const res = await controller.new(user, { message: "Hello", timeframe: ChatTimeframe.threeMonths, allowCharts: true });

      expect(mockModel.generateChatContent).toHaveBeenCalledWith(modelChat, ChatTimeframe.threeMonths, true, true, expect.any(AbortSignal));
      expect(modelChat.model).toBe("test-model");
      expect(res).toBe("AI Response");
    });

    it("should enforce the configured per-user chat request limit", async () => {
      Configuration.server.prompt.chatRateLimit = { requests: 2, windowMs: 100 } as any;
      throttlerStorage.increment.mockResolvedValue({ totalHits: 3, isBlocked: true } as any);
      const count = vi.spyOn(ChatHistory, "count");

      await expect(controller.new(user, { message: "Hello", timeframe: ChatTimeframe.threeMonths })).rejects.toThrow(ThrottlerException);

      expect(throttlerStorage.increment).toHaveBeenCalledWith(`chat:${user.id}`, 100, 2, 100, "chat");
      expect(count).not.toHaveBeenCalled();
    });

    it("should handle error without message property in catch block", async () => {
      vi.spyOn(ChatHistory, "count").mockResolvedValue(0);

      const userChat = ChatHistory.fromPlain({ id: "user-msg", text: "Hello", user });
      userChat.insert = vi.fn().mockResolvedValue(userChat);

      const modelChat = ChatHistory.fromPlain({ id: "model-msg", text: "...", isThinking: true, user });
      modelChat.insert = vi.fn().mockResolvedValue(modelChat);
      modelChat.update = vi.fn().mockResolvedValue(modelChat);

      vi.spyOn(ChatHistory.prototype, "insert").mockResolvedValueOnce(userChat).mockResolvedValueOnce(modelChat);

      const mockModel = {
        generateChatContent: vi.fn().mockRejectedValue("string error without message property"),
      };
      chatService.getModel.mockResolvedValue(mockModel as any);

      await expect(controller.new(user, { message: "Hello", timeframe: ChatTimeframe.threeMonths })).rejects.toBeDefined();
      expect(modelChat.isThinking).toBe(false);
      expect(modelChat.text).toBe("An unexpected timeout or error occurred.");
      expect(modelChat.update).toHaveBeenCalled();
      expect(sseService.sendToUser).toHaveBeenCalledWith(user, SSEEventType.CHAT, modelChat);
    });

    it("should handle error in generateChatContent and update chat.isThinking when error caught", async () => {
      vi.spyOn(ChatHistory, "count").mockResolvedValue(0);

      const userChat = ChatHistory.fromPlain({ id: "user-msg", text: "Hello", user });
      userChat.insert = vi.fn().mockResolvedValue(userChat);

      const modelChat = ChatHistory.fromPlain({ id: "model-msg", text: "...", isThinking: true, user });
      modelChat.insert = vi.fn().mockResolvedValue(modelChat);
      modelChat.update = vi.fn().mockResolvedValue(modelChat);

      vi.spyOn(ChatHistory.prototype, "insert").mockResolvedValueOnce(userChat).mockResolvedValueOnce(modelChat);

      const mockModel = {
        generateChatContent: vi.fn().mockRejectedValue(new Error("Generation failed")),
      };
      chatService.getModel.mockResolvedValue(mockModel as any);

      await expect(controller.new(user, { message: "Hello", timeframe: ChatTimeframe.threeMonths })).rejects.toThrow("Generation failed");
      expect(modelChat.isThinking).toBe(false);
      expect(modelChat.text).toBe("Generation failed");
      expect(modelChat.update).toHaveBeenCalled();
      expect(sseService.sendToUser).toHaveBeenCalledWith(user, SSEEventType.CHAT, modelChat);
    });

    it("should clean up the pending chat when the model cannot be acquired", async () => {
      vi.spyOn(ChatHistory, "count").mockResolvedValue(0);

      const userChat = ChatHistory.fromPlain({ id: "user-msg", text: "Hello", user });
      userChat.insert = vi.fn().mockResolvedValue(userChat);

      const modelChat = ChatHistory.fromPlain({ id: "model-msg", text: "...", isThinking: true, user });
      modelChat.insert = vi.fn().mockResolvedValue(modelChat);
      modelChat.update = vi.fn().mockResolvedValue(modelChat);

      vi.spyOn(ChatHistory.prototype, "insert").mockResolvedValueOnce(userChat).mockResolvedValueOnce(modelChat);

      chatService.getModel.mockRejectedValue(new BadRequestException("No API key configured. Please set an API key in settings"));

      await expect(controller.new(user, { message: "Hello", timeframe: ChatTimeframe.threeMonths })).rejects.toThrow(BadRequestException);
      expect(modelChat.isThinking).toBe(false);
      expect(modelChat.text).toBe("No API key configured. Please set an API key in settings");
      expect(modelChat.update).toHaveBeenCalled();
      expect(sseService.sendToUser).toHaveBeenCalledWith(user, SSEEventType.CHAT, modelChat);
    });

    it("should rethrow errors without updating a completed chat", async () => {
      vi.spyOn(ChatHistory, "count").mockResolvedValue(0);
      const userChat = ChatHistory.fromPlain({ id: "user-msg", text: "Hello", user });
      const modelChat = ChatHistory.fromPlain({ id: "model-msg", text: "done", isThinking: false, user });
      modelChat.update = vi.fn().mockResolvedValue(modelChat);
      vi.spyOn(ChatHistory.prototype, "insert").mockResolvedValueOnce(userChat).mockResolvedValueOnce(modelChat);
      chatService.getModel.mockResolvedValue({ generateChatContent: vi.fn().mockRejectedValue(new Error("completed failure")) } as any);

      await expect(controller.new(user, { message: "Hello", timeframe: ChatTimeframe.threeMonths })).rejects.toThrow("completed failure");
      expect(modelChat.update).not.toHaveBeenCalled();
    });

    it("should clean up and reject when generation times out", async () => {
      vi.useFakeTimers();
      try {
        vi.spyOn(ChatHistory, "count").mockResolvedValue(0);
        const userChat = ChatHistory.fromPlain({ id: "user-msg", text: "Hello", user });
        const modelChat = ChatHistory.fromPlain({ id: "model-msg", text: "...", isThinking: true, user });
        modelChat.update = vi.fn().mockResolvedValue(modelChat);
        vi.spyOn(ChatHistory.prototype, "insert").mockResolvedValueOnce(userChat).mockResolvedValueOnce(modelChat);
        let requestSignal: AbortSignal | undefined;
        const generateChatContent = vi.fn((_chat: ChatHistory, _timeframe: ChatTimeframe, _charts: boolean, _stream: boolean, signal: AbortSignal) => {
          requestSignal = signal;
          return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
        });
        chatService.getModel.mockResolvedValue({ generateChatContent } as any);

        const result = controller.new(user, { message: "Hello", timeframe: ChatTimeframe.threeMonths });
        const rejection = expect(result).rejects.toThrow("timed out");
        await vi.advanceTimersByTimeAsync(180_000);

        await rejection;
        expect(requestSignal?.aborted).toBe(true);
        expect(modelChat.isThinking).toBe(false);
        expect(modelChat.text).toBe("The request to the LLM timed out.");
        expect(modelChat.update).toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it("should use the default timeout when no timeout is configured", async () => {
      vi.useFakeTimers();
      try {
        Configuration.server.prompt.requestTimeoutMs = undefined as any;
        vi.spyOn(ChatHistory, "count").mockResolvedValue(0);
        const userChat = ChatHistory.fromPlain({ id: "user-msg", text: "Hello", user });
        const modelChat = ChatHistory.fromPlain({ id: "model-msg", text: "...", isThinking: true, user });
        modelChat.update = vi.fn().mockResolvedValue(modelChat);
        vi.spyOn(ChatHistory.prototype, "insert").mockResolvedValueOnce(userChat).mockResolvedValueOnce(modelChat);
        const generateChatContent = vi.fn(
          (_chat: ChatHistory, _timeframe: ChatTimeframe, _charts: boolean, _stream: boolean, signal: AbortSignal) =>
            new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })),
        );
        chatService.getModel.mockResolvedValue({ generateChatContent } as any);

        const result = controller.new(user, { message: "Hello", timeframe: ChatTimeframe.threeMonths });
        const rejection = expect(result).rejects.toThrow("timed out");
        await vi.advanceTimersByTimeAsync(180_000);

        await rejection;
        expect(modelChat.text).toBe("The request to the LLM timed out.");
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("history", () => {
    it("should return ordered chat history", async () => {
      const mockHistory = [ChatHistory.fromPlain({ text: "Hello" })];
      vi.spyOn(ChatHistory, "find").mockResolvedValue(mockHistory);

      const res = await controller.history(user);

      expect(ChatHistory.find).toHaveBeenCalledWith({
        where: { user: { id: user.id } },
        order: { time: "DESC" },
      });
      expect(res).toBe(mockHistory);
    });
  });

  describe("getOverview", () => {
    it("should return fresh existing overview if generated after last sync time", async () => {
      const freshOverview = ChatOverview.fromPlain({
        user,
        type: ChatOverviewType.accounts,
        time: new Date(), // fresh
      });
      vi.spyOn(ChatOverview, "findOne").mockResolvedValue(freshOverview);

      const res = await controller.getOverview(user, ChatOverviewType.accounts);

      expect(res).toBe(freshOverview);
    });

    it("should apply sync freshness to holding overviews", async () => {
      const freshOverview = ChatOverview.fromPlain({ user, type: ChatOverviewType.holdings, time: new Date() });
      vi.spyOn(ChatOverview, "findOne").mockResolvedValue(freshOverview);

      await expect(controller.getOverview(user, ChatOverviewType.holdings)).resolves.toBe(freshOverview);
    });

    it("should regenerate overview if missing or stale", async () => {
      vi.spyOn(ChatOverview, "findOne").mockResolvedValue(null);

      const newOverview = ChatOverview.fromPlain({ user, type: ChatOverviewType.accounts });
      const mockModel = {
        generateOverview: vi.fn().mockResolvedValue(newOverview),
      };
      chatService.getModel.mockResolvedValue(mockModel as any);

      const res = await controller.getOverview(user, ChatOverviewType.accounts);

      expect(mockModel.generateOverview).toHaveBeenCalledWith(ChatOverviewType.accounts, undefined);
      expect(res).toBe(newOverview);
    });

    it("should regenerate a stale existing overview", async () => {
      const stale = ChatOverview.fromPlain({ user, type: ChatOverviewType.accounts, time: new Date(2000, 0, 1) });
      vi.spyOn(ChatOverview, "findOne").mockResolvedValue(stale);
      const newOverview = ChatOverview.fromPlain({ user, type: ChatOverviewType.accounts });
      chatService.getModel.mockResolvedValue({ generateOverview: vi.fn().mockResolvedValue(newOverview) } as any);

      await expect(controller.getOverview(user, ChatOverviewType.accounts)).resolves.toBe(newOverview);
    });

    it("should return the cached budget overview for the requested month", async () => {
      const requestedMonth = ChatOverview.fromPlain({
        user,
        type: ChatOverviewType.budgets,
        time: new Date(),
      });
      vi.spyOn(ChatOverview, "findOne").mockResolvedValue(requestedMonth);

      await expect(controller.getOverview(user, ChatOverviewType.budgets, 2025, 4)).resolves.toBe(requestedMonth);
      expect(ChatOverview.findOne).toHaveBeenCalledWith({
        where: { user: { id: user.id }, type: ChatOverviewType.budgets, year: 2025, month: 4 },
      });
    });

    it("should refresh a historical budget overview on request after a sync", async () => {
      const historicalOverview = ChatOverview.fromPlain({
        user,
        type: ChatOverviewType.budgets,
        time: new Date(2025, 0, 10),
      });
      vi.spyOn(ChatOverview, "findOne").mockResolvedValue(historicalOverview);
      const refreshedOverview = ChatOverview.fromPlain({ user, type: ChatOverviewType.budgets });
      const mockModel = { generateOverview: vi.fn().mockResolvedValue(refreshedOverview) };
      chatService.getModel.mockResolvedValue(mockModel as any);

      await expect(controller.getOverview(user, ChatOverviewType.budgets, 2025, 1)).resolves.toBe(refreshedOverview);
      expect(mockModel.generateOverview).toHaveBeenCalledWith(ChatOverviewType.budgets, { year: 2025, month: 1 });
    });

    it("should refresh the current budget overview after a later sync", async () => {
      const staleOverview = ChatOverview.fromPlain({
        user,
        type: ChatOverviewType.budgets,
        time: new Date(2000, 0, 1),
      });
      vi.spyOn(ChatOverview, "findOne").mockResolvedValue(staleOverview);
      const refreshedOverview = ChatOverview.fromPlain({ user, type: ChatOverviewType.budgets });
      const mockModel = { generateOverview: vi.fn().mockResolvedValue(refreshedOverview) };
      chatService.getModel.mockResolvedValue(mockModel as any);
      const now = new Date();

      await expect(controller.getOverview(user, ChatOverviewType.budgets, now.getFullYear(), now.getMonth() + 1)).resolves.toBe(refreshedOverview);
      expect(mockModel.generateOverview).toHaveBeenCalledWith(ChatOverviewType.budgets, {
        year: now.getFullYear(),
        month: now.getMonth() + 1,
      });
    });

    it("should generate a missing budget overview for the requested month", async () => {
      vi.spyOn(ChatOverview, "findOne").mockResolvedValue(null);
      const newOverview = ChatOverview.fromPlain({ user, type: ChatOverviewType.budgets });
      const mockModel = { generateOverview: vi.fn().mockResolvedValue(newOverview) };
      chatService.getModel.mockResolvedValue(mockModel as any);

      await expect(controller.getOverview(user, ChatOverviewType.budgets, 2024, 11)).resolves.toBe(newOverview);
      expect(mockModel.generateOverview).toHaveBeenCalledWith(ChatOverviewType.budgets, { year: 2024, month: 11 });
    });

    it("should reject incomplete or invalid monthly overview periods", async () => {
      const invalidPeriods: Array<[number | undefined, number | undefined]> = [
        [2025, undefined],
        [undefined, 6],
        [0, 6],
        [2025, 0],
        [2025, 13],
      ];

      for (const [year, month] of invalidPeriods) {
        await expect(controller.getOverview(user, ChatOverviewType.budgets, year, month)).rejects.toThrow(BadRequestException);
      }
    });

    it("should reject future budget overview periods without looking up or generating an overview", async () => {
      const nextMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1);
      const findOne = vi.spyOn(ChatOverview, "findOne");

      await expect(controller.getOverview(user, ChatOverviewType.budgets, nextMonth.getFullYear(), nextMonth.getMonth() + 1)).rejects.toThrow(
        BadRequestException,
      );
      expect(findOne).not.toHaveBeenCalled();
      expect(chatService.getModel).not.toHaveBeenCalled();
    });

    it("should reject period parameters for non-monthly overviews", async () => {
      await expect(controller.getOverview(user, ChatOverviewType.accounts, 2025, 6)).rejects.toThrow(BadRequestException);
    });
  });
});
