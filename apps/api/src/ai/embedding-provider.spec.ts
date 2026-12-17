import {
  assertEmbeddings,
  EMBEDDING_DIMENSIONS,
  EmbeddingError,
  l2Normalize,
} from './embedding-provider';

const unit = (index = 0) =>
  Array.from({ length: EMBEDDING_DIMENSIONS }, (_, position) => (position === index ? 1 : 0));

/** The error `run` throws, for matching its fields. */
function thrownBy(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('l2Normalize', () => {
  it('scales a vector to length 1', () => {
    const [x, y] = l2Normalize([3, 4]);
    expect(x).toBeCloseTo(0.6);
    expect(y).toBeCloseTo(0.8);
  });

  it('leaves the zero vector as it is', () => {
    expect(l2Normalize([0, 0, 0])).toEqual([0, 0, 0]);
  });
});

describe('assertEmbeddings', () => {
  it('accepts one 768-dimension vector per text', () => {
    expect(
      thrownBy(() => {
        assertEmbeddings([unit(), unit(1)], 2);
      }),
    ).toBeUndefined();
  });

  it('refuses any other length (the column is vector(768))', () => {
    const short = unit().slice(1);
    expect(
      thrownBy(() => {
        assertEmbeddings([short], 1);
      }),
    ).toMatchObject({ code: 'EMBEDDING_DIMENSION_MISMATCH' });
    expect(
      thrownBy(() => {
        assertEmbeddings([[...unit(), 0]], 1);
      }),
    ).toBeInstanceOf(EmbeddingError);
  });

  it('refuses a missing vector or a non-finite value', () => {
    expect(
      thrownBy(() => {
        assertEmbeddings([unit()], 2);
      }),
    ).toMatchObject({ code: 'EMBEDDING_BAD_RESPONSE' });
    const broken = unit().map((value, index) => (index === 5 ? Number.NaN : value));
    expect(
      thrownBy(() => {
        assertEmbeddings([broken], 1);
      }),
    ).toMatchObject({ code: 'EMBEDDING_BAD_RESPONSE' });
  });
});

describe('EmbeddingError', () => {
  it('carries a loggable code and the HTTP status, nothing else', () => {
    const error = new EmbeddingError('EMBEDDING_RATE_LIMITED', 429);
    expect(error.message).toBe('EMBEDDING_RATE_LIMITED (HTTP 429)');
    expect(new EmbeddingError('EMBEDDING_DISABLED').message).toBe('EMBEDDING_DISABLED');
  });
});
