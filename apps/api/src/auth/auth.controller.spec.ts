import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';

import { CartCookies } from '../cart/cart-cookies';
import { AuthController } from './auth.controller';
import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import { GoogleSignInDto } from './dto/google-sign-in.dto';
import { LoginDto } from './dto/login.dto';
import { PasswordResetConfirmDto, PasswordResetRequestDto } from './dto/password-reset.dto';
import { SignupDto } from './dto/signup.dto';

import type { AppConfigService } from '../config/app-config.service';
import type { AuthCookies } from './auth-cookies';
import type { AuthResult, AuthService } from './auth.service';
import type { GoogleAuthService } from './google-auth.service';
import type { PasswordResetService } from './password-reset.service';
import type { Request, Response } from 'express';

const user = {
  id: 'u1',
  name: 'Youssef Ali',
  email: 'youssef@dukkan.test',
  role: 'CUSTOMER' as const,
};
const tokens = { accessToken: 'jwt', refreshToken: 'opaque', expiresIn: 900 };
const result: AuthResult = { user, tokens };

type Call = (c: AuthController, req: Request, res: Response) => Promise<unknown>;

function setup(cookieJar: Record<string, unknown> = {}) {
  const auth = {
    signup: jest.fn().mockResolvedValue(result),
    login: jest.fn().mockResolvedValue(result),
    refresh: jest.fn().mockResolvedValue(result),
    logout: jest.fn().mockResolvedValue(undefined),
  };
  const cookies = {
    set: jest.fn(),
    clear: jest.fn(),
    readRefreshToken: jest.fn().mockReturnValue('cookie-token'),
  };
  const googleAuth = { signIn: jest.fn().mockResolvedValue(result) };
  const carts = { mergeGuestCart: jest.fn().mockResolvedValue(undefined) };
  const passwordReset = {
    request: jest.fn().mockResolvedValue(undefined),
    confirm: jest.fn().mockResolvedValue(undefined),
  };
  const controller = new AuthController(
    auth as unknown as AuthService,
    cookies as unknown as AuthCookies,
    googleAuth as unknown as GoogleAuthService,
    carts,
    new CartCookies({ get: () => 'test' } as unknown as AppConfigService),
    passwordReset as unknown as PasswordResetService,
  );
  const fakeReq: unknown = { cookies: cookieJar };
  const clearCookie = jest.fn();
  const fakeRes: unknown = { clearCookie };
  return {
    controller,
    auth,
    googleAuth,
    carts,
    cookies,
    passwordReset,
    clearCookie,
    req: fakeReq as Request,
    res: fakeRes as Response,
  };
}

const signupBody = Object.assign(new SignupDto(), {
  name: 'Youssef Ali',
  email: 'youssef@dukkan.test',
  password: 'longenough',
});
const loginBody = Object.assign(new LoginDto(), {
  email: 'youssef@dukkan.test',
  password: 'longenough',
});
const googleBody = Object.assign(new GoogleSignInDto(), { idToken: 'google.id.token' });

const signInCalls: [string, Call][] = [
  ['signup', (c, req, res) => c.signup(signupBody, req, res)],
  ['login', (c, req, res) => c.login(loginBody, req, res)],
  ['google', (c, req, res) => c.googleSignIn(googleBody, req, res)],
];

describe('AuthController', () => {
  it('signup: passes the validated body, sets cookies and returns only the user', async () => {
    const { controller, auth, cookies, req, res } = setup();

    await expect(controller.signup(signupBody, req, res)).resolves.toEqual({ user });

    expect(auth.signup).toHaveBeenCalledWith(signupBody);
    expect(cookies.set).toHaveBeenCalledWith(res, tokens);
  });

  it('login: same contract', async () => {
    const { controller, auth, cookies, req, res } = setup();

    await expect(controller.login(loginBody, req, res)).resolves.toEqual({ user });

    expect(auth.login).toHaveBeenCalledWith(loginBody);
    expect(cookies.set).toHaveBeenCalledWith(res, tokens);
  });

  it('google: passes the validated body to GoogleAuthService and sets cookies', async () => {
    const { controller, googleAuth, cookies, req, res } = setup();

    await expect(controller.googleSignIn(googleBody, req, res)).resolves.toEqual({ user });

    expect(googleAuth.signIn).toHaveBeenCalledWith(googleBody);
    expect(cookies.set).toHaveBeenCalledWith(res, tokens);
  });

  it('google: lets service errors through untouched (the filter maps them)', async () => {
    const { controller, googleAuth, cookies, carts, req, res } = setup();
    const error = new UnauthorizedException({ code: 'GOOGLE_TOKEN_INVALID' });
    googleAuth.signIn.mockRejectedValue(error);

    await expect(controller.googleSignIn(googleBody, req, res)).rejects.toBe(error);
    expect(cookies.set).not.toHaveBeenCalled();
    expect(carts.mergeGuestCart).not.toHaveBeenCalled();
  });

  it.each(signInCalls)(
    '%s: merges the guest cart into the account before setting cookies',
    async (_name, call) => {
      const { controller, carts, cookies, req, res } = setup({ dk_cart: 'guest-cart-1' });

      await call(controller, req, res);

      expect(carts.mergeGuestCart).toHaveBeenCalledWith('u1', 'guest-cart-1');
      const [mergeOrder] = carts.mergeGuestCart.mock.invocationCallOrder;
      const [setOrder] = cookies.set.mock.invocationCallOrder;
      expect(mergeOrder).toBeLessThan(setOrder ?? 0);
    },
  );

  it('clears the guest cart cookie once the cart is merged', async () => {
    const { controller, clearCookie, req, res } = setup({ dk_cart: 'guest-cart-1' });

    await controller.login(loginBody, req, res);

    expect(clearCookie).toHaveBeenCalledWith('dk_cart', expect.objectContaining({ path: '/' }));
  });

  it('passes no cart id when the guest has no cart cookie, and clears nothing', async () => {
    const { controller, carts, clearCookie, req, res } = setup();

    await controller.login(loginBody, req, res);

    expect(carts.mergeGuestCart).toHaveBeenCalledWith('u1', undefined);
    expect(clearCookie).not.toHaveBeenCalled();
  });

  it('refresh: reads the cookie and does not merge a cart', async () => {
    const { controller, auth, cookies, carts, req, res } = setup({ dk_cart: 'guest-cart-1' });

    await expect(controller.refresh(req, res)).resolves.toEqual({ user });

    expect(cookies.readRefreshToken).toHaveBeenCalledWith(req);
    expect(auth.refresh).toHaveBeenCalledWith('cookie-token');
    expect(cookies.set).toHaveBeenCalledWith(res, tokens);
    expect(carts.mergeGuestCart).not.toHaveBeenCalled();
  });

  it('refresh: clears the cookies and rethrows when the session is dead', async () => {
    const { controller, auth, cookies, req, res } = setup();
    const error = new UnauthorizedException({ code: 'SESSION_EXPIRED' });
    auth.refresh.mockRejectedValue(error);

    await expect(controller.refresh(req, res)).rejects.toBe(error);
    expect(cookies.clear).toHaveBeenCalledWith(res);
    expect(cookies.set).not.toHaveBeenCalled();
  });

  it('logout: revokes the cookie token and clears the cookies', async () => {
    const { controller, auth, cookies, req, res } = setup();

    await expect(controller.logout(req, res)).resolves.toBeUndefined();

    expect(auth.logout).toHaveBeenCalledWith('cookie-token');
    expect(cookies.clear).toHaveBeenCalledWith(res);
  });

  it('password-reset: hands the body to the service and answers nothing either way', async () => {
    const { controller, passwordReset } = setup();
    const body = Object.assign(new PasswordResetRequestDto(), {
      email: 'youssef@dukkan.test',
      locale: 'ar' as const,
    });

    await expect(controller.requestPasswordReset(body)).resolves.toBeUndefined();
    expect(passwordReset.request).toHaveBeenCalledWith(body);
  });

  it("password-reset/confirm: sets the password, then clears this browser's cookies", async () => {
    const { controller, passwordReset, cookies, res } = setup();
    const body = Object.assign(new PasswordResetConfirmDto(), {
      token: 'a'.repeat(43),
      password: 'brand-new-password',
    });

    await controller.confirmPasswordReset(body, res);

    expect(passwordReset.confirm).toHaveBeenCalledWith(body);
    expect(cookies.clear).toHaveBeenCalledWith(res);
  });

  it('password-reset/confirm: keeps the cookies when the link is refused', async () => {
    const { controller, passwordReset, cookies, res } = setup();
    passwordReset.confirm.mockRejectedValueOnce(new Error('RESET_TOKEN_INVALID'));
    const body = Object.assign(new PasswordResetConfirmDto(), {
      token: 'a'.repeat(43),
      password: 'brand-new-password',
    });

    await expect(controller.confirmPasswordReset(body, res)).rejects.toThrow();
    expect(cookies.clear).not.toHaveBeenCalled();
  });

  it('is public (it starts sessions) and rate limits signup, login, Google sign-in and resets', () => {
    const reflector = new Reflector();
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, AuthController)).toBe(true);
    const guardsOf = (name: keyof AuthController) =>
      reflector.get<unknown[] | undefined>(
        '__guards__',
        Reflect.get(AuthController.prototype, name) as () => unknown,
      );
    expect(guardsOf('signup')).toEqual([ThrottlerGuard]);
    expect(guardsOf('login')).toEqual([ThrottlerGuard]);
    expect(guardsOf('googleSignIn')).toEqual([ThrottlerGuard]);
    expect(guardsOf('requestPasswordReset')).toEqual([ThrottlerGuard]);
    expect(guardsOf('confirmPasswordReset')).toEqual([ThrottlerGuard]);
    expect(guardsOf('refresh')).toBeUndefined();
    expect(guardsOf('logout')).toBeUndefined();
  });
});
