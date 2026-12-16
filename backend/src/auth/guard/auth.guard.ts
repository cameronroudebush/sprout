import { LocalStrategyName } from "@backend/auth/strategy/local.strategy";
import { OIDCStrategyName } from "@backend/auth/strategy/oidc.strategy";
import { Configuration } from "@backend/config/core";
import { User } from "@backend/user/model/user.model";
import { applyDecorators, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthGuard as PassportAuthGuard } from "@nestjs/passport";
import { ApiForbiddenResponse, ApiSecurity, ApiUnauthorizedResponse } from "@nestjs/swagger";

/** Metadata key that we track if endpoints may allow anonymous usage. */
const ALLOW_ANON_KEY = "allow_anon";
const SESSION_ONLY_KEY = "session_only";
const WRITE_REQUIRED_KEY = "write_required";

/**
 * Helper to determine which strategies to enable based on environment.
 */
function getAuthStrategies(): string[] {
  if (Configuration.server.auth.type === "oidc") return [OIDCStrategyName];
  else return [LocalStrategyName];
}

/** A guard that automatically handles trying to authentication. If a user can't be determined, the endpoint won't be able to be accessed. */
@Injectable()
export class AuthGuard extends PassportAuthGuard(getAuthStrategies()) {
  constructor(private reflector: Reflector) {
    super();
  }

  /** Accepts a Sprout API key from X-API-Key. */
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const apiKey = request.headers["x-api-key"];

    if (typeof apiKey === "string" && apiKey.length > 0) {
      if (this.reflector.get<boolean>(SESSION_ONLY_KEY, context.getHandler())) {
        throw new ForbiddenException("API keys cannot access this endpoint.");
      }

      const user = await User.findByApiKey(apiKey);
      request.user = this.handleRequest(user ? null : new UnauthorizedException(), user, null, context);
      if (user) {
        request.authMethod = "api-key";
        const safeMethods = ["GET", "HEAD", "OPTIONS"];
        const method = typeof request.method === "string" ? request.method.toUpperCase() : "";
        const isWriteRequired = this.reflector.get<boolean>(WRITE_REQUIRED_KEY, context.getHandler());
        if (user.apiKeyReadOnly !== false && (!safeMethods.includes(method) || isWriteRequired)) {
          throw new ForbiddenException("Read-only API keys cannot access this endpoint.");
        }
      }
      return true;
    }

    return (await super.canActivate(context)) as boolean;
  }

  /** Standard strict attachment. User MUST be authenticated. */
  static attach() {
    return applyDecorators(
      ApiUnauthorizedResponse({ description: "Authentication is required." }),
      ApiForbiddenResponse({ description: "API key is read-only and cannot access this endpoint." }),
      ApiSecurity("cookieAuth"),
      ApiSecurity("api-key"),
      UseGuards(AuthGuard),
    );
  }

  /** Optional attachment. If auth fails or is missing, request proceeds with user = null for {@link CurrentUser}. */
  static attachOptional() {
    return applyDecorators(
      ApiForbiddenResponse({ description: "API key is read-only and cannot access this endpoint." }),
      SetMetadata(ALLOW_ANON_KEY, true), // Mark route as allowing failure
      ApiSecurity("cookieAuth"),
      ApiSecurity("api-key"),
      UseGuards(AuthGuard),
    );
  }

  /** Requires an interactive session cookie; API keys are not accepted. */
  static attachSessionOnly() {
    return applyDecorators(
      ApiUnauthorizedResponse({ description: "Authentication is required." }),
      ApiForbiddenResponse({ description: "API keys cannot access this endpoint." }),
      ApiSecurity("cookieAuth"),
      SetMetadata(SESSION_ONLY_KEY, true),
      UseGuards(AuthGuard),
    );
  }

  /** Marks an otherwise safe-method route as requiring a write-enabled API key. */
  static requireWrite() {
    return applyDecorators(
      SetMetadata(WRITE_REQUIRED_KEY, true),
      ApiForbiddenResponse({ description: "API key is read-only and cannot access this endpoint." }),
    );
  }

  override handleRequest(err: any, user: any, _info: any, context: ExecutionContext) {
    const allowAnon = this.reflector.get<boolean>(ALLOW_ANON_KEY, context.getHandler());
    // Success: Token is valid AND Strategy found a "user"
    if (user && user instanceof User) return user as any;
    // Failure: Check if we should allow anonymous access
    if (allowAnon) return null;
    // Strict mode
    throw err || new UnauthorizedException();
  }
}
