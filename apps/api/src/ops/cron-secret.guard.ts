import { createHash, timingSafeEqual } from 'node:crypto';

import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import { ErrorCode } from '@dukkan/shared';

import { AppConfigService } from '../config/app-config.service';

import type { Request } from 'express';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/**
 * Lets only Vercel Cron in: it sends `Authorization: Bearer $CRON_SECRET`.
 *
 * Threat: anyone on the internet triggering deletes or paid embedding calls. The comparison is
 * constant-time over SHA-256 digests, so neither the secret's content nor its length leaks
 * through timing.
 *
 * @throws ServiceUnavailableException 503 `CRON_DISABLED` when no secret is configured.
 * @throws UnauthorizedException 401 for a missing or wrong token.
 */
@Injectable()
export class CronSecretGuard implements CanActivate {
  constructor(private readonly config: AppConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get('CRON_SECRET');
    if (expected === undefined) {
      throw new ServiceUnavailableException({
        code: ErrorCode.CRON_DISABLED,
        message: 'The daily job is not configured on this server.',
      });
    }
    const header = context.switchToHttp().getRequest<Request>().headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
    if (token === '' || !timingSafeEqual(digest(token), digest(expected))) {
      throw new UnauthorizedException('Missing or invalid cron token');
    }
    return true;
  }
}
