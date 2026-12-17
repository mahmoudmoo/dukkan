import type { MatchedBy } from '@dukkan/shared';

/**
 * The RRF constant: it damps the difference between rank 1 and rank 2 so one leg's top hit
 * cannot drown a product both legs agree on. 60 is the value from the original RRF paper.
 */
export const RRF_K = 60;

/** A product the meaning leg found, best first, with its cosine similarity to the query. */
export interface VectorHit {
  id: string;
  similarity: number;
}

export interface FusedHit {
  id: string;
  score: number;
  /** Cosine similarity when the meaning leg found the product, otherwise `null`. */
  similarity: number | null;
  matchedBy: MatchedBy;
}

/**
 * Reciprocal Rank Fusion of the two legs: each product scores Σ 1 / (k + rank) over the legs
 * that found it (rank counted from 1). Only ranks are used, never the raw scores, so a cosine
 * similarity and a keyword count never have to share a scale. Ties go to the smaller id, so the
 * order is the same on every request.
 */
export function fuseRanks(
  vectorHits: readonly VectorHit[],
  keywordIds: readonly string[],
  k = RRF_K,
): FusedHit[] {
  const fused = new Map<string, FusedHit>();
  vectorHits.forEach(({ id, similarity }, index) => {
    fused.set(id, { id, score: 1 / (k + index + 1), similarity, matchedBy: 'meaning' });
  });
  keywordIds.forEach((id, index) => {
    const score = 1 / (k + index + 1);
    const hit = fused.get(id);
    if (hit) {
      hit.score += score;
      hit.matchedBy = 'both';
    } else {
      fused.set(id, { id, score, similarity: null, matchedBy: 'words' });
    }
  });
  return [...fused.values()].sort((a, b) => b.score - a.score || compareIds(a.id, b.id));
}

/** Code-unit order of two ids, independent of the server's locale. */
function compareIds(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

/**
 * The "92% match" badge: cosine similarity as a whole percent, clamped to 0–100 (a cosine can
 * be slightly negative, or a hair above 1 from rounding). `null` stays `null`: a product found
 * only by its words shows no badge.
 */
export function matchPercentOf(similarity: number | null): number | null {
  if (similarity === null) {
    return null;
  }
  return Math.round(Math.min(1, Math.max(0, similarity)) * 100);
}
