'use client';

import { ChevronDown, RotateCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { signInHref } from '@/lib/auth/next-path';
import { useMe, useSignOut } from '@/lib/auth/session';
import { cn } from '@/lib/utils';

/** Outlined header control of the prototype (`#5A4A9A` border on indigo). */
export const headerOutlineClasses =
  'inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#5A4A9A] px-3.5 py-2 font-semibold text-white hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-accent-yellow focus-visible:outline-none';

/**
 * "Sign in" for visitors (back to the current page afterwards), the user's name with a small menu
 * (admin dashboard for admins, sign out) once signed in. While the session is being checked a
 * placeholder of the same size keeps the header from jumping; a failed check offers a retry
 * instead of pretending the visitor is signed out.
 */
export function AccountMenu() {
  const t = useTranslations('store');
  const me = useMe();
  const pathname = usePathname();

  if (me.isPending) {
    return (
      <span role="status" className={cn(headerOutlineClasses, 'w-24 justify-center')}>
        <span className="bg-white/20 h-3 w-12 animate-pulse rounded" aria-hidden="true" />
        <span className="sr-only">{t('account.loading')}</span>
      </span>
    );
  }
  if (me.isError) {
    return (
      <button
        type="button"
        className={headerOutlineClasses}
        onClick={() => {
          void me.refetch();
        }}
      >
        <RotateCw className="size-4" aria-hidden="true" />
        <span className="sr-only">{t('account.retry')}</span>
      </button>
    );
  }
  if (me.data === null) {
    return (
      <Link href={signInHref(pathname)} className={headerOutlineClasses}>
        {t('nav.signIn')}
      </Link>
    );
  }
  return <SignedInMenu name={me.data.name} isAdmin={me.data.role === 'ADMIN'} />;
}

function SignedInMenu({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  const t = useTranslations('store.account');
  const router = useRouter();
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  // A disclosure, not an ARIA menu: Escape and a click outside close it, Tab moves through it.
  useEffect(() => {
    if (!open) return undefined;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    function onPointer(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t('menu', { name })}
        className={headerOutlineClasses}
        onClick={() => {
          setOpen((value) => !value);
        }}
      >
        <span className="max-w-[12ch] truncate">{name}</span>
        <ChevronDown className="size-4" aria-hidden="true" />
      </button>
      {open ? (
        <div
          id={panelId}
          className="text-foreground border-border absolute end-0 top-full z-30 mt-2 flex min-w-48 flex-col rounded-[14px] border bg-white p-1.5 shadow-lg"
        >
          {isAdmin ? (
            <Link
              href="/admin"
              className="hover:bg-muted rounded-[10px] px-3 py-2.5 font-semibold"
              onClick={() => {
                setOpen(false);
              }}
            >
              {t('admin')}
            </Link>
          ) : null}
          <button
            type="button"
            disabled={signOut.isPending}
            className="hover:bg-muted rounded-[10px] px-3 py-2.5 text-start font-semibold disabled:opacity-60"
            onClick={() => {
              signOut.mutate(undefined, {
                onSettled: () => {
                  setOpen(false);
                  router.refresh();
                },
              });
            }}
          >
            {signOut.isPending ? t('signingOut') : t('signOut')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
