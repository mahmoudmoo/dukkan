import { Skeleton } from '@/components/ui/skeleton';

export default function ProductLoading() {
  return (
    <section className="flex flex-wrap gap-9" aria-busy="true">
      <Skeleton className="aspect-square max-h-[560px] flex-[1_1_440px] rounded-[28px]" />
      <div className="flex flex-[1_1_380px] flex-col gap-3.5">
        <Skeleton className="h-6 w-24 rounded-full" />
        <Skeleton className="h-12 w-3/4" />
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-[54px] w-full rounded-[14px]" />
      </div>
    </section>
  );
}
