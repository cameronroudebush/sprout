import { setupTests } from "@backend/test/helpers";
setupTests();

import { LocalJWTContent } from "@backend/auth/auth.service";
import { AuthService } from "@backend/auth/auth.service";
import { LocalStrategy } from "@backend/auth/strategy/local.strategy";
import { User } from "@backend/user/model/user.model";
import { UnauthorizedException } from "@nestjs/common";
import { Mocked } from "vitest";

describe("LocalStrategy", () => {
  let strategy: LocalStrategy;
  let authService: Mocked<AuthService>;

  beforeEach(() => {
    vi.clearAllMocks();
    authService = { assertSessionTokenActive: vi.fn().mockResolvedValue(undefined) } as any;
    strategy = new LocalStrategy(authService);
  });

  describe("validate", () => {
    it("should return the user instance when the payload username is found in the database", async () => {
      const payload: LocalJWTContent & { exp: number } = { username: "alex_dev", exp: Math.floor(Date.now() / 1000) + 60 };
      const mockUser = User.fromPlain({ id: "user-456", username: "alex_dev" });
      const request: any = { cookies: { id: "signed-token" } };

      const findOneSpy = vi.spyOn(User, "findOne").mockResolvedValue(mockUser);

      const result = await strategy.validate(request, payload);

      expect(authService.assertSessionTokenActive).toHaveBeenCalledWith("signed-token");
      expect(findOneSpy).toHaveBeenCalledWith({
        where: { username: "alex_dev" },
      });
      expect(request.authSession).toMatchObject({ idToken: "signed-token", expiresAt: payload.exp, refreshTokens: [] });
      expect(result).toBe(mockUser);
    });

    it("should throw UnauthorizedException when the username does not exist in the database", async () => {
      const payload: LocalJWTContent & { exp: number } = { username: "non_existent_user", exp: Math.floor(Date.now() / 1000) + 60 };
      const request: any = { cookies: { id: "signed-token" } };

      vi.spyOn(User, "findOne").mockResolvedValue(null);

      await expect(strategy.validate(request, payload)).rejects.toThrow(UnauthorizedException);
    });

    it("should reject a token that was revoked", async () => {
      authService.assertSessionTokenActive.mockRejectedValue(new UnauthorizedException());
      const request: any = { cookies: { id: "revoked-token" } };

      await expect(strategy.validate(request, { username: "alex_dev", exp: Date.now() / 1000 + 60 })).rejects.toThrow(UnauthorizedException);
      expect(User.findOne).not.toHaveBeenCalled();
    });

    it("should reject payloads without a valid expiration", async () => {
      const request: any = { cookies: { id: "signed-token" } };

      await expect(strategy.validate(request, { username: "alex_dev" })).rejects.toThrow(UnauthorizedException);
    });
  });
});
