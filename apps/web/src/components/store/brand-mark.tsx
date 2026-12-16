import { cn } from '@/lib/utils';

/** The logo's letter (the first of دكان). A brand mark in both languages, so it is not translated. */
const LOGO_LETTER = 'د';

interface BrandMarkProps {
  /** `lg` for the store header (42 px tile), `md` for the admin sidebar (38 px). */
  size?: 'lg' | 'md';
}

/**
 * The tilted yellow "د" tile of the prototype's logo. Decorative: the brand name is the text.
 * The letter is drawn by a ::before pseudo-element, not a text node, so it is not part of the
 * visible label of the home link it sits in (WCAG 2.5.3 Label in Name: the link's name is the
 * brand name the user can read and say).
 */
export function BrandMark({ size = 'lg' }: BrandMarkProps) {
  return (
    <span
      aria-hidden="true"
      data-letter={LOGO_LETTER}
      className={cn(
        'bg-accent-yellow before:content-[attr(data-letter)] text-indigo font-display flex shrink-0 -rotate-6 items-center justify-center font-black',
        size === 'lg'
          ? 'size-[42px] rounded-[14px] text-2xl'
          : 'size-[38px] rounded-xl text-[21px]',
      )}
    />
  );
}
