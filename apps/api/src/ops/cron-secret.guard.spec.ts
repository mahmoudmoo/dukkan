import { HttpStatus, type ExecutionContext } from '@nestjs/common';

import { ErrorCode } from '@dukkan/shared';

import { CronSecretGuard } from './cron-secret.guard';

import type { AppConfigService } from '../config/app-config.service';

const SECRET = 's'.repeat(48);

function guard(secret: string | undefined) {
  return new CronSecretGuard({ get: () => secret } as unknown as AppConfigService);
}

function context(authorization?: string): ExecutionContext {
  const headers = authorization === undefined ? {} : { authorization };
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

function statusOf(run: () => unknown): { status: number; body: unknown } {
  try {
    run();
  } catch (error) {
    const http = error as { getStatus(): number; getResponse(): unknown };
    return { status: http.getStatus(), body: http.getResponse() };
  }
  throw new Error('expected the guard to throw');
}

describe('CronSecretGuard (unit)', () => {
  it('lets the right bearer token in', () => {
    expect(guard(SECRET).canActivate(context(`Bearer ${SECRET}`))).toBe(true);
  });

  it.each([
    ['no header', undefined],
    ['an empty bearer', 'Bearer '],
    ['a wrong token', `Bearer ${'x'.repeat(48)}`],
    ['a prefix of the secret', `Bearer ${SECRET.slice(0, 10)}`],
    ['the secret without the scheme', SECRET],
    ['another scheme', `Basic ${SECRET}`],
  ])('answers 401 for %s', (_label, header) => {
    expect(statusOf(() => guard(SECRET).canActivate(context(header))).status).toBe(
      HttpStatus.UNAUTHORIZED,
    );
  });

  it('answers 503 CRON_DISABLED when no secret is configured, even with a header', () => {
    const { status, body } = statusOf(() =>
      guard(undefined).canActivate(context('Bearer anything')),
    );
    expect(status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(body).toMatchObject({ code: ErrorCode.CRON_DISABLED });
  });
});
