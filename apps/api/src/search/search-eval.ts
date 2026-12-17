import { z } from 'zod';

/** Results looked at for recall: the first row of the storefront grid on a phone and up. */
export const EVAL_TOP_K = 5;

/** One eval query: what a shopper types and the products that must come back in the top 5. */
export const EvalCaseSchema = z.object({
  lang: z.enum(['ar', 'en']),
  query: z.string().trim().min(1),
  /** Product slugs from the demo catalog. */
  expected: z.array(z.string().min(1)).min(1).max(EVAL_TOP_K),
});
export type EvalCase = z.infer<typeof EvalCaseSchema>;

export const EvalCasesSchema = z.array(EvalCaseSchema).min(20);

export interface CaseScore {
  /** Share of the expected products found in the top 5 (0–1). */
  recall: number;
  /** 1 / rank of the first expected product in the results, 0 when none came back. */
  reciprocalRank: number;
}

export interface LanguageSummary {
  lang: EvalCase['lang'] | 'all';
  cases: number;
  recallAt5: number;
  mrr: number;
}

/** Recall@5 and reciprocal rank of one query, from the result slugs in order. */
export function scoreCase(expected: readonly string[], resultSlugs: readonly string[]): CaseScore {
  const top = new Set(resultSlugs.slice(0, EVAL_TOP_K));
  const found = expected.filter((slug) => top.has(slug)).length;
  const wanted = new Set(expected);
  const firstHit = resultSlugs.findIndex((slug) => wanted.has(slug));
  return {
    recall: found / expected.length,
    reciprocalRank: firstHit === -1 ? 0 : 1 / (firstHit + 1),
  };
}

const mean = (values: readonly number[]) =>
  values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;

/** Mean recall@5 and MRR for Arabic, English, and all queries together. */
export function summarize(
  scored: readonly { lang: EvalCase['lang']; score: CaseScore }[],
): LanguageSummary[] {
  const groups: { lang: LanguageSummary['lang']; items: typeof scored }[] = [
    { lang: 'ar', items: scored.filter((item) => item.lang === 'ar') },
    { lang: 'en', items: scored.filter((item) => item.lang === 'en') },
    { lang: 'all', items: scored },
  ];
  return groups.map(({ lang, items }) => ({
    lang,
    cases: items.length,
    recallAt5: mean(items.map((item) => item.score.recall)),
    mrr: mean(items.map((item) => item.score.reciprocalRank)),
  }));
}

/** The p-th percentile (nearest rank) of some timings, 0 for none. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted.at(index) ?? 0;
}

/** A Markdown table, ready to paste in a pull request. */
export function formatSummary(summaries: readonly LanguageSummary[]): string {
  const rows = summaries.map(
    ({ lang, cases, recallAt5, mrr }) =>
      `| ${lang} | ${String(cases)} | ${recallAt5.toFixed(2)} | ${mrr.toFixed(2)} |`,
  );
  return ['| Language | Queries | Recall@5 | MRR |', '| --- | ---: | ---: | ---: |', ...rows].join(
    '\n',
  );
}
