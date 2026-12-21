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
  /** 409: signup with an email that already has an account. */
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  /** 401: wrong email or password — deliberately the same for both (no account enumeration). */
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  /** 401: the refresh token is missing, unknown, expired, revoked or reused; sign in again. */
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  /** 401: the Google ID token failed verification (signature, audience, issuer or expiry). */
  GOOGLE_TOKEN_INVALID: 'GOOGLE_TOKEN_INVALID',
  /** 403: Google has not verified the account's email, so it cannot identify a Dukkan account. */
  GOOGLE_EMAIL_UNVERIFIED: 'GOOGLE_EMAIL_UNVERIFIED',
  /** 503: this deployment has no Google client id configured, so Google sign-in is off. */
  GOOGLE_SIGN_IN_DISABLED: 'GOOGLE_SIGN_IN_DISABLED',
  /** 400: the forgot-password link is unknown, already used or expired; ask for a new one. */
  RESET_TOKEN_INVALID: 'RESET_TOKEN_INVALID',
  /** 409: no free product slug could be reserved (concurrent creates); retry the request. */
  SLUG_TAKEN: 'SLUG_TAKEN',
  /** 413: an uploaded file is larger than the endpoint accepts (2 MB for product images). */
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  /** 415: the uploaded bytes are not a JPEG, PNG or WebP image, whatever the file name says. */
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  /** 503: this deployment has no image storage configured (no Blob token), so uploads are off. */
  UPLOADS_DISABLED: 'UPLOADS_DISABLED',
  /** 404: the product does not exist or is no longer for sale (or is not in this cart). */
  PRODUCT_NOT_FOUND: 'PRODUCT_NOT_FOUND',
  /**
   * 409: the product has no units left (cart), or fewer than the cart asks for (checkout, where
   * `details` lists the product ids: `{ path: 'productId', message: <id> }`).
   */
  OUT_OF_STOCK: 'OUT_OF_STOCK',
  /** 409: the cart already holds `CART_MAX_LINES` different products. */
  CART_FULL: 'CART_FULL',
  /** 400: checkout with an empty cart. */
  CART_EMPTY: 'CART_EMPTY',
  /**
   * 409: at checkout, a cart line's product is no longer for sale; `details` lists the product
   * ids like `OUT_OF_STOCK`. The shopper reviews the cart and tries again.
   */
  CART_CHANGED: 'CART_CHANGED',
  /** 402: the test card was declined (or is not one of the test cards); nothing was charged. */
  PAYMENT_DECLINED: 'PAYMENT_DECLINED',
  /** 422: this `Idempotency-Key` was already used for a checkout with a different body. */
  IDEMPOTENCY_MISMATCH: 'IDEMPOTENCY_MISMATCH',
  /** 404: no such order, or it belongs to another shopper. */
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND',
  /** 409: the order's status cannot move that way (e.g. a shipped order cannot be cancelled). */
  INVALID_STATUS_TRANSITION: 'INVALID_STATUS_TRANSITION',
  /** 404: no such assistant action in this shopper's cart (another cart's action looks the same). */
  ACTION_NOT_FOUND: 'ACTION_NOT_FOUND',
  /** 409: the assistant's proposal is older than 10 minutes; ask the assistant again. */
  ACTION_EXPIRED: 'ACTION_EXPIRED',
  /** 409: the proposal was already confirmed or rejected the other way. */
  ACTION_ALREADY_HANDLED: 'ACTION_ALREADY_HANDLED',
  /**
   * 503: the assistant cannot answer right now (the AI model is down, slow or not configured, or
   * the daily safety cap is reached). The rest of the store keeps working.
   */
  ASSISTANT_UNAVAILABLE: 'ASSISTANT_UNAVAILABLE',
  /** 503: this deployment has no `CRON_SECRET`, so the daily housekeeping endpoint is off. */
  CRON_DISABLED: 'CRON_DISABLED',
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
