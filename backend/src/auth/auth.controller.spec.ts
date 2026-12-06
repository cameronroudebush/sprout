import { User } from "@backend/user/model/user.model";
import { Test, TestingModule } from "@nestjs/testing";
import { Request, Response } from "express";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { UsernamePasswordLoginRequest } from "./model/api/login.request.dto";

describe("AuthController", () => {
  let controller: AuthController;
  let authService: Mocked<AuthService>;

  const mockResponse = () => {
    const res = {} as Partial<Response>;
    res.status = vi.fn().mockReturnThis();
    res.json = vi.fn().mockReturnThis();
    return res as Response;
  };

  const mockRequest = () => ({}) as Request;

  beforeEach(async () => {
    const mockAuthService = {
      login: vi.fn(),
      setCookieTokens: vi.fn(),
      clearAllCookieTokens: vi.fn(),
      revokeSession: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get(AuthService);
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("login", () => {
    const loginDto = UsernamePasswordLoginRequest.fromPlain({
      username: "testuser",
      password: "password123",
    });
    const mockUser = { id: "1", username: "testuser" } as User;
    const mockJwt = { accessToken: "abc", refreshToken: "xyz" };

    it("should successfully log in a user and set cookies", async () => {
      authService.login.mockResolvedValue({ user: mockUser, jwt: mockJwt.accessToken });
      const res = mockResponse();
      const req = mockRequest();

      const result = await controller.login(loginDto, res, req);

      expect(authService.login).toHaveBeenCalledWith(loginDto);
      expect(authService.setCookieTokens).toHaveBeenCalledWith(res, mockJwt.accessToken);
      expect(result).toEqual(mockUser);
    });

    it("should propagate errors thrown by authService.login", async () => {
      authService.login.mockRejectedValue(new Error("Unauthorized"));
      const res = mockResponse();
      const req = mockRequest();

      await expect(controller.login(loginDto, res, req)).rejects.toThrow("Unauthorized");
      expect(authService.setCookieTokens).not.toHaveBeenCalled();
    });
  });

  describe("logout", () => {
    it("should revoke the authenticated session, clear cookies, and return success", async () => {
      const res = mockResponse();
      const session = { idToken: "signed-token", expiresAt: 123, refreshTokens: ["refresh-token"] };
      const req = { authSession: session } as unknown as Request;

      const result = await controller.logout(req, res);

      expect(authService.revokeSession).toHaveBeenCalledWith(session);
      expect(authService.clearAllCookieTokens).toHaveBeenCalledWith(res);
      expect(result).toEqual({ success: true });
    });

    it("should still clear cookies when no authenticated session is present", async () => {
      const res = mockResponse();

      await expect(controller.logout(mockRequest(), res)).resolves.toEqual({ success: true });

      expect(authService.revokeSession).not.toHaveBeenCalled();
      expect(authService.clearAllCookieTokens).toHaveBeenCalledWith(res);
    });

    it("should clear cookies even if session revocation storage fails", async () => {
      const res = mockResponse();
      authService.revokeSession.mockRejectedValue(new Error("Cache unavailable"));
      const req = { authSession: { idToken: "signed-token", expiresAt: 123, refreshTokens: [] } } as unknown as Request;

      await expect(controller.logout(req, res)).rejects.toThrow("Cache unavailable");
      expect(authService.clearAllCookieTokens).toHaveBeenCalledWith(res);
    });
  });
});
