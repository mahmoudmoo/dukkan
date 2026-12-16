import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

import { CART_CSRF_HEADER, CART_CSRF_VALUE } from '@dukkan/shared';

import type { Request } from 'express';

/**
 * Cart writes must carry `X-Requested-With: dukkan`. The cart is identified by a cookie alone
 * (guests have no session), so this backs up `OriginGuard` and `SameSite`: an HTML form or a
 * cross-site image can never add the header, and a cross-site `fetch` with it needs a CORS
 * preflight that the API's origin allow-list refuses.
 *
 * @throws ForbiddenException (403 `FORBIDDEN`) when the header is missing or has another value.
 */
@Injectable()
export class CartCsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (req.get(CART_CSRF_HEADER) !== CART_CSRF_VALUE) {
      throw new ForbiddenException(`Missing ${CART_CSRF_HEADER} header`);
    }
    return true;
  }
}
