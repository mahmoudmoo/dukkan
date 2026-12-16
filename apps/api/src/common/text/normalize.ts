/**
 * Text normalisation shared by the seed, the catalog (when a product is saved) and keyword
 * search, so stored text and queries are folded the same way.
 *
 * Arabic is written inconsistently: hamza forms of alef (أ إ آ ٱ), alef maqsura vs yaa (ى/ي),
 * taa marbuta vs haa (ة/ه), optional diacritics and tatweel. "مطحنة قهوة" and "مطحنه قهوه" must
 * match, so both sides are folded to one spelling before comparing.
 */

/** Harakat, tanween, shadda, sukun, superscript alef and Quranic marks (U+0610–U+061A, U+064B–U+065F, U+0670, U+06D6–U+06ED). */
const ARABIC_DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;
const TATWEEL = /ـ/g;
const ALEF_FORMS = /[آأإٱ]/g; // آ أ إ ٱ → ا
const ALEF_MAQSURA = /ى/g; // ى → ي
const TAA_MARBUTA = /ة/g; // ة → ه
const ARABIC_INDIC_DIGITS = /[٠-٩]/g; // ٠–٩ → 0–9
const EASTERN_ARABIC_INDIC_DIGITS = /[۰-۹]/g; // ۰–۹ → 0–9
// Anything that is not a letter or a digit (in any script) becomes a word break.
const NON_WORD = /[^\p{L}\p{N}]+/gu;

/** Folds Arabic spelling variants, lower-cases Latin, and collapses punctuation and spaces. */
export function normalizeText(input: string): string {
  return input
    .normalize('NFKC')
    .replace(ARABIC_DIACRITICS, '')
    .replace(TATWEEL, '')
    .replace(ALEF_FORMS, 'ا')
    .replace(ALEF_MAQSURA, 'ي')
    .replace(TAA_MARBUTA, 'ه')
    .replace(ARABIC_INDIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(EASTERN_ARABIC_INDIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .replace(NON_WORD, ' ')
    .trim();
}

/** The text a product is keyword-searched by: both names, both descriptions and its tags. */
export function buildSearchText(parts: {
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  tags?: string;
}): string {
  return normalizeText(
    [parts.nameAr, parts.nameEn, parts.descriptionAr, parts.descriptionEn, parts.tags ?? ''].join(
      ' ',
    ),
  );
}

const HYPHEN = 0x2d;

/**
 * URL slug from an English name: "Power Bank 20,000mAh" → "power-bank-20-000mah". Only ASCII
 * letters and digits survive, so a slug is always safe in a URL path.
 */
export function slugify(input: string): string {
  return trimHyphens(
    input
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-'),
  );
}

/**
 * Drops leading and trailing hyphens. A loop rather than `/-+$/`, whose backtracking is
 * quadratic on long runs of hyphens (ReDoS on user-provided names and search queries).
 */
export function trimHyphens(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value.charCodeAt(start) === HYPHEN) {
    start += 1;
  }
  while (end > start && value.charCodeAt(end - 1) === HYPHEN) {
    end -= 1;
  }
  return value.slice(start, end);
}
