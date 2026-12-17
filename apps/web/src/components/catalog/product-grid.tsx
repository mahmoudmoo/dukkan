import { Skeleton } from '@/components/ui/skeleton';
import type { ProductSummary } from '@dukkan/shared';

import { ProductCard } from './product-card';

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-[18px]';

export interface ProductGridProps {
  products: readonly ProductSummary[];
  /** Category key → its name in the page language. */
  categoryNames: Readonly<Record<string, string>>;
  /** How many leading cards load their photo eagerly. */
  eagerCount?: number;
  /** Search results only: product id → match percent (`null` for a words-only match). */
  matchPercents?: Readonly<Record<string, number | null>>;
}

export function ProductGrid({
  products,
  categoryNames,
  eagerCount = 0,
  matchPercents = {},
}: Readonly<ProductGridProps>) {
  return (
    <ul className={GRID}>
      {products.map((product, index) => (
        <li key={product.id}>
          <ProductCard
            product={product}
            categoryName={categoryNames[product.categoryKey] ?? product.categoryKey}
            eager={index < eagerCount}
            matchPercent={matchPercents[product.id] ?? null}
          />
        </li>
      ))}
    </ul>
  );
}

/** Loading placeholder shaped like the grid. */
export function ProductGridSkeleton({ count = 8 }: Readonly<{ count?: number }>) {
  return (
    <div className={GRID} data-testid="product-grid-skeleton">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex flex-col overflow-hidden rounded-[22px] bg-white">
          <Skeleton className="aspect-square rounded-none" />
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-4 w-20 rounded-full" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-6 w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}
