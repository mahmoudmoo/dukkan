import { shippingFor } from '@dukkan/shared';

export interface PricedLine {
  priceEgp: number;
  quantity: number;
}

export interface OrderTotals {
  subtotalEgp: number;
  shippingEgp: number;
  totalEgp: number;
}

/**
 * An order's amounts from the prices read under the stock lock, never from the request (the
 * client sends no prices). Whole pounds, so integer math is exact.
 */
export function orderTotals(lines: readonly PricedLine[]): OrderTotals {
  const subtotalEgp = lines.reduce((sum, line) => sum + line.priceEgp * line.quantity, 0);
  const shippingEgp = shippingFor(subtotalEgp);
  return { subtotalEgp, shippingEgp, totalEgp: subtotalEgp + shippingEgp };
}
