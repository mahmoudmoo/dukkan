import { cn } from '@/lib/utils';

import type { ButtonHTMLAttributes } from 'react';

/** One rounded filter pill (prototype): indigo when chosen, white with an indigo label when not. */
export function FilterPill({
  active,
  className,
  ...props
}: Readonly<{ active: boolean } & ButtonHTMLAttributes<HTMLButtonElement>>) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        'focus-visible:ring-ring min-h-[42px] rounded-full border-2 px-[18px] py-2 font-bold transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none',
        active
          ? 'border-indigo bg-indigo text-white'
          : 'text-indigo hover:bg-lilac border-[#e4def5] bg-white',
        className,
      )}
      {...props}
    />
  );
}

/** Where a pill sends the page: the bare path when no parameter is left, so URLs stay short. */
export function filterHref(pathname: string, query: Readonly<Record<string, string>>) {
  return Object.keys(query).length === 0 ? pathname : { pathname, query: { ...query } };
}
