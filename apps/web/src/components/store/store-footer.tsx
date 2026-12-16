import { useTranslations } from 'next-intl';

import { BrandMark } from './brand-mark';

/** Quiet lilac footer: brand, one line on what the store is, and that it is a demo. */
export function StoreFooter() {
  const t = useTranslations('store.footer');
  const common = useTranslations('common');

  return (
    <footer className="bg-lilac text-indigo">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-3 px-6 py-8">
        <span className="flex items-center gap-2.5">
          <BrandMark size="md" />
          <span className="font-display text-xl font-black">{common('appName')}</span>
        </span>
        <p className="text-muted-foreground max-w-xl flex-[1_1_260px] text-sm">{t('tagline')}</p>
        <p className="text-muted-foreground text-xs">
          {t('rights', { year: new Date().getFullYear() })}
        </p>
      </div>
    </footer>
  );
}
