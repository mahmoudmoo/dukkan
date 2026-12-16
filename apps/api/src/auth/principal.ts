import type { Role } from '@dukkan/shared';

import type { Request } from 'express';

/**
 * Who the request acts for, taken from the verified access token. `role` is the only source of
 * authorization (Standards §10) — never the body, query or path.
 */
export interface AuthPrincipal {
  userId: string;
  role: Role;
}

/** A request after `JwtAuthGuard` accepted it. */
export interface AuthenticatedRequest extends Request {
  principal?: AuthPrincipal;
}
