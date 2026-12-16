/** Longest query sent to the search page; longer input is cut, not rejected. */
export const MAX_QUERY_LENGTH = 200;

/** The query as typed (first `q` only, trimmed, capped), or '' for "all products". */
export function readQuery(q: string | string[] | undefined | null): string {
  const first = Array.isArray(q) ? q[0] : q;
  return (first ?? '').trim().slice(0, MAX_QUERY_LENGTH);
}
