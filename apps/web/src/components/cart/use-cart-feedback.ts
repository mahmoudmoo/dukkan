'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';

import { useToast } from '@/components/ui/toast';
import { ApiRequestError } from '@/lib/api/client';
import { useAddToCart } from '@/lib/cart/use-cart';
import { ErrorCode } from '@dukkan/shared';

type CartErrorKey = 'outOfStock' | 'notFound' | 'full' | 'generic';

/** The message key for a failed cart write: the API's code when we know it, else "try again". */
export function cartErrorKey(error: unknown): CartErrorKey {
  if (!(error instanceof ApiRequestError)) return 'generic';
  switch (error.code) {
    case ErrorCode.OUT_OF_STOCK:
      return 'outOfStock';
    case ErrorCode.PRODUCT_NOT_FOUND:
      return 'notFound';
    case ErrorCode.CART_FULL:
      return 'full';
    default:
      return 'generic';
  }
}

/** Shows the toast for a failed cart write. */
export function useCartErrorToast() {
  const t = useTranslations('cart.errors');
  const toast = useToast();
  return useCallback(
    (error: unknown) => {
      toast.show(t(cartErrorKey(error)), 'error');
    },
    [t, toast],
  );
}

/**
 * Adds units of a product and says so: "Added to your cart." with a "View cart" link, or why it
 * failed (the badge rolls back on its own).
 */
export function useAddToCartWithFeedback() {
  const t = useTranslations('cart');
  const toast = useToast();
  const showError = useCartErrorToast();
  const mutation = useAddToCart();
  const { mutate } = mutation;
  const add = useCallback(
    (productId: string, quantity: number) => {
      mutate(
        { productId, quantity },
        {
          onSuccess: () => {
            toast.show(t('added'), 'success', { label: t('viewCart'), href: '/cart' });
          },
          onError: showError,
        },
      );
    },
    [mutate, toast, t, showError],
  );
  return { add, isPending: mutation.isPending };
}
