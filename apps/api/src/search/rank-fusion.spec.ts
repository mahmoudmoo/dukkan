import { fuseRanks, matchPercentOf, RRF_K } from './rank-fusion';

const rrf = (...ranks: number[]) => ranks.reduce((sum, rank) => sum + 1 / (RRF_K + rank), 0);

describe('fuseRanks', () => {
  it('sums 1 / (60 + rank) over the legs that found a product', () => {
    const fused = fuseRanks(
      [
        { id: 'a', similarity: 0.9 },
        { id: 'b', similarity: 0.8 },
      ],
      ['b', 'c'],
    );

    expect(fused).toEqual([
      { id: 'b', score: rrf(2, 1), similarity: 0.8, matchedBy: 'both' },
      { id: 'a', score: rrf(1), similarity: 0.9, matchedBy: 'meaning' },
      { id: 'c', score: rrf(2), similarity: null, matchedBy: 'words' },
    ]);
  });

  it('puts a product both legs agree on above each leg alone', () => {
    const fused = fuseRanks(
      [
        { id: 'x', similarity: 0.9 },
        { id: 'y', similarity: 0.7 },
        { id: 'z', similarity: 0.6 },
      ],
      ['w', 'v', 'z'],
    );

    expect(fused[0]?.id).toBe('z');
  });

  it('breaks score ties by id, so the order is stable', () => {
    const fused = fuseRanks([{ id: 'm', similarity: 0.5 }], ['b']);

    expect(fused.map((hit) => hit.id)).toEqual(['b', 'm']);
    expect(fuseRanks([{ id: 'b', similarity: 0.5 }], ['m']).map((hit) => hit.id)).toEqual([
      'b',
      'm',
    ]);
  });

  it('works with one leg empty, or both', () => {
    expect(fuseRanks([], ['a']).map((hit) => hit.matchedBy)).toEqual(['words']);
    expect(fuseRanks([{ id: 'a', similarity: 1 }], [])[0]?.matchedBy).toBe('meaning');
    expect(fuseRanks([], [])).toEqual([]);
  });

  it('takes another k', () => {
    expect(fuseRanks([], ['a'], 0)[0]?.score).toBe(1);
  });
});

describe('matchPercentOf', () => {
  it.each([
    [0.923, 92],
    [0.925, 93],
    [1, 100],
    [1.0000001, 100],
    [0, 0],
    [-0.2, 0],
  ])('maps %s to %s', (similarity, percent) => {
    expect(matchPercentOf(similarity)).toBe(percent);
  });

  it('shows no percent for a keyword-only hit', () => {
    expect(matchPercentOf(null)).toBeNull();
  });
});
