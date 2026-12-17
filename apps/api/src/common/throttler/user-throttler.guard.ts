import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import type { AuthenticatedRequest } from '../../auth/principal';

/**
 * Rate limit per signed-in user instead of per IP (Standards §10: orders 10/min/user, admin reindex 1/min), so
 * shoppers behind one carrier-grade NAT do not share a budget. Runs after the global auth
 * guards, so the principal is already set; the IP is only a fallback.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const { principal, ip } = req as unknown as AuthenticatedRequest;
    return Promise.resolve(principal ? `user:${principal.userId}` : `ip:${ip ?? 'unknown'}`);
  }
}
