import { describe, expect, it } from 'vitest';

import {
  GOOGLE_ID_TOKEN_MAX_LENGTH,
  GoogleSignInSchema,
  LoginSchema,
  MeSchema,
  PASSWORD_MAX_LENGTH,
  PasswordResetConfirmSchema,
  PasswordResetRequestSchema,
  PasswordSchema,
  SessionSchema,
  SignupSchema,
} from './auth';

const signup = {
  name: '  Mona Adel ',
  email: ' Mona.Adel@Dukkan.Test ',
  password: 'correct horse',
};

function firstMessage(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues[0]?.message;
}

describe('SignupSchema', () => {
  it('trims the name and normalises the email', () => {
    expect(SignupSchema.parse(signup)).toEqual({
      name: 'Mona Adel',
      email: 'mona.adel@dukkan.test',
      password: 'correct horse',
    });
  });

  it('strips a client-supplied role, so signup can never pick its own role', () => {
    expect(SignupSchema.parse({ ...signup, role: 'ADMIN' })).not.toHaveProperty('role');
  });

  it.each([
    [{ name: 'A' }, 'nameTooShort'],
    [{ name: 'x'.repeat(81) }, 'nameTooLong'],
    [{ email: 'not-an-email' }, 'emailInvalid'],
    [{ email: `${'a'.repeat(250)}@x.eg` }, 'emailInvalid'],
    [{ password: 'short' }, 'passwordTooShort'],
  ])('rejects %o with %s', (override, message) => {
    expect(firstMessage(SignupSchema.safeParse({ ...signup, ...override }))).toBe(message);
  });
});

describe('PasswordSchema (password policy)', () => {
  it('accepts exactly 8 and up to the maximum length', () => {
    expect(PasswordSchema.safeParse('12345678').success).toBe(true);
    expect(PasswordSchema.safeParse('x'.repeat(PASSWORD_MAX_LENGTH)).success).toBe(true);
  });

  it('rejects 7 characters and anything over the maximum (bounded hashing cost)', () => {
    expect(firstMessage(PasswordSchema.safeParse('1234567'))).toBe('passwordTooShort');
    expect(firstMessage(PasswordSchema.safeParse('x'.repeat(PASSWORD_MAX_LENGTH + 1)))).toBe(
      'passwordTooLong',
    );
  });
});

describe('LoginSchema', () => {
  it('only checks the password for presence', () => {
    expect(LoginSchema.parse({ email: 'A@B.eg', password: 'x' })).toEqual({
      email: 'a@b.eg',
      password: 'x',
    });
    expect(firstMessage(LoginSchema.safeParse({ email: 'a@b.eg', password: '' }))).toBe(
      'passwordRequired',
    );
  });
});

describe('GoogleSignInSchema', () => {
  it('accepts a token and caps its length', () => {
    expect(GoogleSignInSchema.parse({ idToken: ' abc ' })).toEqual({ idToken: 'abc' });
    expect(
      GoogleSignInSchema.safeParse({ idToken: 'x'.repeat(GOOGLE_ID_TOKEN_MAX_LENGTH + 1) }).success,
    ).toBe(false);
  });
});

describe('MeSchema / SessionSchema', () => {
  it('describes the signed-in user without any secret', () => {
    const user = { id: 'u1', name: 'Mona', email: 'mona@dukkan.test', role: 'CUSTOMER' };

    expect(SessionSchema.parse({ user })).toEqual({ user });
    expect(MeSchema.safeParse({ ...user, role: 'OWNER' }).success).toBe(false);
  });
});

describe('PasswordResetRequestSchema', () => {
  it('normalizes the email and needs a known locale', () => {
    expect(PasswordResetRequestSchema.parse({ email: ' Mona@Dukkan.TEST ', locale: 'ar' })).toEqual(
      { email: 'mona@dukkan.test', locale: 'ar' },
    );
    expect(PasswordResetRequestSchema.safeParse({ email: 'a@b.co', locale: 'fr' }).success).toBe(
      false,
    );
  });
});

describe('PasswordResetConfirmSchema', () => {
  const token = 'a'.repeat(43);

  it('accepts a base64url token and a policy-compliant password', () => {
    expect(PasswordResetConfirmSchema.parse({ token, password: 'new-password' })).toEqual({
      token,
      password: 'new-password',
    });
  });

  it.each(['short', 'a'.repeat(129), `${'a'.repeat(40)}/+=`])('rejects the token %s', (bad) => {
    const result = PasswordResetConfirmSchema.safeParse({ token: bad, password: 'new-password' });
    expect(result.error?.issues[0]?.message).toBe('resetTokenInvalid');
  });

  it('holds the new password to the signup policy', () => {
    const result = PasswordResetConfirmSchema.safeParse({ token, password: 'short' });
    expect(result.error?.issues[0]?.message).toBe('passwordTooShort');
  });
});
