import { z } from 'zod';

import { ProductSummarySchema, SlugSchema } from './catalog';

/** Longest message a shopper can send the assistant, in characters after trimming. */
export const ASSISTANT_TEXT_MAX_LENGTH = 500;
/** The assistant may propose at most this many units of a product at once. */
export const ASSISTANT_PROPOSE_MAX_QUANTITY = 3;
/** A proposal the shopper has not confirmed in this many minutes can no longer be confirmed. */
export const ASSISTANT_ACTION_TTL_MINUTES = 10;
/** Product cards in one reply, at most. */
export const ASSISTANT_REPLY_PRODUCTS_MAX = 6;
/** Messages a shopper's cart may send in one window of {@link ASSISTANT_RATE_WINDOW_MINUTES}. */
export const ASSISTANT_RATE_LIMIT = 15;
export const ASSISTANT_RATE_WINDOW_MINUTES = 10;

/** The storefront languages; the assistant answers in the shopper's. */
export const AssistantLocaleSchema = z.enum(['ar', 'en']);
export type AssistantLocale = z.infer<typeof AssistantLocaleSchema>;

/** A conversation or action id (cuid2): only letters and digits, so it is safe in a path. */
const AssistantIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9]+$/);

/**
 * Body of `POST /assistant/messages`. `conversationId` continues an earlier conversation of the
 * same shopper (an unknown or foreign one starts a new conversation); `contextProductSlug` is the
 * product page the shopper is on, if any.
 */
export const AssistantMessageInputSchema = z.object({
  conversationId: AssistantIdSchema.optional(),
  text: z.string().trim().min(1).max(ASSISTANT_TEXT_MAX_LENGTH),
  locale: AssistantLocaleSchema,
  contextProductSlug: SlugSchema.optional(),
});
export type AssistantMessageInput = z.infer<typeof AssistantMessageInputSchema>;

export const AssistantActionTypeSchema = z.enum(['ADD_TO_CART']);
export type AssistantActionType = z.infer<typeof AssistantActionTypeSchema>;

/**
 * An add-to-cart the assistant proposed. Nothing is in the cart yet: it only happens when the
 * shopper taps confirm (`POST /assistant/actions/:id/confirm`) before `expiresAt`.
 */
export const PendingAssistantActionSchema = z.object({
  id: z.string(),
  type: AssistantActionTypeSchema,
  /** The product as it is in the catalog now: name, price and stock come from the database. */
  product: ProductSummarySchema,
  quantity: z.number().int().min(1).max(ASSISTANT_PROPOSE_MAX_QUANTITY),
  expiresAt: z.iso.datetime(),
});
export type PendingAssistantAction = z.infer<typeof PendingAssistantActionSchema>;

export const AssistantReplySchema = z.object({
  text: z.string(),
  /** Cards for the products the reply talks about, with prices read from the database. */
  products: z.array(ProductSummarySchema).max(ASSISTANT_REPLY_PRODUCTS_MAX).optional(),
  pendingAction: PendingAssistantActionSchema.optional(),
});
export type AssistantReply = z.infer<typeof AssistantReplySchema>;

/** `POST /assistant/messages`. */
export const AssistantMessageResponseSchema = z.object({
  conversationId: z.string(),
  reply: AssistantReplySchema,
});
export type AssistantMessageResponse = z.infer<typeof AssistantMessageResponseSchema>;

/** Path parameters of `POST /assistant/actions/:id/confirm` and `/reject`. */
export const AssistantActionParamsSchema = z.object({ id: AssistantIdSchema });
export type AssistantActionParams = z.infer<typeof AssistantActionParamsSchema>;

/** `POST /assistant/actions/:id/confirm`. */
export const AssistantConfirmResponseSchema = z.object({
  status: z.literal('CONFIRMED'),
  /** Units across the whole cart after the add, for the header badge. */
  cartItemCount: z.number().int().min(0),
});
export type AssistantConfirmResponse = z.infer<typeof AssistantConfirmResponseSchema>;

/** `POST /assistant/actions/:id/reject`. */
export const AssistantRejectResponseSchema = z.object({ status: z.literal('REJECTED') });
export type AssistantRejectResponse = z.infer<typeof AssistantRejectResponseSchema>;
