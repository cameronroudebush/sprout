import { setupTests } from "@backend/test/helpers";
setupTests();

import { SSEEventType } from "@backend/sse/model/event.model";
import { SSEService } from "@backend/sse/sse.service";
import { TestEntities } from "@backend/test/entities";
import { User } from "@backend/user/model/user.model";

describe("SSEService", () => {
  let service: SSEService;
  const user1 = TestEntities.user;
  const user2 = User.fromPlain({ ...TestEntities.user, id: "user-2" });

  beforeEach(() => {
    vi.clearAllMocks();
    service = new SSEService();
  });

  describe("subscribe & sendToUser", () => {
    it("should emit SSE messages to the correct subscribed user", async () => {
      const promise = new Promise<void>((resolve, reject) => {
        service.subscribe(user1).subscribe({
          next: (event) => {
            try {
              expect(event.data).toBe(JSON.stringify({ event: SSEEventType.SYNC, payload: { id: "123" } }));
              resolve();
            } catch (err) {
              reject(err);
            }
          },
          error: reject,
        });
      });

      // Send to another user (should be filtered out)
      service.sendToUser(user2, SSEEventType.SYNC, { id: "456" } as any);

      // Send to user1 (should be received)
      service.sendToUser(user1, SSEEventType.SYNC, { id: "123" } as any);

      await promise;
    });

    it("debounces repeated send logs without dropping SSE events", async () => {
      vi.useFakeTimers();
      const debug = vi.spyOn((service as any).logger, "debug").mockImplementation(() => undefined);
      const received: MessageEvent[] = [];
      const subscription = service.subscribe(user1).subscribe((event) => received.push(event));

      try {
        service.sendToUser(user1, SSEEventType.CHAT, { id: "first" } as any);
        service.sendToUser(user1, SSEEventType.CHAT, { id: "second" } as any);

        await vi.advanceTimersByTimeAsync(0);
        expect(received).toHaveLength(2);
        expect(debug).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(500);
        expect(debug).toHaveBeenCalledOnce();
        expect(debug).toHaveBeenCalledWith(`Sending 2 SSE event(s) to ${user1.username} on '${SSEEventType.CHAT}'`);
      } finally {
        subscription.unsubscribe();
        vi.useRealTimers();
      }
    });
  });
});
