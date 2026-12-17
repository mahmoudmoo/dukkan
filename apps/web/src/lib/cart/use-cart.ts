'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { CART_CSRF_HEADER, CART_CSRF_VALUE, type Cart, CartSchema } from '@dukkan/shared';

import { addToCart, setLineQuantity, EMPTY_CART } from './cart-state';

export const CART_KEY = ['cart'] as const;

/** Every cart write carries this header; the API refuses a write without it (CSRF). */
const CSRF_HEADERS = { [CART_CSRF_HEADER]: CART_CSRF_VALUE };

async function readCart(): Promise<Cart> {
  return CartSchema.parse(await apiFetch<unknown>('/cart'));
}

async function writeCart(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<Cart> {
  const answer = await apiFetch<unknown>(path, {
    method,
    headers: CSRF_HEADERS,
    ...(body === undefined ? {} : { body }),
  });
  return CartSchema.parse(answer);
}

/** The shopper's cart (guest or signed in); the API decides whose from the cookies. */
export function useCart() {
  return useQuery({ queryKey: CART_KEY, queryFn: readCart, staleTime: 30_000 });
}

/**
 * A cart write that shows its result at once: the cached cart is changed before the request,
 * put back if the request fails, and replaced by the API's answer when it succeeds.
 */
function useCartWrite<Input>(
  request: (input: Input) => Promise<Cart>,
  optimistic: (cart: Cart, input: Input) => Cart,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onMutate: async (input: Input) => {
      await queryClient.cancelQueries({ queryKey: CART_KEY });
      const previous = queryClient.getQueryData<Cart>(CART_KEY);
      queryClient.setQueryData<Cart>(CART_KEY, optimistic(previous ?? EMPTY_CART, input));
      return { previous };
    },
    onError: (_error, _input, context) => {
      queryClient.setQueryData(CART_KEY, context?.previous);
    },
    onSuccess: (cart) => {
      queryClient.setQueryData(CART_KEY, cart);
    },
  });
}

export interface AddToCartInput {
  productId: string;
  quantity: number;
}

/** `POST /cart/items`: adds units to the product's line (the API caps it at 10 and stock). */
export function useAddToCart() {
  return useCartWrite(
    (input: AddToCartInput) => writeCart('/cart/items', 'POST', input),
    (cart, input) => addToCart(cart, input.productId, input.quantity),
  );
}

/** `PATCH /cart/items/:productId`: sets a line's quantity; 0 removes it. */
export function useSetCartQuantity() {
  return useCartWrite(
    (input: AddToCartInput) =>
      writeCart(`/cart/items/${encodeURIComponent(input.productId)}`, 'PATCH', {
        quantity: input.quantity,
      }),
    (cart, input) => setLineQuantity(cart, input.productId, input.quantity),
  );
}

/** `DELETE /cart/items/:productId`. */
export function useRemoveFromCart() {
  return useCartWrite(
    (productId: string) => writeCart(`/cart/items/${encodeURIComponent(productId)}`, 'DELETE'),
    (cart, productId) => setLineQuantity(cart, productId, 0),
  );
}
