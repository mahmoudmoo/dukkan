import { z } from 'zod';

/**
 * Stable, machine-readable error codes returned by the API. Clients branch on
 * `code`, never on `message` (which is human-readable and may change).
 * Feature issues add their own codes here (auth, cart, orders, assistant).
 */
export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  /**
   * 503: the database is momentarily saturated (no free connection, or a lock conflict it
   * resolved by aborting this request). Nothing was written; retry after a short pause.
   */
  SERVICE_BUSY: 'SERVICE_BUSY',
  BAD_REQUEST: 'BAD_REQUEST',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * Every non-2xx API response has this shape. `requestId` lets support match a
 * user-reported error to server logs without exposing internals.
 */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string(),
    requestId: z.string().min(1),
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;
