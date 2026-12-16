'use client';

import { Minus, Plus, Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { formatNumber } from '@/lib/format';
import type { StockState } from '@dukkan/shared';

/** Upper bound of the stepper when the API only says "in stock" (it never reveals the count). */
export const MAX_QUANTITY = 10;

export interface ProductActionsProps {
  stockState: StockState;
  stockLeft: number | null;
}

/**
 * Quantity stepper, "Add to cart" and "Ask the assistant about this". The two buttons are wired
 * in DUK-11 (cart) and DUK-19 (assistant); until then they stay in place, focusable, and say why
 * they do nothing.
 */
export function ProductActions({ stockState, stockLeft }: Readonly<ProductActionsProps>) {
  const t = useTranslations('catalog');
  const [quantity, setQuantity] = useState(1);
  const hintId = useId();
  const soldOut = stockState === 'out_of_stock';
  const max = stockState === 'low_stock' && stockLeft !== null ? stockLeft : MAX_QUANTITY;

  return (
    <div className="flex flex-col items-start gap-3.5">
      <div className="mt-1.5 flex w-full flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label={t('product.quantity')}
          className="flex items-center rounded-[14px] border-2 border-[#e4def5] bg-white"
        >
          <button
            type="button"
            aria-label={t('product.decrease')}
            disabled={soldOut || quantity <= 1}
            onClick={() => {
              setQuantity((current) => Math.max(1, current - 1));
            }}
            className="flex h-[50px] w-[46px] items-center justify-center text-[#1a1033] disabled:opacity-40"
          >
            <Minus className="size-5" aria-hidden="true" />
          </button>
          <output aria-live="polite" className="min-w-8 text-center font-extrabold">
            {formatNumber(soldOut ? 0 : quantity)}
          </output>
          <button
            type="button"
            aria-label={t('product.increase')}
            disabled={soldOut || quantity >= max}
            onClick={() => {
              setQuantity((current) => Math.min(max, current + 1));
            }}
            className="flex h-[50px] w-[46px] items-center justify-center text-[#1a1033] disabled:opacity-40"
          >
            <Plus className="size-5" aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          aria-disabled="true"
          aria-describedby={`${hintId}-cart`}
          title={t('addToCartSoon')}
          className="bg-primary min-h-[54px] flex-[1_1_220px] cursor-not-allowed rounded-[14px] px-[22px] py-3.5 text-[17px] font-extrabold text-white"
        >
          {t('addToCart')}
        </button>
        <span id={`${hintId}-cart`} hidden>
          {t('addToCartSoon')}
        </span>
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
