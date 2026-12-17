'use client';

import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense } from 'react';

import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { signInHref } from '@/lib/auth/next-path';
import { useMe } from '@/lib/auth/session';
import { useCart } from '@/lib/cart/use-cart';
import { formatPrice } from '@/lib/format';
import { shippingFor, type Cart } from '@dukkan/shared';

import { CartLineRow } from './cart-line-row';

const CHECKOUT_PATH = '/checkout';

function CartSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-wrap items-start gap-6">
      <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-3">
        <Skeleton className="h-[120px] rounded-[20px]" />
        <Skeleton className="h-[120px] rounded-[20px]" />
      </div>
      <Skeleton className="h-[260px] flex-[1_1_300px] rounded-[22px]" />
    </div>
  );
}

/** Product ids that checkout sent back to look at (`/cart?review=id1,id2`). */
function useReviewIds(): ReadonlySet<string> {
  const review = useSearchParams().get('review');
  return new Set(review ? review.split(',').filter(Boolean) : []);
}

/** Subtotal, shipping (free from EGP 1,500), total and "Checkout" (signed-out shoppers sign in first). */
function CartSummary({ cart }: { cart: Cart }) {
  const t = useTranslations('cart');
  const locale = useLocale() as Locale;
  const signedIn = useMe().data != null;
  const shipping = shippingFor(cart.subtotalEgp);

  return (
    <aside
      aria-labelledby="cart-summary"
      className="bg-indigo flex flex-[1_1_300px] flex-col gap-2.5 rounded-[22px] p-[22px] text-white"
    >
      <h2 id="cart-summary" className="sr-only">
        {t('summary')}
      </h2>
      <dl className="flex flex-col gap-2.5">
        <div className="flex justify-between gap-4">
          <dt>{t('subtotal')}</dt>
          <dd className="font-bold">{formatPrice(cart.subtotalEgp, locale)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>{t('shipping')}</dt>
          <dd className="font-bold">
            {shipping === 0 ? t('free') : formatPrice(shipping, locale)}
          </dd>
        </div>
        <div aria-hidden="true" className="my-1 h-px bg-[#45337f]" />
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-[17px] font-bold">{t('total')}</dt>
          <dd className="font-display text-accent-yellow text-[26px] font-black">
            {formatPrice(cart.subtotalEgp + shipping, locale)}
          </dd>
        </div>
      </dl>
      <Link
        href={signedIn ? CHECKOUT_PATH : signInHref(CHECKOUT_PATH)}
        className="bg-primary focus-visible:ring-accent-yellow mt-1.5 flex min-h-[52px] items-center justify-center rounded-[14px] p-3.5 text-base font-extrabold text-white focus-visible:ring-2 focus-visible:outline-none"
      >
        {t('checkout')}
      </Link>
      {signedIn ? null : <p className="text-center text-xs text-[#cfc6f2]">{t('loginNote')}</p>}
    </aside>
  );
}

function CartBody() {
  const t = useTranslations('cart');
  const common = useTranslations('common');
  const cart = useCart();
  const reviewIds = useReviewIds();

  if (cart.isPending) return <CartSkeleton label={t('loading')} />;
  if (cart.isError) {
    return (
      <ErrorState
        title={t('loadError')}
        retryLabel={common('retry')}
        onRetry={() => {
          void cart.refetch();
        }}
      />
    );
  }
  if (cart.data.items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-[22px] bg-[#eee8ff] p-11 text-center">
        <p className="font-semibold">{t('empty')}</p>
        <Link
          href="/search"
          className="bg-primary focus-visible:ring-ring inline-flex min-h-[46px] items-center rounded-xl px-5 py-2.5 font-extrabold text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          {t('startShopping')}
        </Link>
      </div>
    );
  }

  const flagged = cart.data.items.some((line) => reviewIds.has(line.productId));
  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-3">
        {flagged ? (
          <p
            role="alert"
            className="rounded-2xl border-2 border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-[#6b4a00]"
          >
            {t('reviewTitle')}
          </p>
        ) : null}
        <ul aria-label={t('lines')} className="flex flex-col gap-3">
          {cart.data.items.map((line) => (
            <CartLineRow key={line.productId} line={line} flagged={reviewIds.has(line.productId)} />
          ))}
        </ul>
      </div>
      <CartSummary cart={cart.data} />
    </div>
  );
}

/**
 * The cart page body (prototype `s-cart-*`): lines and summary, or the empty state. It reads
 * `?review=`, so it sits in a Suspense boundary to keep the page itself static.
 */
export function CartView() {
  const t = useTranslations('cart');
  return (
    <Suspense fallback={<CartSkeleton label={t('loading')} />}>
      <CartBody />
    </Suspense>
  );
}
