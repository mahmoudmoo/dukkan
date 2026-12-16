import { describe, expect, it } from 'vitest';

import {
  GOOGLE_ID_TOKEN_MAX_LENGTH,
  GoogleSignInSchema,
  LoginSchema,
  MeSchema,
  PASSWORD_MAX_LENGTH,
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
