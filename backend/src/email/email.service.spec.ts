import { setupTests } from "@backend/test/helpers";
setupTests();

import { ChatService } from "@backend/chat/chat.service";
import { EmailService } from "@backend/email/email.service";
import { MailerService } from "@nestjs-modules/mailer";
import { NetWorthService } from "@backend/net-worth/net-worth.service";
import { CashFlowService } from "@backend/cash-flow/cash.flow.service";
import { Configuration } from "@backend/config/core";
import { TestEntities } from "@backend/test/entities";
import { BadRequestException } from "@nestjs/common";
import { MoreThanOrEqual } from "typeorm";

describe("EmailService", () => {
  let service: EmailService;
  let mailerService: vi.Mocked<MailerService>;
  let netWorthService: vi.Mocked<NetWorthService>;
  let cashFlowService: vi.Mocked<CashFlowService>;
  let chatService: vi.Mocked<ChatService>;
  const user = TestEntities.user;
  const originalPromptEnabled = Configuration.server.prompt.enabled;
  const originalPromptSettings = {
    baseUrl: Configuration.server.prompt.baseUrl,
    apiKey: Configuration.server.prompt.apiKey,
    chatModel: Configuration.server.prompt.chatModel,
    overviewModel: Configuration.server.prompt.overviewModel,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    (Configuration.server.prompt as any).enabled = false;
    Configuration.server.prompt.baseUrl = "";
    Configuration.server.prompt.apiKey = "";
    Configuration.server.prompt.chatModel = "";
    Configuration.server.prompt.overviewModel = "";

    mailerService = {
      verifyAllTransporters: vi.fn().mockResolvedValue(undefined),
      sendMail: vi.fn().mockResolvedValue(undefined),
    } as any;

    netWorthService = {
      getTotalSummary: vi.fn().mockResolvedValue(10000),
    } as any;

    cashFlowService = {
      calculateFlows: vi.fn().mockResolvedValue({
        totalIncome: 1000,
        totalExpense: 500,
        transactions: [TestEntities.transaction],
        filteredTransactions: [TestEntities.transaction],
      }),
    } as any;

    chatService = {
      generateWeeklyEmailSummary: vi.fn().mockResolvedValue("Your week was steady, with spending focused on groceries."),
    } as any;

    service = new EmailService(mailerService, netWorthService, cashFlowService, chatService);
  });

  afterEach(() => {
    (Configuration.server.prompt as any).enabled = originalPromptEnabled;
    Object.assign(Configuration.server.prompt, originalPromptSettings);
  });

  describe("onModuleInit", () => {
    it("should validate and verify transporters if email is enabled", async () => {
      const originalEnabled = Configuration.server.email.enabled;
      Configuration.server.email.enabled = true;

      await service.onModuleInit();

      expect(mailerService.verifyAllTransporters).toHaveBeenCalled();
      Configuration.server.email.enabled = originalEnabled;
    });

    it("should bypass verification if email is disabled", async () => {
      const originalEnabled = Configuration.server.email.enabled;
      Configuration.server.email.enabled = false;

      await service.onModuleInit();

      expect(mailerService.verifyAllTransporters).not.toHaveBeenCalled();
      Configuration.server.email.enabled = originalEnabled;
    });
  });

  describe("getWeeklyEmailContent", () => {
    it("should calculate flows and net worth summary for user email content", async () => {
      const content = await service.getWeeklyEmailContent(user);

      expect(cashFlowService.calculateFlows).toHaveBeenCalled();
      expect(netWorthService.getTotalSummary).toHaveBeenCalledWith(user);
      expect(content).toBeDefined();
      expect(chatService.generateWeeklyEmailSummary).not.toHaveBeenCalled();
    });

    it("should generate a short summary from weekly spending data when prompting is configured", async () => {
      (Configuration.server.prompt as any).enabled = true;
      Configuration.server.prompt.baseUrl = "https://generativelanguage.googleapis.com/v1beta/openai";
      Configuration.server.prompt.apiKey = "test-key";
      Configuration.server.prompt.chatModel = "gemini-3.8-flash";
      Configuration.server.prompt.overviewModel = "gemini-3.5-flash-lite";
      const transactions = [
        { ...TestEntities.transaction, amount: -20, category: { name: "Groceries" } },
        { ...TestEntities.transaction, amount: -10, category: { name: "Groceries" } },
        { ...TestEntities.transaction, amount: -5, category: undefined },
        { ...TestEntities.transaction, amount: 100 },
      ];
      cashFlowService.calculateFlows.mockResolvedValue({
        totalIncome: 1000,
        totalExpense: 500,
        transactions: transactions as any,
        filteredTransactions: transactions as any,
      });

      const content = await service.getWeeklyEmailContent(user);

      expect(content.weeklySummary).toBe("Your week was steady, with spending focused on groceries.");
      expect(chatService.generateWeeklyEmailSummary).toHaveBeenCalledWith(user, {
        income: 1000,
        expenses: 500,
        transactionCount: 4,
        expenseCategories: [
          { name: "Groceries", total: 30, count: 2 },
          { name: "Uncategorized", total: 5, count: 1 },
        ],
      });
    });

    it("should continue without a summary if AI generation fails", async () => {
      (Configuration.server.prompt as any).enabled = true;
      Configuration.server.prompt.baseUrl = "https://generativelanguage.googleapis.com/v1beta/openai";
      Configuration.server.prompt.apiKey = "test-key";
      Configuration.server.prompt.chatModel = "gemini-3.8-flash";
      Configuration.server.prompt.overviewModel = "gemini-3.5-flash-lite";
      chatService.generateWeeklyEmailSummary.mockRejectedValue(new Error("AI unavailable"));

      const content = await service.getWeeklyEmailContent(user);

      expect(content.weeklySummary).toBeUndefined();
    });

    it("should include the full day at the start of the weekly range", async () => {
      const now = new Date("2026-10-11T16:00:00.000Z");
      vi.useFakeTimers();
      vi.setSystemTime(now);

      try {
        await service.getWeeklyEmailContent(user);

        const range = cashFlowService.calculateFlows.mock.calls[0]![5];
        expect(range).toEqual(expect.any(Object));
        expect((range as ReturnType<typeof MoreThanOrEqual>).value).toEqual(new Date("2026-10-04T04:00:00.000Z"));
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("sendWeeklyUpdate", () => {
    it("should do nothing if user is null or undefined", async () => {
      await service.sendWeeklyUpdate(null);
      expect(mailerService.sendMail).not.toHaveBeenCalled();
    });

    it("should throw BadRequestException if user lacks an email", async () => {
      const noEmailUser = { ...user, email: "" };
      await expect(service.sendWeeklyUpdate(noEmailUser as any)).rejects.toThrow(BadRequestException);
    });

    it("should send email update if user has email", async () => {
      await service.sendWeeklyUpdate(user);

      expect(mailerService.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: user.email,
          subject: "Weekly Sprout Update",
          template: "weekly-update",
        }),
      );
    });
  });
});
