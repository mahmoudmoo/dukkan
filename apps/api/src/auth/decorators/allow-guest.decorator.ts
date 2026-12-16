import { applyDecorators, SetMetadata } from '@nestjs/common';

import { Public } from './public.decorator';

export const ALLOW_GUEST_KEY = 'auth:allowGuest';

/**
 * A route anyone may call, that still knows who is signed in: `JwtAuthGuard` attaches the
 * principal when the access cookie is valid and lets the request through as a guest otherwise.
 * Read it with `@OptionalUser()`. Used by the cart, which works for guests and accounts alike.
 */
export const AllowGuest = (): MethodDecorator & ClassDecorator =>
  applyDecorators(Public(), SetMetadata(ALLOW_GUEST_KEY, true));
