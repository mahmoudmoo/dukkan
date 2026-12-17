'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { EMPTY_CART } from '@/lib/cart/cart-state';
import { CART_KEY } from '@/lib/cart/use-cart';
import {
  CheckoutResultSchema,
  IDEMPOTENCY_KEY_HEADER,
  OrderDetailSchema,
  OrderPageSchema,
  type CheckoutInput,
  type CheckoutResult,
  type OrderDetail,
  type OrderPage,
} from '@dukkan/shared';

export const ORDERS_KEY = ['orders'] as const;

const orderKey = (id: string) => [...ORDERS_KEY, 'detail', id] as const;

/** `GET /orders?page=`: the shopper's own orders, newest first. */
export function useOrders(page: number) {
  return useQuery({
    queryKey: [...ORDERS_KEY, 'page', page],
    queryFn: async (): Promise<OrderPage> =>
      OrderPageSchema.parse(await apiFetch<unknown>(`/orders?page=${String(page)}`)),
    placeholderData: keepPreviousData,
  });
}

/** `GET /orders/:id`: one of the shopper's orders, with its lines (404 for anyone else's). */
export function useOrder(id: string, enabled = true) {
  return useQuery({
    queryKey: orderKey(id),
    queryFn: async (): Promise<OrderDetail> =>
      OrderDetailSchema.parse(await apiFetch<unknown>(`/orders/${encodeURIComponent(id)}`)),
    enabled,
  });
}

export interface PlaceOrderInput {
  /** One UUID per checkout attempt, sent again on every retry of it. */
  idempotencyKey: string;
  body: CheckoutInput;
}

/**
 * `POST /checkout`. The `Idempotency-Key` makes a retry (or a second click) answer with the same
 * order instead of a new one. On success the cart is empty on the server, so the cached cart is
 * emptied too, and the order lists are refetched when next shown.
 */
export function usePlaceOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ idempotencyKey, body }: PlaceOrderInput): Promise<CheckoutResult> =>
      CheckoutResultSchema.parse(
        await apiFetch<unknown>('/checkout', {
          method: 'POST',
          headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
          body,
        }),
      ),
    onSuccess: async () => {
      queryClient.setQueryData(CART_KEY, EMPTY_CART);
      await queryClient.invalidateQueries({ queryKey: ORDERS_KEY });
    },
  });
}
