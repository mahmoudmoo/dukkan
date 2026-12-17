import { prepareQuery, STOPWORDS, variantsOf } from './search-query';

describe('prepareQuery', () => {
  it.each([
    ['alef with hamza above, below and madda', 'أحمر إضاءة آلة', 'احمر اضاءه اله'],
    ['alef maqsura as yaa', 'مستشفى', 'مستشفي'],
    ['taa marbuta as haa', 'مطحنة قهوة', 'مطحنه قهوه'],
    ['tashkeel removed', 'قَهْوَةٌ', 'قهوه'],
    ['tatweel removed', 'قهـــوة', 'قهوه'],
    ['Latin lower-cased', 'Yoga MAT', 'yoga mat'],
    ['mixed Arabic and English', 'Hoodie هودي!', 'hoodie هودي'],
    ['Arabic-Indic digits', 'باور بانك ٢٠٠٠٠', 'باور بانك 20000'],
  ])('folds %s', (_case, input, expected) => {
    expect(prepareQuery(input).text).toBe(expected);
  });

  it('drops Arabic and English stopwords', () => {
    expect(prepareQuery('عايز حاجة للجيم').text).toBe('للجيم');
    expect(prepareQuery('هدية لحد بيحب القهوة').text).toBe('هديه بيحب القهوه');
    expect(prepareQuery('something for the gym').text).toBe('gym');
    expect(prepareQuery('a gift for a coffee lover').text).toBe('gift coffee lover');
  });

  it('keeps the stopword list in folded spelling, so folded queries can match it', () => {
    for (const word of STOPWORDS) {
      expect(prepareQuery(`${word} x`).text).not.toContain(word);
    }
  });

  it('drops one-letter words and repeated words', () => {
    expect(prepareQuery('mat x mat ب').terms.map((term) => term.word)).toEqual(['mat']);
  });

  it('is empty when every word is a stopword', () => {
    expect(prepareQuery('something for a').text).toBe('');
    expect(prepareQuery('؟؟؟').terms).toEqual([]);
  });

  it('lists each word with its spellings', () => {
    expect(prepareQuery('للجيم mat').terms).toEqual([
      { word: 'للجيم', variants: ['للجيم', 'جيم'] },
      { word: 'mat', variants: ['mat'] },
    ]);
  });
});

describe('variantsOf', () => {
  it.each([
    ['للجيم', ['للجيم', 'جيم']],
    ['القهوه', ['القهوه', 'قهوه']],
    ['بالقهوه', ['بالقهوه', 'قهوه']],
    ['والشاي', ['والشاي', 'شاي']],
    ['فالبيت', ['فالبيت', 'بيت']],
    ['كالجديد', ['كالجديد', 'جديد']],
    ['لجري', ['لجري', 'جري']],
    ['وشنطه', ['وشنطه', 'شنطه']],
  ])('strips the prefix of %s', (word, expected) => {
    expect(variantsOf(word)).toEqual(expected);
  });

  it.each([
    ['an English word', 'ball'],
    ['a digit run', '20000'],
    ['a word whose stem would be too short', 'ال'],
    ['a one-letter prefix leaving two letters', 'لبس'],
  ])('keeps %s as it is', (_case, word) => {
    expect(variantsOf(word)).toEqual([word]);
  });
});
