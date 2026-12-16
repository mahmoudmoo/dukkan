import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';

import type { AuthenticatedRequest, AuthPrincipal } from '../principal';

/**
 * Resolves `{ userId, role }` from the verified access token. Scoping must use this
 * value and never an id from the body, query or path (Standards §10).
 *
 * @throws UnauthorizedException when used on a route that skipped `JwtAuthGuard` (`@Public()`),
 * so a misconfigured route fails closed instead of running without a user.
 */
export function principalFromContext(_data: unknown, context: ExecutionContext): AuthPrincipal {
  const principal = context.switchToHttp().getRequest<AuthenticatedRequest>().principal;
  if (!principal) {
    throw new UnauthorizedException();
  }
  return principal;
}

export const CurrentUser = createParamDecorator(principalFromContext);

/** The principal on an `@AllowGuest()` route: the signed-in user, or `undefined` for a guest. */
export function optionalPrincipalFromContext(
  _data: unknown,
  context: ExecutionContext,
): AuthPrincipal | undefined {
  return context.switchToHttp().getRequest<AuthenticatedRequest>().principal;
}

export const OptionalUser = createParamDecorator(optionalPrincipalFromContext);
