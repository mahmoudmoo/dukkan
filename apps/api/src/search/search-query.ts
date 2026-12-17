import { normalizeText } from '../common/text/normalize';

/**
 * Words that say nothing about the product, in their folded form (see `normalizeText`): "عايز
 * حاجة للجيم" is about the gym, not about wanting or things. Kept small on purpose: a word that
 * could name a product (هدية, gift, coffee) never belongs here.
 */
export const STOPWORDS: ReadonlySet<string> = new Set([
  // Arabic, including Egyptian dialect.
  'عايز',
  'عاوز',
  'عايزه',
  'عاوزه',
  'محتاج',
  'محتاجه',
  'حاجه',
  'حاجات',
  'لحد',
  'حد',
  'اللي',
  'الي',
  'في',
  'فيه',
  'من',
  'علي',
  'عن',
  'او',
  'و',
  'مع',
  'انا',
  'عشان',
  'علشان',
  'ده',
  'دي',
  'دا',
  'ايه',
  'كده',
  'شويه',
  'اي',
  'ممكن',
  'لو',
  'ليا',
  'لي',
  'هات',
  'تحت',
  'اقل',
  // English.
  'a',
  'an',
  'the',
  'for',
  'and',
  'or',
  'of',
  'to',
  'in',
  'on',
  'with',
  'something',
  'some',
  'thing',
  'things',
  'i',
  'me',
  'my',
  'want',
  'need',
  'looking',
  'under',
  'about',
  'is',
  'it',
  'that',
  'this',
  'someone',
  'who',
]);

/**
 * Arabic prefixes glued to the next word: the article ال and the prepositions and conjunctions
 * in front of it. "للجيم" (for the gym) must find "جيم". Longest first, so "بال" wins over "ب".
 */
const ARTICLE_PREFIXES = ['وال', 'بال', 'فال', 'كال', 'لل', 'ال'];
const LETTER_PREFIXES = ['و', 'ب', 'ل', 'ف'];
/** A stripped word shorter than this is dropped as a variant: it would match too much. */
const MIN_STEM_LENGTH = 2;
const MIN_LETTER_STEM_LENGTH = 3;
const ARABIC_LETTER = /^[ء-ي]/;

/** One word of the query and the spellings it may have in a product's text. */
export interface QueryTerm {
  word: string;
  /** The word itself first, then the word without an Arabic prefix. */
  variants: string[];
}

export interface PreparedQuery {
  /** Folded query without stopwords: what is embedded and shown in logs. */
  text: string;
  /** Keyword-search terms, one per remaining word, without duplicates. */
  terms: QueryTerm[];
}

/** The spellings an Arabic word may have once its prefix is removed ("للجيم" → "جيم"). */
export function variantsOf(word: string): string[] {
  const variants = [word];
  if (!ARABIC_LETTER.test(word)) {
    return variants;
  }
  const article = ARTICLE_PREFIXES.find(
    (prefix) => word.startsWith(prefix) && word.length - prefix.length >= MIN_STEM_LENGTH,
  );
  if (article !== undefined) {
    variants.push(word.slice(article.length));
    return variants;
  }
  const letter = LETTER_PREFIXES.find(
    (prefix) => word.startsWith(prefix) && word.length - prefix.length >= MIN_LETTER_STEM_LENGTH,
  );
  if (letter !== undefined) {
    variants.push(word.slice(letter.length));
  }
  return variants;
}

/**
 * Folds a shopper's query like product text is folded (alef forms, ى/ي, ة/ه, diacritics,
 * tatweel, Latin case), drops stopwords and one-letter words, and lists the keyword terms.
 */
export function prepareQuery(query: string): PreparedQuery {
  const words = normalizeText(query)
    .split(' ')
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));
  const unique = [...new Set(words)];
  return {
    text: unique.join(' '),
    terms: unique.map((word) => ({ word, variants: variantsOf(word) })),
  };
}
