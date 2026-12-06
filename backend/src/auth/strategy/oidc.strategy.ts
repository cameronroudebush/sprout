import { AuthService, AuthSessionContext } from "@backend/auth/auth.service";
import { OIDCIDTokenIntrospectionResult } from "@backend/auth/model/oidc.introspection";
import { extractIdToken } from "@backend/auth/strategy/auth.extractor";
import { Configuration } from "@backend/config/core";
import { User } from "@backend/user/model/user.model";
import { UserSetupContext } from "@backend/user/model/user.setup.context.model";
import { HttpService } from "@nestjs/axios";
import { CACHE_MANAGER, Cache } from "@nestjs/cache-manager";
import { HttpException, Inject, Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { isAxiosError } from "axios";
import { Request } from "express";
import jwt from "jsonwebtoken";
import { passportJwtSecret } from "jwks-rsa";
import { ExtractJwt, Strategy } from "passport-jwt";
import { firstValueFrom } from "rxjs";

export const OIDCStrategyName = "oidc";

type ProfileData = {
  sub: string;
  preferred_username: string;
  email: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  firstName?: string;
  lastName?: string;
};

@Injectable()
export class OIDCStrategy extends PassportStrategy(Strategy, "oidc") {
  private readonly logger = new Logger("strategy:oidc");

  constructor(
    private readonly httpService: HttpService,
    private readonly authService: AuthService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {
    const config = Configuration.server.auth.oidc;
    // Grab config we need. We default to temp as validate will be executed in main
    const issuer = config.issuer || "temp";
    const audience = config.clientId || "temp";
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([extractIdToken]),
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 5,
        jwksUri: `${issuer}/jwks.json`,
      }),
      passReqToCallback: true,
      issuer: issuer,
      audience,
      ignoreExpiration: true, // Ignores expiration so we can auto refresh
    });
  }

  /** Validates the ID token, refreshes expired sessions, and attaches revocation context. */
  async validate(req: Request, data: any) {
    const idToken = extractIdToken(req);
    if (!idToken) throw new UnauthorizedException();
    await this.authService.assertSessionTokenActive(idToken);

    if (typeof data?.exp !== "number" || !Number.isFinite(data.exp)) {
      throw new UnauthorizedException("ID token has no valid expiration.");
    }

    const profileIntrospect = OIDCIDTokenIntrospectionResult.fromPlain(data);
    let profileData: ProfileData | undefined;
    let sessionIdToken = idToken;
    let sessionExpiresAt = data.exp as number;
    const incomingRefreshToken = this.authService.getCookie("refresh", req);
    const refreshTokens = typeof incomingRefreshToken === "string" && incomingRefreshToken ? [incomingRefreshToken] : [];

    // Perform some security validation
    profileIntrospect.checkIssuedState();

    // Check if we need to refresh
    if (profileIntrospect.isExpired) {
      this.logger.debug(`Token expired or inactive for request, attempting refresh.`);
      try {
        const tokens = await this.authService.performOIDCRefresh(req, req.res);
        sessionIdToken = tokens.idToken;
        sessionExpiresAt = this.getTokenExpiration(tokens.idToken);
        if (typeof tokens.refreshToken === "string" && tokens.refreshToken) refreshTokens.push(tokens.refreshToken);
        // Update profileData with the new token's claims so the current request succeeds
        profileData = await this.getUserInfo(tokens.accessToken);
        this.logger.debug(`Token refreshed successfully.`);
      } catch (e) {
        this.logger.error(`Refresh failed: ${e}`);
        throw new UnauthorizedException("Session expired.");
      }
    } else {
      const accessToken = this.authService.getCookie("access", req);
      profileData = await this.getUserInfo(accessToken);
    }

    // OIDC Core requires the UserInfo subject to exactly match the ID Token subject.
    const idTokenSubject = profileIntrospect.subject ?? data.sub;
    if (profileData && (!idTokenSubject || profileData.sub !== idTokenSubject))
      throw new UnauthorizedException("User info subject does not match ID token subject.");

    (req as Request & { authSession?: AuthSessionContext }).authSession = {
      idToken: sessionIdToken,
      expiresAt: sessionExpiresAt,
      refreshTokens,
    };

    // Make sure we have the user info
    if (!profileData?.preferred_username) throw new UnauthorizedException("Could not determine username from token.");
    // Find user based on our profile data
    const user = await User.findOne({ where: { id: profileData.sub } });
    // OIDC's `name` is a display name, so use its first token as given name and remainder as family name.
    const [nameFirst, ...nameLastParts] = profileData.name?.trim().split(/\s+/).filter(Boolean) ?? [];
    const nameLast = nameLastParts.join(" ") || undefined;
    const capitalizeInitial = (name?: string) => {
      const trimmedName = name?.trim();
      return trimmedName ? `${trimmedName[0]?.toUpperCase()}${trimmedName.slice(1)}` : undefined;
    };
    const firstName = capitalizeInitial(profileData.given_name) ?? capitalizeInitial(profileData.firstName) ?? capitalizeInitial(nameFirst);
    const lastName = capitalizeInitial(profileData.family_name) ?? capitalizeInitial(profileData.lastName) ?? capitalizeInitial(nameLast);
    // Set request context for any data we have for setup of new users
    (req as any).setupUser = new UserSetupContext(profileData.sub, profileData.preferred_username, profileData.email, firstName, lastName);
    // No user? Probably should fail then
    if (!user) throw new UnauthorizedException(`User ${profileData.preferred_username} not found`);

    // Keep the local profile synchronized with the identity provider.
    const nameChanged = (firstName !== undefined && user.firstName !== firstName) || (lastName !== undefined && user.lastName !== lastName);
    if (nameChanged) {
      if (firstName !== undefined) user.firstName = firstName;
      if (lastName !== undefined) user.lastName = lastName;
      await user.update();
      this.logger.debug("Updated first and last name from OIDC profile.");
    }
    return user;
  }

  /** Returns a finite future `exp` from a newly issued ID token, or rejects it. */
  private getTokenExpiration(token: string) {
    const decoded = jwt.decode(token);
    const expiresAt = typeof decoded === "object" && decoded !== null ? decoded.exp : undefined;
    if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt) || expiresAt <= Date.now() / 1000) {
      throw new UnauthorizedException("Refreshed ID token has no valid expiration.");
    }
    return expiresAt;
  }

  /**
   * Retrieves the user info from the OIDC endpoint/cache and returns it
   */
  private async getUserInfo(accessToken: string): Promise<ProfileData> {
    const cacheKey = `oidc_user_${accessToken}`;
    // Check if we have cache data
    let profileData = await this.cacheManager.get<any>(cacheKey);

    // If no cache data, grab it from OIDC provider
    if (!profileData) {
      // Grab the user profile info from the remote OIDC endpoint
      const userInfoUrl = `${Configuration.server.auth.oidc.issuer}/api/oidc/userinfo`;
      try {
        const response = await firstValueFrom(
          this.httpService.get(userInfoUrl, {
            headers: { Authorization: `Bearer ${accessToken}` },
          }),
        );

        if (response.status !== 200) throw new HttpException(response.statusText, response.status);
        profileData = response.data;

        // Cache our data so we don't over-request. Save it for 5 minutes.
        await this.cacheManager.set(cacheKey, profileData, 5 * 60000);
      } catch (e) {
        if (isAxiosError(e) && e.status !== 200) throw new HttpException(e.message, e.status!);
      }
    }
    return profileData;
  }
}
