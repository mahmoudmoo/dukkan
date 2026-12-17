'use client';

import { Minus, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface QuantityStepperProps {
  value: number;
  /** Highest value the "+" reaches (10, or fewer units in stock). */
  max: number;
  onChange: (next: number) => void;
  /** Accessible name of the group, e.g. "Quantity of Yoga mat". */
  label: string;
  disabled?: boolean;
  /** `lg` on the product page, `md` in cart rows. */
  size?: 'lg' | 'md';
}

/** "− n +" between 1 and `max`; the number is announced politely when it changes. */
export function QuantityStepper({
  value,
  max,
  onChange,
  label,
  disabled = false,
  size = 'md',
}: Readonly<QuantityStepperProps>) {
  const t = useTranslations('catalog.product');
  const buttonClass = cn(
    'flex items-center justify-center text-[#1a1033] disabled:opacity-40',
    'focus-visible:ring-ring rounded-[10px] focus-visible:ring-2 focus-visible:outline-none',
    size === 'lg' ? 'h-[50px] w-[46px]' : 'size-11',
  );

  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'flex items-center border-2 border-[#e4def5] bg-white',
        size === 'lg' ? 'rounded-[14px]' : 'rounded-xl',
      )}
    >
      <button
        type="button"
        aria-label={t('decrease')}
        disabled={disabled || value <= 1}
        onClick={() => {
          onChange(Math.max(1, value - 1));
        }}
        className={buttonClass}
      >
        <Minus className="size-5" aria-hidden="true" />
      </button>
      <output aria-live="polite" className="min-w-8 text-center font-extrabold">
        {formatNumber(value)}
      </output>
      <button
        type="button"
        aria-label={t('increase')}
        disabled={disabled || value >= max}
        onClick={() => {
          onChange(Math.min(max, value + 1));
        }}
        className={buttonClass}
      >
        <Plus className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
