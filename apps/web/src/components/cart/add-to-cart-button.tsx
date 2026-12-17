'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useAddToCartWithFeedback } from './use-cart-feedback';

export interface AddToCartButtonProps {
  productId: string;
  /** The product's name in the page language, for the button's accessible name. */
  name: string;
  soldOut: boolean;
}

/** The indigo "+" on a product card: adds one unit. Disabled (and says why) when sold out. */
export function AddToCartButton({ productId, name, soldOut }: Readonly<AddToCartButtonProps>) {
  const t = useTranslations();
  const { add, isPending } = useAddToCartWithFeedback();

  return (
    <button
      type="button"
      disabled={soldOut}
      aria-busy={isPending}
      aria-label={
        soldOut
          ? `${t('cart.addOne', { name })}: ${t('catalog.product.outOfStock')}`
          : t('cart.addOne', { name })
      }
      onClick={() => {
        add(productId, 1);
      }}
      className="bg-indigo focus-visible:ring-ring relative z-10 flex size-[46px] flex-none items-center justify-center rounded-[14px] text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Plus className="size-5" strokeWidth={2.6} aria-hidden="true" />
    </button>
  );
}
