import { ApiRequestError } from '@/lib/api/client';

/** API error codes with their own message on the auth pages; anything else is the generic one. */
const API_ERRORS = [
  'INVALID_CREDENTIALS',
  'EMAIL_TAKEN',
  'RATE_LIMITED',
  'GOOGLE_TOKEN_INVALID',
  'GOOGLE_EMAIL_UNVERIFIED',
  'GOOGLE_SIGN_IN_DISABLED',
  'RESET_TOKEN_INVALID',
] as const;

/** Message keys the shared Zod schemas use for field errors (`@dukkan/shared` auth.ts). */
const FIELD_ERRORS = [
  'emailInvalid',
  'nameTooShort',
  'nameTooLong',
  'passwordTooShort',
  'passwordTooLong',
  'passwordRequired',
  'resetTokenInvalid',
  'passwordsDoNotMatch',
] as const;

export type AuthErrorKey = (typeof API_ERRORS)[number] | (typeof FIELD_ERRORS)[number] | 'generic';

/** Maps a failed API call to a message key by its stable `code`, never by its message. */
export function apiErrorKey(error: Error): AuthErrorKey {
  const code = error instanceof ApiRequestError ? error.code : '';
  return API_ERRORS.find((known) => known === code) ?? 'generic';
}

/** Maps a Zod issue message (an i18n key) to a message key; unexpected ones become generic. */
export function fieldErrorKey(message: string | undefined): AuthErrorKey {
  return FIELD_ERRORS.find((known) => known === message) ?? 'generic';
}
