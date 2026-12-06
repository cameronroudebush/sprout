import { OIDCIntrospectionResult } from "@backend/auth/model/oidc.introspection";
import { OIDCTokens } from "@backend/auth/model/oidc.tokens";
import { Configuration } from "@backend/config/core";
import { User } from "@backend/user/model/user.model";
import { HttpService } from "@nestjs/axios";
import { CACHE_MANAGER, Cache } from "@nestjs/cache-manager";
import { HttpException, Inject, Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { isAxiosError } from "axios";
import { createHash } from "crypto";
import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { firstValueFrom } from "rxjs";
import { UsernamePasswordLoginRequest } from "./model/api/login.request.dto";

/** JWT object content that will be included when we create the JWT's in local authentication mode. */
export type LocalJWTContent = { username: string };

/** Authentication tokens attached to a request after successful validation. */
export type AuthSessionContext = {
  idToken: string;
  expiresAt: number;
  refreshTokens: string[];
};

/** Handles authentication, redirect validation, and session token management. */
@Injectable()
export class AuthService {
  private readonly logger = new Logger("service:auth");
  /** Allowed mobile schemes for redirect of OIDC auth */
  static readonly ALLOWED_MOBILE_SCHEME = "net.croudebush.sprout";
  /** The cookie name we store the id token in. */
  static readonly idTokenCookie = "id";
  /** The cookie name we store the access token in. */
  static readonly accessTokenCookie = "at";
  /** The cookie name we store the refresh token in. */
  static readonly refreshCookie = "r";

  /** Promises that control tracking OIDC refresh requests by refresh token */
  private readonly refreshPromises = new Map<string, Promise<OIDCTokens>>();

  constructor(
    private readonly httpService: HttpService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  /** Returns the cookie value for the given cookie */
  getCookie(cookie: "id" | "access" | "refresh", request: Request) {
    if (cookie === "id") return request.cookies[AuthService.idTokenCookie];
    else if (cookie == "access") return request.cookies[AuthService.accessTokenCookie];
    else return request.cookies[AuthService.refreshCookie] ?? request.headers["x-refresh-token"];
  }

  /** Clears all the cookie tokens and resets them to empty */
  clearAllCookieTokens(res: Response) {
    res.clearCookie(AuthService.idTokenCookie);
    res.clearCookie(AuthService.accessTokenCookie);
    res.clearCookie(AuthService.refreshCookie);
  }

  /** Rejects tokens whose SHA-256 fingerprints are present in the revocation cache. */
  async assertSessionTokenActive(token: string) {
    if (await this.cacheManager.get(this.getRevokedTokenKey(token))) {
      throw new UnauthorizedException("Session has been revoked.");
    }
  }

  /** Revokes the current ID token until expiry and blocks its associated refresh tokens. */
  async revokeSession(session: AuthSessionContext) {
    const tokenTtl = Math.ceil(session.expiresAt * 1000 - Date.now());
    if (tokenTtl > 0) await this.cacheManager.set(this.getRevokedTokenKey(session.idToken), true, tokenTtl);

    // Refresh tokens may be opaque and have no locally-known expiration. Keep their hashes
    // revoked so an old ID token cannot use refresh to recreate the logged-out session.
    for (const refreshToken of new Set(session.refreshTokens.filter(Boolean))) {
      await this.cacheManager.set(this.getRevokedTokenKey(refreshToken), true);
    }
  }

  private getRevokedTokenKey(token: string) {
    const fingerprint = createHash("sha256").update(token).digest("hex");
    return `auth:revoked:${fingerprint}`;
  }

  /** Sets tokens into the cookies based on what tokens you can provide */
  setCookieTokens(res: Response, idToken: string, accessToken?: string, refreshToken?: string) {
    const secure = !Configuration.isDevBuild;
    const sameSite = "strict";
    res.cookie(AuthService.idTokenCookie, idToken, { httpOnly: true, secure, sameSite });
    if (accessToken) res.cookie(AuthService.accessTokenCookie, accessToken, { httpOnly: true, secure, sameSite });
    if (refreshToken) res.cookie(AuthService.refreshCookie, refreshToken, { httpOnly: true, secure, sameSite });
  }

  /** Given a login request from an endpoint, requests a login by validating the username and password. */
  async login(loginRequest: UsernamePasswordLoginRequest) {
    const matchingUser = await User.findOne({ where: { username: loginRequest.username } });
    if (matchingUser == null || !matchingUser.password) throw new UnauthorizedException("Login failed");
    const passwordMatches = await matchingUser.verifyPassword(loginRequest.password);
    if (!passwordMatches) throw new UnauthorizedException("Login failed");
    else return { user: matchingUser, jwt: this.generateJWT(matchingUser) };
  }

  /** Given a login request from an endpoint, requests a login by validating the JWT. */
  async loginWithJWT(jwt: string) {
    try {
      this.verifyJWT(jwt);
    } catch {
      throw new UnauthorizedException(!jwt ? "" : "Session Expired");
    }
    const usernameToCheck = this.decodeJWT(jwt).username;
    const matchingUser = await User.findOne({ where: { username: usernameToCheck } });
    if (matchingUser == null || matchingUser.password == null) throw new UnauthorizedException("Login failed");
    else return { user: matchingUser, jwt: this.generateJWT(matchingUser) };
  }

  /** Verifies the given JWT. Throws an error if it is not valid */
  verifyJWT(jwtString?: string) {
    if (!jwtString) throw new Error("Invalid JWT");
    return jwt.verify(jwtString, Configuration.server.auth.secretKey) as LocalJWTContent;
  }

  /** Decodes the given JWT to get relevant content from it */
  private decodeJWT(token: string) {
    return jwt.decode(token) as LocalJWTContent;
  }

  /** Signs a JWT for the given user */
  private generateJWT(user: User) {
    return jwt.sign({ username: user.username } as LocalJWTContent, Configuration.server.auth.secretKey, {
      expiresIn: Configuration.server.auth.local.jwtExpirationTime,
    } as any);
  }

  /**
   * Accepts same-origin relative paths (not protocol-relative URLs), absolute URLs
   * with the same scheme, host, and port as `publicUrl`, or the exact mobile callback.
   */
  isValidRedirectUrl(targetUrl: string, publicUrl: string): boolean {
    if (!targetUrl) return false;

    try {
      const source = new URL(publicUrl);

      // Allow same-origin app paths, but reject protocol-relative URLs such as //evil.example.
      if (targetUrl.startsWith("/")) {
        if (targetUrl.startsWith("//")) return false;
        return new URL(targetUrl, source).origin === source.origin;
      }

      const target = new URL(targetUrl);
      if (target.protocol === `${AuthService.ALLOWED_MOBILE_SCHEME}:` && target.hostname === "callback") {
        return true;
      }

      // origin includes scheme and port; hostname-only checks can expose host cookies on another port.
      return target.origin === source.origin;
    } catch {
      // Invalid URL format
      return false;
    }
  }

  /** Determines based on the request if it came from the web or a mobile app. We set this platform header ourselves. */
  getPlatform(request: Request) {
    return request.headers["x-client-platform"] as "mobile" | "web";
  }

  /**
   * This function is used to attempt to refresh our ID token from our OIDC provider
   * based on the given refresh token. Revoked refresh tokens are rejected. If refresh
   * succeeds, the new tokens are added to the cookies when a response is provided.
   */
  async performOIDCRefresh(req: Request, res?: Response) {
    const { issuer, authHeader } = Configuration.server.auth.oidc;
    const refreshToken = this.getCookie("refresh", req);
    if (!refreshToken) {
      this.logger.debug("Failing to refresh token because no refresh token was found in cookies.");
      throw new UnauthorizedException("Session expired and no refresh token available.");
    }
    await this.assertSessionTokenActive(refreshToken);

    // Check if there is already an active refresh happening for THIS specific token
    const existingPromise = this.refreshPromises.get(refreshToken);
    if (existingPromise) {
      this.logger.debug(`Joining existing refresh promise for token.`);
      const tokens = await existingPromise;
      await this.assertSessionTokenActive(refreshToken);
      if (res) this.setCookieTokens(res, tokens.idToken, tokens.accessToken, tokens.refreshToken);
      return tokens;
    }
    const refreshPromise = (async () => {
      try {
        const response = await firstValueFrom(
          this.httpService.post(
            `${issuer}/api/oidc/token`,
            new URLSearchParams({
              grant_type: "refresh_token",
              refresh_token: refreshToken,
            }).toString(),
            {
              headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                Authorization: `Basic ${authHeader}`,
              },
            },
          ),
        );

        if (response.status !== 200) throw new HttpException(response.statusText, response.status);

        const { access_token, refresh_token, id_token } = response.data;
        await this.assertSessionTokenActive(refreshToken);
        // Set our cookie content, if response is given
        if (res) this.setCookieTokens(res, id_token, access_token, refresh_token);
        return new OIDCTokens(id_token, access_token, refresh_token);
      } catch (e: any) {
        let message = e.message;
        if (isAxiosError(e)) message = e.response?.data.error_description;
        this.logger.error(`Refresh failed: ${message}`);
        // If the OIDC provider returns 401, we propagate it as a session death
        throw new UnauthorizedException("Session expired and could not be refreshed.");
      } finally {
        // 10 second grade period before we cleanup the refresh request
        setTimeout(() => {
          this.refreshPromises.delete(refreshToken);
        }, 10000);
      }
    })();

    // Store the promise in the map before returning it
    this.refreshPromises.set(refreshToken, refreshPromise);
    return refreshPromise;
  }

  /**
   * Given a token, asks the OIDC provider to introspect it to obtain information about our actual token
   *  including active state, issue time, and expiration time.
   *
   * @returns The token inspection results. Note that times are in seconds from the epoch, according to OIDC spec.
   */
  async introspectToken(token: string) {
    const { issuer, authHeader } = Configuration.server.auth.oidc;
    try {
      const response = await firstValueFrom(
        this.httpService.post(`${issuer}/api/oidc/introspection`, new URLSearchParams({ token }).toString(), {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Authorization: `Basic ${authHeader}`,
          },
        }),
      );
      return OIDCIntrospectionResult.fromPlain(response.data);
    } catch (e) {
      this.logger.error(`Introspection failed: ${e}`);
      return OIDCIntrospectionResult.fromPlain({ active: false, exp: Date.now() / 1000 });
    }
  }
}
