import { AuthService, AuthSessionContext, LocalJWTContent } from "@backend/auth/auth.service";
import { extractIdToken } from "@backend/auth/strategy/auth.extractor";
import { Configuration } from "@backend/config/core";
import { User } from "@backend/user/model/user.model";
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { Request } from "express";
import { ExtractJwt, Strategy } from "passport-jwt";

export const LocalStrategyName = "local";

type LocalJWTWithExpiry = LocalJWTContent & { exp?: number };

/** Validates local JWTs, rejects revoked sessions, and resolves the associated user. */
@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy, "local") {
  constructor(private readonly authService: AuthService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([extractIdToken]),
      secretOrKey: Configuration.server.auth.secretKey,
      ignoreExpiration: false,
      passReqToCallback: true,
    });
  }

  /** Validates token expiry and revocation before attaching its user and session context. */
  async validate(req: Request, payload: LocalJWTWithExpiry) {
    const token = extractIdToken(req);
    if (!token || typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) throw new UnauthorizedException();
    await this.authService.assertSessionTokenActive(token);

    const user = await User.findOne({ where: { username: payload.username } });
    if (!user) throw new UnauthorizedException();

    (req as Request & { authSession?: AuthSessionContext }).authSession = {
      idToken: token,
      expiresAt: payload.exp,
      refreshTokens: [],
    };
    return user;
  }
}
