/**
 * Where the API lives: `NEXT_PUBLIC_API_URL` (set per environment on Vercel), without trailing
 * slashes. Read at build time by the `/api/*` rewrite in `next.config.ts`, and at request time by
 * server components that call the API directly.
 */
export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
}
