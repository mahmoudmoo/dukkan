import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { EvalCasesSchema, formatSummary, percentile, scoreCase, summarize } from './search-eval';

describe('scoreCase', () => {
  it('counts the expected products found in the top 5', () => {
    expect(scoreCase(['a', 'b'], ['x', 'a', 'y', 'z', 'w', 'b'])).toEqual({
      recall: 0.5,
      reciprocalRank: 0.5,
    });
  });

  it('scores a perfect answer 1 and a miss 0', () => {
    expect(scoreCase(['a'], ['a'])).toEqual({ recall: 1, reciprocalRank: 1 });
    expect(scoreCase(['a'], ['x', 'y'])).toEqual({ recall: 0, reciprocalRank: 0 });
  });
});

describe('summarize', () => {
  it('averages per language and overall', () => {
    const summary = summarize([
      { lang: 'ar', score: { recall: 1, reciprocalRank: 1 } },
      { lang: 'ar', score: { recall: 0, reciprocalRank: 0.5 } },
      { lang: 'en', score: { recall: 0.5, reciprocalRank: 0.25 } },
    ]);

    expect(summary).toEqual([
      { lang: 'ar', cases: 2, recallAt5: 0.5, mrr: 0.75 },
      { lang: 'en', cases: 1, recallAt5: 0.5, mrr: 0.25 },
      { lang: 'all', cases: 3, recallAt5: 0.5, mrr: 1.75 / 3 },
    ]);
  });

  it('reports 0 for a language without queries', () => {
    expect(summarize([])[0]).toEqual({ lang: 'ar', cases: 0, recallAt5: 0, mrr: 0 });
  });
});

describe('percentile', () => {
  it('takes the nearest rank', () => {
    const timings = Array.from({ length: 20 }, (_, index) => index + 1);

    expect(percentile(timings, 95)).toBe(19);
    expect(percentile(timings, 50)).toBe(10);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 95)).toBe(0);
  });
});

describe('formatSummary', () => {
  it('prints a Markdown table with two decimals', () => {
    expect(formatSummary([{ lang: 'ar', cases: 12, recallAt5: 0.875, mrr: 0.8 }])).toBe(
      [
        '| Language | Queries | Recall@5 | MRR |',
        '| --- | ---: | ---: | ---: |',
        '| ar | 12 | 0.88 | 0.80 |',
      ].join('\n'),
    );
  });
});

describe('the eval set', () => {
  const cases = EvalCasesSchema.parse(
    JSON.parse(readFileSync(join(__dirname, '../../test/search-eval/cases.json'), 'utf8')),
  );

  it('has at least 20 queries, half of them Arabic', () => {
    expect(cases.length).toBeGreaterThanOrEqual(20);
    const arabic = cases.filter((item) => item.lang === 'ar').length;
    expect(arabic).toBe(cases.length - arabic);
  });

  it('writes Arabic queries in Arabic script', () => {
    for (const item of cases.filter((entry) => entry.lang === 'ar')) {
      expect(item.query).toMatch(/[\u0600-\u06FF]/);
    }
  });
});
