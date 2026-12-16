import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AuthCookies } from '../auth-cookies';
import { ALLOW_GUEST_KEY } from '../decorators/allow-guest.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { TokenService } from '../token.service';

import type { AuthenticatedRequest } from '../principal';

/**
 * Global guard: every route needs a valid access token unless marked `@Public()`. On an
 * `@AllowGuest()` route a valid token still identifies the user; without one the request goes on
 * as a guest.
 *
 * The token comes only from the `HttpOnly` access cookie; never from a header the page could set
 * or a query string, so it cannot leak through URLs or referrers. Every state-changing request
 * that carries the cookie has already passed `OriginGuard` (CSRF).
 *
 * @throws UnauthorizedException (401 `UNAUTHORIZED`) when the token is missing, malformed,
 * expired or forged. One generic error for all cases: the client only needs to know to refresh.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly cookies: AuthCookies,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_GUEST_KEY, targets) === true) {
      // A valid token still identifies the user; without one the request goes on as a guest.
      const principal = this.tokens.verifyAccessToken(this.cookies.readAccessToken(req));
      if (principal) {
        req.principal = principal;
      }
      return true;
    }

    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, targets) === true) {
      return true;
    }

    // Every outcome (no token, bad token) is decided by the signature check alone.
    const principal = this.tokens.verifyAccessToken(this.cookies.readAccessToken(req));
    if (!principal) {
      throw new UnauthorizedException('Authentication required');
    }
    req.principal = principal;
    return true;
  }
}
