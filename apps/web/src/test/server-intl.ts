import { createTranslator } from 'next-intl';
import { vi } from 'vitest';

import ar from '../../messages/ar.json';
import en from '../../messages/en.json';

export type TestLocale = 'en' | 'ar';
export const messagesFor = (locale: TestLocale) => (locale === 'ar' ? ar : en);

/**
 * A stand-in for `next-intl/server` whose `getTranslations` formats the real message files
 * (ICU plurals and arguments included), so server components render the copy users see. Use as
 * `vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl())`.
 */
export function serverIntl() {
  return {
    setRequestLocale: vi.fn(),
    getTranslations: (arg: { locale: TestLocale; namespace?: string }) =>
      Promise.resolve(
        createTranslator({
          locale: arg.locale,
          messages: messagesFor(arg.locale),
          // Namespaces are typed from the message tree; the pages under test pass real ones.
          ...(arg.namespace === undefined ? {} : { namespace: arg.namespace as never }),
        }),
      ),
  };
}
