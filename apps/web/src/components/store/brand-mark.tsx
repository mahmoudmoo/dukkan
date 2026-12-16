import { cn } from '@/lib/utils';

/** The logo's letter (the first of دكان). A brand mark in both languages, so it is not translated. */
const LOGO_LETTER = 'د';

interface BrandMarkProps {
  /** `lg` for the store header (42 px tile), `md` for the admin sidebar (38 px). */
  size?: 'lg' | 'md';
}

/** The tilted yellow "د" tile of the prototype's logo. Decorative: the brand name is the text. */
export function BrandMark({ size = 'lg' }: BrandMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'bg-accent-yellow text-indigo font-display flex shrink-0 -rotate-6 items-center justify-center font-black',
        size === 'lg'
          ? 'size-[42px] rounded-[14px] text-2xl'
          : 'size-[38px] rounded-xl text-[21px]',
      )}
    >
      {LOGO_LETTER}
    </span>
  );
}
