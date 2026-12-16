'use client';

import { LayoutDashboard, Package, ReceiptText, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Suspense, type ReactNode } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { BrandMark } from '@/components/store/brand-mark';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

const NAV: readonly { href: string; key: 'overview' | 'products' | 'orders'; icon: LucideIcon }[] =
  [
    { href: '/admin', key: 'overview', icon: LayoutDashboard },
    { href: '/admin/products', key: 'products', icon: Package },
    { href: '/admin/orders', key: 'orders', icon: ReceiptText },
  ];

const focusOnIndigo =
  'focus-visible:ring-2 focus-visible:ring-accent-yellow focus-visible:outline-none';

/** Whether a sidebar item is the current section (Overview only on its own page). */
export function isActive(pathname: string, href: string): boolean {
  return href === '/admin'
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The admin frame (prototype `a-overview-*`): indigo sidebar with the yellow active item,
 * Overview / Products / Orders, the language toggle and "View store"; the page beside it. The
 * two flex items wrap, so on a phone the sidebar stacks on top of the page.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const t = useTranslations('admin');
  const common = useTranslations('common');
  const pathname = usePathname();

  return (
    <div className="flex min-h-dvh flex-wrap bg-[#F6F3FD]">
      <nav
        aria-label={t('navLabel')}
        className="bg-indigo flex max-w-full flex-[1_1_230px] flex-col gap-1.5 px-4 py-[22px] text-white"
      >
        <div className="flex items-center gap-2.5 px-2 pb-[18px]">
          <BrandMark size="md" />
          <span className="flex flex-col">
            <span className="font-display text-lg font-bold">{common('appName')}</span>
            <span className="text-xs text-[#CFC6F2]">{t('label')}</span>
          </span>
        </div>
        <ul className="flex flex-col gap-1.5">
          {NAV.map(({ href, key, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={key}>
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-11 items-center gap-2.5 rounded-[10px] px-3.5 py-[11px] font-semibold',
                    focusOnIndigo,
                    active
                      ? 'bg-accent-yellow text-indigo focus-visible:ring-white'
                      : 'text-white hover:bg-white/10',
                  )}
                >
                  <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
                  {t(`nav.${key}`)}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="min-h-4 flex-1" />
        {/* The switcher reads the query string, which a server render does not hand to the client. */}
        <Suspense fallback={<span className="min-h-11" aria-hidden="true" />}>
          <LanguageSwitcher appearance="sidebar" />
        </Suspense>
        <Link
          href="/"
          className={`text-accent-yellow rounded-[10px] px-3.5 py-2.5 font-semibold ${focusOnIndigo}`}
        >
          {t('viewStore')}
        </Link>
      </nav>
      <main
        id="main"
        className="flex min-w-0 flex-[999_1_640px] flex-col gap-[22px] px-5 pt-7 pb-15 sm:px-8"
      >
        {children}
      </main>
    </div>
  );
}
