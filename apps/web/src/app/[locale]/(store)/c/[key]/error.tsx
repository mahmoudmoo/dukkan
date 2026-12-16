'use client';

import { CatalogSegmentError } from '@/components/catalog/catalog-error';

/** The catalog API failed: say so and retry the segment. */
export default function CategoryError({ reset }: Readonly<{ reset: () => void }>) {
  return <CatalogSegmentError reset={reset} />;
}
