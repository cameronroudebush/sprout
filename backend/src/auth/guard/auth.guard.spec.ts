import { ExecutionContext, Logger } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Mocked } from "vitest";

const mockPassportCanActivate = vi.fn().mockResolvedValue(true);

vi.mock("@backend/config/core", () => ({
  Configuration: {
    isDevBuild: false,
    server: {
      auth: {
        type: "local",
      },
    },
    encryptionKey: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  },
}));

vi.mock("@backend/auth/strategy/local.strategy", () => ({ LocalStrategyName: "local-strat" }));
vi.mock("@backend/auth/strategy/oidc.strategy", () => ({ OIDCStrategyName: "oidc-strat" }));
vi.mock("@nestjs/passport", () => ({
  AuthGuard: () =>
    class MockPassportGuard {
      canActivate(context: ExecutionContext) {
        return mockPassportCanActivate(context);
      }
    },
}));

describe("AuthGuard", () => {
  let reflector: Mocked<Reflector>;
  let mockContext: Mocked<ExecutionContext>;

  beforeAll(() => {
    vi.spyOn(Logger.prototype, "log").mockImplementation(() => {});
    vi.spyOn(Logger.prototype, "error").mockImplementation(() => {});
  });

  beforeEach(() => {
    vi.clearAllMocks();
    reflector = { get: vi.fn() } as any;
    mockContext = { getHandler: vi.fn(), getClass: vi.fn() } as any;
  });

  // Helper returns both the guard instance and its internal isolated User class definition
  async function getIsolatedGuardContext(authType: "local" | "oidc") {
    vi.resetModules();

    const { Configuration } = await import("@backend/config/core.js");
    Configuration.server.auth.type = authType;

    const { AuthGuard: AuthGuardClass } = await import("./auth.guard.js");
    const { User: IsolatedUserModel } = await import("@backend/user/model/user.model.js");

    const guardInstance = new AuthGuardClass(reflector);
    return { guard: guardInstance, User: IsolatedUserModel };
  }

  describe("Strategy Initialization", () => {
    it("should initialize with LocalStrategyName when auth type is local", async () => {
      const { guard } = await getIsolatedGuardContext("local");
      expect(guard).toBeDefined();
    }, 15_000);

    it("should initialize with OIDCStrategyName when auth type is oidc", async () => {
      const { guard } = await getIsolatedGuardContext("oidc");
      expect(guard).toBeDefined();
    });
  });

  describe("handleRequest", () => {
    it("should return the user if authentication succeeds and entity is a User instance", async () => {
      const { guard, User } = await getIsolatedGuardContext("local");
      // Derive prototype explicitly from the isolated context's User class instance
      const mockUser = Object.create(User.prototype);
      reflector.get.mockReturnValue(false);

      const result = guard.handleRequest(null, mockUser, null, mockContext);
      expect(result).toBe(mockUser);
    });

    it("should return null if authentication fails but anonymous access is permitted", async () => {
      const { guard } = await getIsolatedGuardContext("local");
      reflector.get.mockReturnValue(true);

      const result = guard.handleRequest(new Error("Auth failed"), null, null, mockContext);
      expect(result).toBeNull();
      expect(reflector.get).toHaveBeenCalledWith("allow_anon", mockContext.getHandler());
    });

    it("should throw the original error if authentication fails and anonymous access is disabled", async () => {
      const { guard } = await getIsolatedGuardContext("local");
      const inputError = new Error("Custom passport error");
      reflector.get.mockReturnValue(false);

      expect(() => guard.handleRequest(inputError, null, null, mockContext)).toThrow("Custom passport error");
    });

    it("should throw UnauthorizedException if passport fails without an explicit error object", async () => {
      const { guard } = await getIsolatedGuardContext("local");
      reflector.get.mockReturnValue(false);

      expect(() => guard.handleRequest(null, null, null, mockContext)).toThrow("Unauthorized");
    });

    it("should throw UnauthorizedException if user is found but is not an instance of User model", async () => {
      const { guard } = await getIsolatedGuardContext("local");
      const genericUserObj = { username: "imposter" };
      reflector.get.mockReturnValue(false);

      expect(() => guard.handleRequest(null, genericUserObj, null, mockContext)).toThrow("Unauthorized");
    });
  });

  describe("canActivate", () => {
    async function setRequest(request: any) {
      mockContext.switchToHttp = vi.fn().mockReturnValue({ getRequest: () => request }) as any;
      const { guard, User } = await getIsolatedGuardContext("local");
      return { guard, User };
    }

    it("should attach user from X-API-Key", async () => {
      const request = { headers: { "x-api-key": "sprout_test-key" }, method: "GET" };
      const { guard, User } = await setRequest(request);
      const user = Object.create(User.prototype);
      vi.spyOn(User, "findByApiKey").mockResolvedValue(user);

      await expect(guard.canActivate(mockContext)).resolves.toBe(true);
      expect(request.user).toBe(user);
      expect(request.authMethod).toBe("api-key");
      expect(User.findByApiKey).toHaveBeenCalledWith("sprout_test-key");
    });

    it("should reject API keys on session-only endpoints", async () => {
      const request = { headers: { "x-api-key": "sprout_test-key" }, method: "POST" };
      const { guard, User } = await setRequest(request);
      vi.spyOn(User, "findByApiKey").mockResolvedValue(Object.create(User.prototype));
      reflector.get.mockReturnValue(true);

      await expect(guard.canActivate(mockContext)).rejects.toThrow("API keys cannot access this endpoint.");
      expect(User.findByApiKey).not.toHaveBeenCalled();
    });

    it("should reject write requests from read-only API keys", async () => {
      const request = { headers: { "x-api-key": "sprout_test-key" }, method: "POST" };
      const { guard, User } = await setRequest(request);
      vi.spyOn(User, "findByApiKey").mockResolvedValue(Object.assign(Object.create(User.prototype), { apiKeyReadOnly: true }));

      await expect(guard.canActivate(mockContext)).rejects.toThrow("Read-only API keys cannot access this endpoint.");
    });

    it("should reject requests without a method from read-only API keys", async () => {
      const request = { headers: { "x-api-key": "sprout_test-key" } };
      const { guard, User } = await setRequest(request);
      vi.spyOn(User, "findByApiKey").mockResolvedValue(Object.create(User.prototype));

      await expect(guard.canActivate(mockContext)).rejects.toThrow("Read-only API keys cannot access this endpoint.");
    });

    it("should allow write requests from write-enabled API keys", async () => {
      const request = { headers: { "x-api-key": "sprout_test-key" }, method: "POST" };
      const { guard, User } = await setRequest(request);
      const user = Object.assign(Object.create(User.prototype), { apiKeyReadOnly: false });
      vi.spyOn(User, "findByApiKey").mockResolvedValue(user);

      await expect(guard.canActivate(mockContext)).resolves.toBe(true);
      expect(request.user).toBe(user);
    });

    it("should reject read-only API keys on explicitly write-required GET endpoints", async () => {
      const request = { headers: { "x-api-key": "sprout_test-key" }, method: "GET" };
      const { guard, User } = await setRequest(request);
      vi.spyOn(User, "findByApiKey").mockResolvedValue(Object.assign(Object.create(User.prototype), { apiKeyReadOnly: true }));
      reflector.get.mockImplementation((key) => key === "write_required");

      await expect(guard.canActivate(mockContext)).rejects.toThrow("Read-only API keys cannot access this endpoint.");
    });

    it("should not accept API keys from Authorization Bearer", async () => {
      const request = { headers: { authorization: "Bearer sprout_test-key" } };
      const { guard, User } = await setRequest(request);
      const findByApiKeySpy = vi.spyOn(User, "findByApiKey");

      await expect(guard.canActivate(mockContext)).resolves.toBe(true);
      expect(findByApiKeySpy).not.toHaveBeenCalled();
      expect(mockPassportCanActivate).toHaveBeenCalledWith(mockContext);
    });

    it("should reject invalid API keys", async () => {
      const request = { headers: { "x-api-key": "sprout_invalid" } };
      const { guard, User } = await setRequest(request);
      vi.spyOn(User, "findByApiKey").mockResolvedValue(null);

      await expect(guard.canActivate(mockContext)).rejects.toThrow("Unauthorized");
    });

    it("should preserve anonymous access when optional route receives an invalid key", async () => {
      const request = { headers: { "x-api-key": "sprout_invalid" } };
      const { guard, User } = await setRequest(request);
      vi.spyOn(User, "findByApiKey").mockResolvedValue(null);
      reflector.get.mockImplementation((key) => key === "allow_anon");

      await expect(guard.canActivate(mockContext)).resolves.toBe(true);
      expect(request.user).toBeNull();
    });

    it("should use configured auth when request has no API key", async () => {
      const request = { headers: {} };
      const { guard } = await setRequest(request);

      await expect(guard.canActivate(mockContext)).resolves.toBe(true);
      expect(mockPassportCanActivate).toHaveBeenCalledWith(mockContext);
    });
  });

  describe("Static Decorator Attachments", () => {
    it("should return valid decorator compositions for attach", async () => {
      const { AuthGuard } = await import("./auth.guard.js");
      expect(AuthGuard.attach()).toBeDefined();
    });

    it("should return valid decorator compositions for attachOptional", async () => {
      const { AuthGuard } = await import("./auth.guard.js");
      expect(AuthGuard.attachOptional()).toBeDefined();
    });

    it("should return a valid decorator composition for attachSessionOnly", async () => {
      const { AuthGuard } = await import("./auth.guard.js");
      expect(AuthGuard.attachSessionOnly()).toBeDefined();
    });

    it("should return a valid decorator composition for requireWrite", async () => {
      const { AuthGuard } = await import("./auth.guard.js");
      expect(AuthGuard.requireWrite()).toBeDefined();
    });
  });
});
