import { CartCookies } from './cart-cookies';

import type { AppConfigService } from '../config/app-config.service';
import type { Request, Response } from 'express';

const configFor = (nodeEnv: string) =>
  ({
    get: (key: string) => (key === 'NODE_ENV' ? nodeEnv : undefined),
  }) as unknown as AppConfigService;

function fakeRes() {
  return { cookie: jest.fn(), clearCookie: jest.fn() };
}

describe('CartCookies', () => {
  it('sets an HttpOnly, SameSite=Lax cookie for 30 days, Secure only in production', () => {
    const dev = fakeRes();
    new CartCookies(configFor('development')).set(dev as unknown as Response, 'cart-1');
    expect(dev.cookie).toHaveBeenCalledWith('dk_cart', 'cart-1', {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    const prod = fakeRes();
    new CartCookies(configFor('production')).set(prod as unknown as Response, 'cart-1');
    expect(prod.cookie).toHaveBeenCalledWith(
      'dk_cart',
      'cart-1',
      expect.objectContaining({ secure: true }),
    );
  });

  it('clears the cookie with the same attributes', () => {
    const res = fakeRes();
    new CartCookies(configFor('production')).clear(res as unknown as Response);
    expect(res.clearCookie).toHaveBeenCalledWith('dk_cart', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
  });

  it('reads the cart id from the request cookies', () => {
    const cookies = new CartCookies(configFor('test'));
    expect(cookies.read({ cookies: { dk_cart: 'cart-1' } } as unknown as Request)).toBe('cart-1');
    expect(cookies.read({ cookies: {} } as unknown as Request)).toBeUndefined();
  });
});
