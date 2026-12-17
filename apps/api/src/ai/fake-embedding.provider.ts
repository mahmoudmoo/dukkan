import { normalizeText } from '../common/text/normalize';
import { EMBEDDING_DIMENSIONS, EmbeddingProvider, l2Normalize } from './embedding-provider';

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** 32-bit FNV-1a of a word: stable across runs and machines, unlike any random seed. */
function bucketOf(word: string): number {
  let hash = FNV_OFFSET;
  for (let index = 0; index < word.length; index += 1) {
    hash ^= word.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash % EMBEDDING_DIMENSIONS;
}

/**
 * Deterministic stand-in for Gemini in local development and every test (Standards §7): a hashed
 * bag of words. Each word (after the Arabic folding keyword search uses) adds 1 to one of 768
 * buckets, then the vector is normalised, so texts that share words land close and unrelated
 * texts land far apart. Documents and queries are embedded the same way.
 */
export class FakeEmbeddingProvider extends EmbeddingProvider {
  readonly model = 'fake-bag-of-words-768';
  /** Sharing one word out of a dozen already scores about 0.1; unrelated texts score 0. */
  readonly minRelevantSimilarity = 0.1;

  /** Documents and queries are embedded alike, so the kind is not used. */
  embed(texts: readonly string[]): Promise<number[][]> {
    return Promise.resolve(texts.map((text) => this.vectorOf(text)));
  }

  private vectorOf(text: string): number[] {
    const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
    for (const word of normalizeText(text).split(' ')) {
      if (word !== '') {
        const bucket = bucketOf(word);
        // eslint-disable-next-line security/detect-object-injection -- bucket is an integer in [0, 768)
        vector[bucket] = (vector[bucket] ?? 0) + 1;
      }
    }
    return l2Normalize(vector);
  }
}
