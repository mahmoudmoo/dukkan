import type { OrderStatus } from '@dukkan/shared';

/**
 * Status chip colors (prototype `s-orders-*`: background, text). The prototype has no cancelled
 * chip; it uses the cart's "no longer available" pair so it reads as stopped, not as an error.
 * Every pair is at least 4.5:1.
 */
export const ORDER_STATUS_COLORS: Readonly<Record<OrderStatus, string>> = {
  NEW: 'bg-[#eee8ff] text-[#24125f]',
  SHIPPED: 'bg-[#fff0c2] text-[#6b4a00]',
  DELIVERED: 'bg-[#ddf7f0] text-[#0b6b53]',
  CANCELLED: 'bg-[#fde7e4] text-[#9b1c13]',
};
