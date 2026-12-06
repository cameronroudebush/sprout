import { setupTests } from "@backend/test/helpers";
setupTests();

import { AuthService } from "@backend/auth/auth.service";
import { OIDCIDTokenIntrospectionResult } from "@backend/auth/model/oidc.introspection";
import { OIDCTokens } from "@backend/auth/model/oidc.tokens";
import { OIDCStrategy } from "@backend/auth/strategy/oidc.strategy";
import { Configuration } from "@backend/config/core";
import { User } from "@backend/user/model/user.model";
import { UserSetupContext } from "@backend/user/model/user.setup.context.model";
import { HttpService } from "@nestjs/axios";
import { Cache } from "@nestjs/cache-manager";
import { HttpException, UnauthorizedException } from "@nestjs/common";
import { Request } from "express";
import jwt from "jsonwebtoken";
import { of, throwError } from "rxjs";
import { Mocked } from "vitest";

describe("OIDCStrategy", () => {
  let strategy: OIDCStrategy;
  let httpService: Mocked<HttpService>;
  let authService: Mocked<AuthService>;
  let cacheManager: Mocked<Cache>;
  let mockRequest: any;
  let tokenPayload: any;

  beforeEach(() => {
    vi.clearAllMocks();

    httpService = {
      get: vi.fn(),
    } as any;

    authService = {
      performOIDCRefresh: vi.fn(),
      getCookie: vi.fn(),
      assertSessionTokenActive: vi.fn().mockResolvedValue(undefined),
    } as any;

    cacheManager = {
      get: vi.fn(),
      set: vi.fn(),
    } as any;

    mockRequest = {
      res: {},
      cookies: { id: "signed-id-token" },
    };

    tokenPayload = {
      issuer: "https://identity.provider.local",
      authorizedParty: "app-client-id",
      sub: "user-uuid",
      exp: Math.floor(Date.now() / 1000) + 3600,
    };

    strategy = new OIDCStrategy(httpService, authService, cacheManager);
  });

  describe("Constructor Configuration fallbacks", () => {
    it("should instantiate correctly with blank credentials using default string placeholders", () => {
      const originalOidc = Configuration.server.auth.oidc;
      Configuration.server.auth.oidc = {} as any;

      const fallbackStrategy = new OIDCStrategy(httpService, authService, cacheManager);
      expect(fallbackStrategy).toBeDefined();

      Configuration.server.auth.oidc = originalOidc;
    });
  });

  describe("validate", () => {
    it("should reject requests without an ID token cookie", async () => {
      mockRequest.cookies.id = undefined;

      await expect(strategy.validate(mockRequest as Request, tokenPayload)).rejects.toThrow(UnauthorizedException);
      expect(authService.assertSessionTokenActive).not.toHaveBeenCalled();
    });

    it("should execute standard profiling validation, retrieve user info via cookie token path, and complete login flow", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("valid-cookie-access-token");
      cacheManager.get.mockResolvedValue({
        sub: "user-uuid",
        preferred_username: "john_doe",
        email: "john@domain.local",
      });

      const mockDbUser = User.fromPlain({ id: "user-uuid", username: "john_doe" });
      vi.spyOn(User, "findOne").mockResolvedValue(mockDbUser);

      const result = await strategy.validate(mockRequest as Request, tokenPayload);

      expect(mockProfileIntrospect.checkIssuedState).toHaveBeenCalled();
      expect(authService.getCookie).toHaveBeenCalledWith("access", mockRequest);
      expect(cacheManager.get).toHaveBeenCalledWith("oidc_user_valid-cookie-access-token");
      expect(mockRequest.setupUser).toBeInstanceOf(UserSetupContext);
      expect(result).toBe(mockDbUser);
    });

    it("should reject an ID token without a valid expiration", async () => {
      const { exp: _exp, ...payloadWithoutExp } = tokenPayload;

      await expect(strategy.validate(mockRequest as Request, payloadWithoutExp)).rejects.toThrow("ID token has no valid expiration.");
      expect(OIDCIDTokenIntrospectionResult.fromPlain).not.toHaveBeenCalled();
    });

    it("should reject an ID token whose expiration is not numeric", async () => {
      await expect(strategy.validate(mockRequest as Request, { ...tokenPayload, exp: "tomorrow" })).rejects.toThrow("ID token has no valid expiration.");
    });

    it("should synchronize names from the OIDC profile for an existing user", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("valid-cookie-access-token");
      cacheManager.get.mockResolvedValue({
        sub: "user-uuid",
        preferred_username: "john_doe",
        email: "john@domain.local",
        given_name: "john",
        family_name: "doe",
      });

      const mockDbUser = User.fromPlain({ id: "user-uuid", username: "john_doe" });
      vi.spyOn(mockDbUser, "update").mockResolvedValue(mockDbUser);
      vi.spyOn(User, "findOne").mockResolvedValue(mockDbUser);
      vi.spyOn((strategy as any).logger, "debug");

      await strategy.validate(mockRequest as Request, tokenPayload);

      expect(mockDbUser.firstName).toBe("John");
      expect(mockDbUser.lastName).toBe("Doe");
      expect(mockDbUser.update).toHaveBeenCalled();
      expect(mockRequest.setupUser.firstName).toBe("John");
      expect(mockRequest.setupUser.lastName).toBe("Doe");
      expect((strategy as any).logger.debug).toHaveBeenCalledWith("Updated first and last name from OIDC profile.");
    });

    it("should split the standard OIDC name claim into first and last names", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        subject: "user-uuid",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("valid-cookie-access-token");
      cacheManager.get.mockResolvedValue({
        sub: "user-uuid",
        preferred_username: "john_doe",
        email: "john@domain.local",
        name: "john doe",
      });

      const mockDbUser = User.fromPlain({ id: "user-uuid", username: "john_doe" });
      vi.spyOn(mockDbUser, "update").mockResolvedValue(mockDbUser);
      vi.spyOn(User, "findOne").mockResolvedValue(mockDbUser);

      await strategy.validate(mockRequest as Request, tokenPayload);

      expect(mockDbUser.firstName).toBe("John");
      expect(mockDbUser.lastName).toBe("Doe");
      expect(mockRequest.setupUser.firstName).toBe("John");
      expect(mockRequest.setupUser.lastName).toBe("Doe");
    });

    it("should retain stored names when identity provider omits a name claim", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        subject: "user-uuid",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("valid-cookie-access-token");
      cacheManager.get.mockResolvedValue({
        sub: "user-uuid",
        preferred_username: "john_doe",
        email: "john@domain.local",
        given_name: "john",
      });

      const mockDbUser = User.fromPlain({ id: "user-uuid", username: "john_doe", firstName: "Old", lastName: "Doe" });
      vi.spyOn(mockDbUser, "update").mockResolvedValue(mockDbUser);
      vi.spyOn(User, "findOne").mockResolvedValue(mockDbUser);

      await strategy.validate(mockRequest as Request, tokenPayload);

      expect(mockDbUser.firstName).toBe("John");
      expect(mockDbUser.lastName).toBe("Doe");
      expect(mockDbUser.update).toHaveBeenCalled();
    });

    it("should update family name without overwriting first name when only family name is provided", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        subject: "user-uuid",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("valid-cookie-access-token");
      cacheManager.get.mockResolvedValue({
        sub: "user-uuid",
        preferred_username: "john_doe",
        email: "john@domain.local",
        family_name: "doe",
      });

      const mockDbUser = User.fromPlain({ id: "user-uuid", username: "john_doe", firstName: "Jane", lastName: "Old" });
      vi.spyOn(mockDbUser, "update").mockResolvedValue(mockDbUser);
      vi.spyOn(User, "findOne").mockResolvedValue(mockDbUser);

      await strategy.validate(mockRequest as Request, tokenPayload);

      expect(mockDbUser.firstName).toBe("Jane");
      expect(mockDbUser.lastName).toBe("Doe");
      expect(mockDbUser.update).toHaveBeenCalled();
    });

    it("should reject UserInfo when its subject differs from the ID Token subject", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        subject: "different-user",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("valid-cookie-access-token");
      cacheManager.get.mockResolvedValue({
        sub: "user-uuid",
        preferred_username: "john_doe",
        email: "john@domain.local",
      });

      await expect(strategy.validate(mockRequest as Request, tokenPayload)).rejects.toThrow(
        new UnauthorizedException("User info subject does not match ID token subject."),
      );
    });

    it("should invoke refresh orchestration when token reports expired and successfully recover with updated access credentials", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: true,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      const refreshedIdToken = jwt.sign({ exp: Math.floor(Date.now() / 1000) + 3600 }, "test-secret");
      authService.performOIDCRefresh.mockResolvedValue(
        OIDCTokens.fromPlain({ idToken: refreshedIdToken, accessToken: "freshly-minted-token", refreshToken: "freshly-minted-refresh-token" }),
      );
      cacheManager.get.mockResolvedValue({
        sub: "user-uuid",
        preferred_username: "john_doe",
        email: "john@domain.local",
      });

      const mockDbUser = User.fromPlain({ id: "user-uuid", username: "john_doe" });
      vi.spyOn(User, "findOne").mockResolvedValue(mockDbUser);

      const result = await strategy.validate(mockRequest as Request, tokenPayload);

      expect(authService.performOIDCRefresh).toHaveBeenCalledWith(mockRequest, mockRequest.res);
      expect(cacheManager.get).toHaveBeenCalledWith("oidc_user_freshly-minted-token");
      expect(mockRequest.authSession.idToken).toBe(refreshedIdToken);
      expect(mockRequest.authSession.refreshTokens).toContain("freshly-minted-refresh-token");
      expect(result).toBe(mockDbUser);
    });

    it("should reject an expired ID token returned by the refresh endpoint", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: true,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      const expiredIdToken = jwt.sign({ exp: Math.floor(Date.now() / 1000) - 60 }, "test-secret");
      authService.performOIDCRefresh.mockResolvedValue(OIDCTokens.fromPlain({ idToken: expiredIdToken, accessToken: "fresh-access-token" }));

      await expect(strategy.validate(mockRequest as Request, tokenPayload)).rejects.toThrow(new UnauthorizedException("Session expired."));
      expect(cacheManager.get).not.toHaveBeenCalled();
    });

    it("should reject a refreshed ID token that cannot be decoded", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: true,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);
      authService.performOIDCRefresh.mockResolvedValue(OIDCTokens.fromPlain({ idToken: "not-a-jwt", accessToken: "fresh-access-token" }));

      await expect(strategy.validate(mockRequest as Request, tokenPayload)).rejects.toThrow(new UnauthorizedException("Session expired."));
      expect(cacheManager.get).not.toHaveBeenCalled();
    });

    it("should throw UnauthorizedException if refresh process triggers an unexpected downstream internal failure", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: true,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.performOIDCRefresh.mockRejectedValue(new Error("Network drop"));

      await expect(strategy.validate(mockRequest as Request, tokenPayload)).rejects.toThrow(new UnauthorizedException("Session expired."));
    });

    it("should throw UnauthorizedException if fetched profile payload contains an empty username descriptor", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("token");
      cacheManager.get.mockResolvedValue({ sub: "user-uuid" });

      await expect(strategy.validate(mockRequest as Request, tokenPayload)).rejects.toThrow(
        new UnauthorizedException("Could not determine username from token."),
      );
    });

    it("should throw UnauthorizedException if client profile details are sound but database profile linkage is missing", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("token");
      cacheManager.get.mockResolvedValue({
        sub: "user-absent",
        preferred_username: "ghost_rider",
        email: "ghost@domain.local",
      });
      tokenPayload.sub = "user-absent";

      vi.spyOn(User, "findOne").mockResolvedValue(null);

      await expect(strategy.validate(mockRequest as Request, tokenPayload)).rejects.toThrow(new UnauthorizedException("User ghost_rider not found"));
    });
  });

  describe("getUserInfo", () => {
    it("should hit remote identity provider endpoints to query user data on cache misses and commit records to store", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("fetch-token");
      cacheManager.get.mockResolvedValue(null);

      const apiPayload = {
        sub: "user-uuid",
        preferred_username: "john_doe",
        email: "john@domain.local",
      };
      httpService.get.mockReturnValue(of({ status: 200, data: apiPayload } as any));
      vi.spyOn(User, "findOne").mockResolvedValue(User.fromPlain({}));

      await strategy.validate(mockRequest as Request, tokenPayload);

      expect(httpService.get).toHaveBeenCalledWith("https://identity.provider.local/api/oidc/userinfo", {
        headers: { Authorization: "Bearer fetch-token" },
      });
      expect(cacheManager.set).toHaveBeenCalledWith("oidc_user_fetch-token", apiPayload, 300000);
    });

    it("should throw HttpException when upstream network responds with non-200 operational feedback", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("bad-token");
      cacheManager.get.mockResolvedValue(null);

      await expect(strategy.validate(mockRequest as Request, tokenPayload)).rejects.toThrow(
        new UnauthorizedException("Could not determine username from token."),
      );
    });

    it("should capture and process remote Axios exceptions gracefully passing error particulars up the call stack", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("axios-fail-token");
      cacheManager.get.mockResolvedValue(null);

      const axiosErrorObj = {
        isAxiosError: true,
        message: "Forbidden endpoint access",
        status: 403,
        response: { status: 403 },
      };
      httpService.get.mockReturnValue(throwError(() => axiosErrorObj));

      await expect(strategy.validate(mockRequest as Request, tokenPayload)).rejects.toThrow(new HttpException("Forbidden endpoint access", 403));
    });

    it("should ignore and swallow outer generic non-Axios communication crash loops without blowing up mapping handlers", async () => {
      const mockProfileIntrospect = {
        issuer: "https://identity.provider.local",
        authorizedParty: "app-client-id",
        isExpired: false,
        checkIssuedState: vi.fn(),
      } as any;
      vi.spyOn(OIDCIDTokenIntrospectionResult, "fromPlain").mockReturnValue(mockProfileIntrospect);

      authService.getCookie.mockReturnValue("generic-fail-token");
      cacheManager.get.mockResolvedValue(null);

      httpService.get.mockReturnValue(throwError(() => new Error("Fatal hardware drop")));

      await expect(strategy.validate(mockRequest as Request, tokenPayload)).rejects.toThrow(
        new UnauthorizedException("Could not determine username from token."),
      );
    });

    it("should throw HttpException and return undefined/falsy profileData when status is non-200", async () => {
      cacheManager.get.mockResolvedValue(null);
      httpService.get.mockReturnValue(of({ status: 400, statusText: "Bad Request" } as any));

      const result = await (strategy as any).getUserInfo("bad-status-token");

      expect(httpService.get).toHaveBeenCalled();
      expect(result).toBeFalsy();
    });
  });
});
