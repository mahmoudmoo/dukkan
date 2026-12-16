import { categoryLook } from '@/lib/catalog/categories';
import { cn } from '@/lib/utils';

/** The small tinted category label above a product's name. */
export function CategoryChip({
  categoryKey,
  name,
  size = 'card',
}: Readonly<{ categoryKey: string; name: string; size?: 'card' | 'page' }>) {
  return (
    <span
      className={cn(
        'self-start rounded-full font-bold text-[#1a1033]',
        size === 'page' ? 'px-3 py-0.5 text-[13px]' : 'px-2.5 py-px text-xs',
      )}
      style={{ backgroundColor: categoryLook(categoryKey).tint }}
    >
      {name}
    </span>
  );
}
