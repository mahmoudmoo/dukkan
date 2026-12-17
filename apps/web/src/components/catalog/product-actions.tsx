'use client';

import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { QuantityStepper } from '@/components/cart/quantity-stepper';
import { useAddToCartWithFeedback } from '@/components/cart/use-cart-feedback';
import { CART_MAX_QUANTITY, type StockState } from '@dukkan/shared';

/** Upper bound of the stepper when the API only says "in stock" (it never reveals the count). */
export const MAX_QUANTITY = CART_MAX_QUANTITY;

export interface ProductActionsProps {
  productId: string;
  stockState: StockState;
  stockLeft: number | null;
}

/**
 * Quantity stepper, "Add to cart" and "Ask the assistant about this". "Add to cart" adds the
 * chosen quantity (disabled and labelled when sold out); the assistant button is wired in DUK-19
 * and until then stays in place, focusable, and says why it does nothing.
 */
export function ProductActions({
  productId,
  stockState,
  stockLeft,
}: Readonly<ProductActionsProps>) {
  const t = useTranslations('catalog');
  const [quantity, setQuantity] = useState(1);
  const hintId = useId();
  const { add, isPending } = useAddToCartWithFeedback();
  const soldOut = stockState === 'out_of_stock';
  const max = stockState === 'low_stock' && stockLeft !== null ? stockLeft : MAX_QUANTITY;

  return (
    <div className="flex flex-col items-start gap-3.5">
      <div className="mt-1.5 flex w-full flex-wrap items-center gap-3">
        <QuantityStepper
          size="lg"
          label={t('product.quantity')}
          value={soldOut ? 0 : quantity}
          max={max}
          disabled={soldOut}
          onChange={setQuantity}
        />
        <button
          type="button"
          disabled={soldOut}
          aria-busy={isPending}
          onClick={() => {
            add(productId, quantity);
          }}
          className="bg-primary focus-visible:ring-ring min-h-[54px] flex-[1_1_220px] rounded-[14px] px-[22px] py-3.5 text-[17px] font-extrabold text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        >
          {soldOut ? t('product.outOfStock') : t('addToCart')}
        </button>
      </div>
      <button
        type="button"
        aria-disabled="true"
        aria-describedby={`${hintId}-ask`}
        title={t('assistantSoon')}
        className="bg-lilac text-indigo flex min-h-12 cursor-not-allowed items-center gap-2 rounded-[14px] px-[18px] py-3 font-extrabold"
      >
        <Sparkles className="size-[18px]" aria-hidden="true" />
        {t('product.askAbout')}
      </button>
      <span id={`${hintId}-ask`} hidden>
        {t('assistantSoon')}
      </span>
    </div>
  );
}
