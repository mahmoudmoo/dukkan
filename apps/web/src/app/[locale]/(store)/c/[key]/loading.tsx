import { ProductGridSkeleton } from '@/components/catalog/product-grid';
import { Skeleton } from '@/components/ui/skeleton';

export default function CategoryLoading() {
  return (
    <section className="flex flex-col gap-3.5" aria-busy="true">
      <Skeleton className="h-10 w-48" />
      <div className="flex gap-2">
        <Skeleton className="h-[42px] w-24 rounded-full" />
        <Skeleton className="h-[42px] w-28 rounded-full" />
        <Skeleton className="h-[42px] w-28 rounded-full" />
      </div>
      <div className="mt-2">
        <ProductGridSkeleton />
      </div>
    </section>
  );
}
