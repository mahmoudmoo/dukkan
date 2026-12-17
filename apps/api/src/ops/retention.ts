import { GUEST_CART_TTL_DAYS } from '@dukkan/shared';

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Guest carts nobody touched for longer than this are deleted (the cookie has expired too). */
export const GUEST_CART_RETENTION_DAYS = GUEST_CART_TTL_DAYS;
/** Assistant conversations with no message for longer than this are deleted. */
export const CONVERSATION_RETENTION_DAYS = 30;
/** Search log rows (a query hash and a count) older than this are deleted. */
export const SEARCH_LOG_RETENTION_DAYS = 90;
/** At most this many PENDING or FAILED products are embedded again by one daily run. */
export const EMBEDDING_RETRY_LIMIT = 50;

/** The instant `days` whole days before `now`: rows strictly older than it are removed. */
export function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}
