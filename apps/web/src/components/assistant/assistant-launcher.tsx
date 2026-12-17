'use client';

import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useAssistant } from './assistant-provider';

/**
 * The floating red "Ask the assistant" button on every store page. It stays mounted while the
 * drawer is open (behind it), so closing the drawer can give it focus back.
 */
export function AssistantLauncher() {
  const t = useTranslations('assistant');
  const { open } = useAssistant();
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => {
        open();
      }}
      className="bg-primary hover:bg-primary-hover focus-visible:ring-indigo fixed end-6 bottom-6 z-30 flex min-h-14 items-center gap-2.5 rounded-full px-6 py-[15px] text-base font-extrabold text-white shadow-[0_10px_30px_rgba(212,56,15,0.45)] focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
    >
      <Sparkles className="size-[22px]" aria-hidden="true" />
      {t('launcher')}
    </button>
  );
}
