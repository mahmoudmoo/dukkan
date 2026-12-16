import { slugify, trimHyphens } from '../common/text/normalize';

/** Used when a name has no ASCII letters or digits at all (e.g. an emoji-only English name). */
const FALLBACK_SLUG = 'product';
/** Keeps URLs short; the numeric suffix is added after this. */
const MAX_BASE_LENGTH = 80;

/** The slug a product named `nameEn` starts from: `"Power Bank 20,000mAh"` → `power-bank-20-000mah`. */
export function baseSlug(nameEn: string): string {
  const slug = trimHyphens(slugify(nameEn).slice(0, MAX_BASE_LENGTH));
  return slug === '' ? FALLBACK_SLUG : slug;
}

/**
 * The first free slug for `base`: `base` itself, then `base-2`, `base-3`, … `taken` holds the
 * existing slugs that start with `base`.
 */
export function firstFreeSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) {
    return base;
  }
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}
