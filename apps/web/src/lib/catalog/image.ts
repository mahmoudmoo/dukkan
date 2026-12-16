/** Vercel Blob public stores, where admin uploads live (`next.config.ts` allows the same host). */
export const BLOB_HOST_SUFFIX = '.public.blob.vercel-storage.com';

/**
 * Whether `next/image` may load this product photo: a path on this site (seed photos, local
 * uploads) or a Vercel Blob URL. The API accepts any https URL for a product, but the image
 * optimizer refuses hosts it was not told about (and the CSP blocks them), so anything else is
 * shown as an empty photo frame instead of breaking the page.
 */
export function isDisplayableImage(url: string): boolean {
  if (url.startsWith('/')) return !url.startsWith('//');
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname.endsWith(BLOB_HOST_SUFFIX);
  } catch {
    return false;
  }
}
