'use client';

import { ShoppingCart } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Suspense } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { Link } from '@/i18n/navigation';
import { useCart } from '@/lib/cart/use-cart';

import { AccountMenu } from './account-menu';
import { BrandMark } from './brand-mark';
import { SearchBox } from './search-box';

/**
 * Category keys of the demo catalog. The bar reads them from `GET /categories` once the catalog
 * API exists (DUK-8); until then these four keys and their translated names.
 */
export const CATEGORY_KEYS = ['electronics', 'sports', 'fashion', 'home'] as const;

const focusOnIndigo =
  'focus-visible:ring-2 focus-visible:ring-accent-yellow focus-visible:outline-none';

/**
 * The storefront frame's top (prototype `s-home-*`): yellow promo strip, then the sticky indigo
 * header (logo, search, my orders, account, language, cart) and the category bar. Everything
 * wraps with flexbox, so at 375 px the logo, the search box and the actions each take a row.
 * The cart badge shows the live item count (0 while the cart loads).
 */
export function StoreHeader() {
  const t = useTranslations('store');
  const common = useTranslations('common');
  const cartCount = useCart().data?.itemCount ?? 0;

  return (
    <>
      <p className="bg-accent-yellow px-4 py-[7px] text-center text-[13px] font-bold text-[#1A1033]">
        {t('promo')}
      </p>
      <header className="bg-indigo sticky top-0 z-20 text-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-4 px-6 py-3.5">
          <Link
            href="/"
            aria-label={t('homeLink')}
            className={`flex min-h-11 items-center gap-2.5 rounded-[10px] ${focusOnIndigo}`}
          >
            <BrandMark />
            <span className="font-display text-[26px] font-black tracking-tight">
              {common('appName')}
            </span>
          </Link>
          <SearchBox className="flex-[1_1_300px]" />
          <nav aria-label={t('nav.main')} className="flex flex-wrap items-center gap-1">
            <Link
              href="/orders"
              className={`inline-flex min-h-11 items-center rounded-[10px] px-3 py-2.5 font-semibold hover:bg-white/10 ${focusOnIndigo}`}
            >
              {t('nav.orders')}
            </Link>
            <AccountMenu />
            {/* The switcher reads the query string, which a static page only has in the browser. */}
            <Suspense fallback={<span className="min-h-11 w-16" aria-hidden="true" />}>
              <LanguageSwitcher appearance="header" />
            </Suspense>
            <Link
              href="/cart"
              className={`bg-accent-yellow inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 py-2.5 font-extrabold text-[#1A1033] ${focusOnIndigo} focus-visible:ring-offset-indigo focus-visible:ring-offset-2`}
            >
              <ShoppingCart className="size-5" aria-hidden="true" />
              <span>{t('nav.cart')}</span>
              <span
                aria-hidden="true"
                data-testid="cart-count"
                className="bg-indigo inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1 text-xs font-extrabold text-white"
              >
                {cartCount}
              </span>
              <span className="sr-only">({t('nav.cartCount', { count: cartCount })})</span>
            </Link>
          </nav>
        </div>
        <div className="bg-[#2E1A75]">
          <nav
            aria-label={t('nav.categories')}
            className="mx-auto flex max-w-[1240px] flex-wrap gap-1.5 px-6 py-2"
          >
            {CATEGORY_KEYS.map((key) => (
              <Link
                key={key}
                href={`/c/${key}`}
                className={`inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 font-semibold text-[#E6E0FF] hover:bg-white/10 ${focusOnIndigo}`}
              >
                {t(`categories.${key}`)}
              </Link>
            ))}
            <Link
              href="/search"
              className={`text-accent-yellow inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 font-bold hover:bg-white/10 ${focusOnIndigo}`}
            >
              {t('nav.allProducts')}
            </Link>
          </nav>
        </div>
      </header>
    </>
  );
}
