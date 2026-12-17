import { EMBEDDING_DIMENSIONS, type EmbeddingProvider } from './embedding-provider';
import { FakeEmbeddingProvider } from './fake-embedding.provider';

const dot = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, value, index) => sum + value * (b.at(index) ?? 0), 0);

describe('FakeEmbeddingProvider', () => {
  const provider: EmbeddingProvider = new FakeEmbeddingProvider();

  async function embedOne(text: string, kind: 'document' | 'query' = 'document') {
    const [vector] = await provider.embed([text], kind);
    if (!vector) {
      throw new Error('no vector');
    }
    return vector;
  }

  it('returns one unit-length, 768-dimension vector per text', async () => {
    const vectors = await provider.embed(['coffee grinder', 'yoga mat'], 'document');

    expect(vectors).toHaveLength(2);
    for (const vector of vectors) {
      expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
      expect(Math.hypot(...vector)).toBeCloseTo(1);
    }
  });

  it('is deterministic, and embeds documents and queries alike', async () => {
    expect(await embedOne('Coffee grinder')).toEqual(await embedOne('Coffee grinder'));
    expect(await embedOne('coffee grinder', 'query')).toEqual(await embedOne('coffee grinder'));
  });

  it('puts texts that share words closer than unrelated ones', async () => {
    const product = await embedOne('Coffee grinder | مطحنة قهوة | burr grinder for espresso');

    const related = dot(product, await embedOne('coffee grinder', 'query'));
    const unrelated = dot(product, await embedOne('running shoes', 'query'));

    expect(related).toBeGreaterThan(0.4);
    expect(unrelated).toBeLessThan(related);
    expect(unrelated).toBeCloseTo(0);
  });

  it('folds Arabic spelling variants like keyword search does', async () => {
    expect(await embedOne('مطحنه قهوه')).toEqual(await embedOne('مطحنة قهوة'));
  });

  it('gives empty text the zero vector', async () => {
    expect(await embedOne('  ')).toEqual(new Array<number>(EMBEDDING_DIMENSIONS).fill(0));
  });
});
