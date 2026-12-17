import { canMoveOrder, type OrderStatus } from '@dukkan/shared';

/** The one step forward the row's action button offers: ship a new order, deliver a shipped one. */
export interface NextStep {
  to: 'SHIPPED' | 'DELIVERED';
  label: 'markShipped' | 'markDelivered';
  ariaLabel: 'markShippedLabel' | 'markDeliveredLabel';
  done: 'markedShipped' | 'markedDelivered';
}

const SHIP: NextStep = {
  to: 'SHIPPED',
  label: 'markShipped',
  ariaLabel: 'markShippedLabel',
  done: 'markedShipped',
};
const DELIVER: NextStep = {
  to: 'DELIVERED',
  label: 'markDelivered',
  ariaLabel: 'markDeliveredLabel',
  done: 'markedDelivered',
};

/** Delivered and cancelled orders are final, so they get no button. */
export function nextStepOf(status: OrderStatus): NextStep | null {
  if (status === 'NEW') return SHIP;
  if (status === 'SHIPPED') return DELIVER;
  return null;
}

/** Only an order that has not shipped yet can be cancelled (its units go back in stock). */
export function canCancel(status: OrderStatus): boolean {
  return canMoveOrder(status, 'CANCELLED');
}
