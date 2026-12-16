import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '@/lib/api/client';

import { apiErrorKey, fieldErrorKey } from './auth-messages';

describe('apiErrorKey', () => {
  it('uses the stable code of a known API error', () => {
    expect(apiErrorKey(new ApiRequestError(409, 'EMAIL_TAKEN'))).toBe('EMAIL_TAKEN');
  });

  it('falls back to the generic message for unknown codes and other errors', () => {
    expect(apiErrorKey(new ApiRequestError(500, 'INTERNAL_ERROR'))).toBe('generic');
    expect(apiErrorKey(new TypeError('Failed to fetch'))).toBe('generic');
  });
});

describe('fieldErrorKey', () => {
  it('passes through the shared schema keys', () => {
    expect(fieldErrorKey('passwordTooShort')).toBe('passwordTooShort');
  });

  it('maps anything unexpected to the generic message', () => {
    expect(fieldErrorKey('Invalid input')).toBe('generic');
    expect(fieldErrorKey(undefined)).toBe('generic');
  });
});
