import { Cairo, IBM_Plex_Sans_Arabic } from 'next/font/google';

// Dukkan's type pairing (approved prototype): Cairo for headings (800–900) and IBM Plex Sans
// Arabic for body text. Both cover Arabic and Latin, so one stack serves both locales. Exposed as
// CSS variables and combined in the Tailwind `font-sans` / `font-display` stacks.
export const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['600', '700', '800', '900'],
  variable: '--font-cairo',
  display: 'swap',
});

export const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex-arabic',
  // `optional`, not `swap`: Arabic has no size-adjusted fallback metrics, so a late swap reflows
  // the whole page. The preloaded font is used whenever it arrives within ~100 ms (every cached
  // visit); otherwise the system font stays for that page view.
  display: 'optional',
});
