import { Injectable } from '@nestjs/common';

import { CART_ID_COOKIE, GUEST_CART_TTL_DAYS } from '@dukkan/shared';

import { readCookie } from '../auth/auth-cookies';
import { AppConfigService } from '../config/app-config.service';

import type { CookieOptions, Request, Response } from 'express';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The guest cart cookie: only the cart's random id, no personal data.
 *
 * - `HttpOnly`: page scripts (and so XSS) cannot read or steal it.
 * - `Secure` in production: never sent over plain HTTP.
 * - `SameSite=Lax`: other sites cannot make the browser send it on cross-site writes.
 * - 30 days, re-set on every change, so it lives as long as the cart is in use.
 */
@Injectable()
export class CartCookies {
  constructor(private readonly config: AppConfigService) {}

  set(res: Response, cartId: string): void {
    res.cookie(CART_ID_COOKIE, cartId, { ...this.options(), maxAge: GUEST_CART_TTL_DAYS * DAY_MS });
  }

  clear(res: Response): void {
    res.clearCookie(CART_ID_COOKIE, this.options());
  }

  read(req: Request): string | undefined {
    return readCookie(req, CART_ID_COOKIE);
  }

  private options(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax',
      path: '/',
    };
  }
}
