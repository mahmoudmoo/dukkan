'use client';

import { Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type SyntheticEvent } from 'react';

import { useRouter } from '@/i18n/navigation';
import { MAX_QUERY_LENGTH, readQuery } from '@/lib/search-query';
import { cn } from '@/lib/utils';

/**
 * The header's search box: white pill with a red "Search" button (prototype). Submits to
 * `/[locale]/search?q=`. It is a real GET form, so it also works before the page's JavaScript loads.
 */
export function SearchBox({ className }: { className?: string }) {
  const t = useTranslations('store.search');
  const locale = useLocale();
  const router = useRouter();
  const inputId = useId();
  const [query, setQuery] = useState('');

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = readQuery(query);
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  }

  return (
    <form
      role="search"
      action={`/${locale}/search`}
      method="get"
      onSubmit={submit}
      className={cn(
        'focus-within:ring-accent-yellow flex min-h-[50px] min-w-0 items-center gap-2 rounded-[14px] bg-white ps-3.5 pe-1.5 focus-within:ring-2',
        className,
      )}
    >
      <Search className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
      <label htmlFor={inputId} className="sr-only">
        {t('label')}
      </label>
      <input
        id={inputId}
        name="q"
        type="search"
        value={query}
        maxLength={MAX_QUERY_LENGTH}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
        placeholder={t('placeholder')}
        className="text-foreground placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent py-2 outline-none"
      />
      <button
        type="submit"
        className="bg-primary hover:bg-primary-hover focus-visible:ring-indigo min-h-10 rounded-[10px] px-4.5 py-2 font-bold text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        {t('submit')}
      </button>
    </form>
  );
}
