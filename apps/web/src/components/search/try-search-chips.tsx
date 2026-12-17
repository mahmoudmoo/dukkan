import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

/**
 * The "try searching by meaning" examples (home page, and the search page when nothing matched).
 * Each is a link to its results, so it works before any JavaScript loads.
 */
export function TrySearchChips({ label }: Readonly<{ label?: string }>) {
  const t = useTranslations('home.tryMeaning');
  const examples = [t('example1'), t('example2'), t('example3')];
  return (
    <ul className="flex flex-wrap gap-2" aria-label={label}>
      {examples.map((example) => (
        <li key={example}>
          <Link
            href={{ pathname: '/search', query: { q: example } }}
            className="border-indigo text-indigo hover:bg-indigo focus-visible:ring-ring flex min-h-11 items-center rounded-full border-2 bg-white px-4 py-2 font-bold hover:text-white focus-visible:ring-2 focus-visible:outline-none"
          >
            {example}
          </Link>
        </li>
      ))}
    </ul>
  );
}
