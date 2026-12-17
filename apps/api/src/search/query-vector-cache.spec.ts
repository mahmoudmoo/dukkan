import { Clock } from '../common/time/clock';
import {
  QUERY_CACHE_MAX_ENTRIES,
  QUERY_CACHE_TTL_MS,
  QueryVectorCache,
} from './query-vector-cache';

class FixedClock extends Clock {
  constructor(public time = 0) {
    super();
  }

  override now(): Date {
    return new Date(this.time);
  }
}

describe('QueryVectorCache', () => {
  it('returns what was stored', () => {
    const cache = new QueryVectorCache(new FixedClock());
    cache.set('gym', [1, 0]);

    expect(cache.get('gym')).toEqual([1, 0]);
    expect(cache.get('coffee')).toBeUndefined();
  });

  it('can be emptied', () => {
    const cache = new QueryVectorCache(new FixedClock());
    cache.set('gym', [1]);
    cache.clear();

    expect(cache.get('gym')).toBeUndefined();
  });

  it('forgets an entry after 10 minutes', () => {
    const clock = new FixedClock();
    const cache = new QueryVectorCache(clock);
    cache.set('gym', [1]);

    clock.time = QUERY_CACHE_TTL_MS - 1;
    expect(cache.get('gym')).toEqual([1]);
    clock.time = QUERY_CACHE_TTL_MS;
    expect(cache.get('gym')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it('evicts the least recently used entry when full', () => {
    const cache = new QueryVectorCache(new FixedClock(), 2);
    cache.set('a', [1]);
    cache.set('b', [2]);
    cache.get('a');
    cache.set('c', [3]);

    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toEqual([1]);
    expect(cache.get('c')).toEqual([3]);
    expect(cache.size).toBe(2);
  });

  it('refreshes an entry that is stored again', () => {
    const clock = new FixedClock();
    const cache = new QueryVectorCache(clock, 2);
    cache.set('a', [1]);
    cache.set('b', [2]);
    clock.time = 5;
    cache.set('a', [9]);
    cache.set('c', [3]);

    expect(cache.get('a')).toEqual([9]);
    expect(cache.get('b')).toBeUndefined();
  });

  it('keeps 500 queries for 10 minutes by default', () => {
    expect(QUERY_CACHE_MAX_ENTRIES).toBe(500);
    expect(QUERY_CACHE_TTL_MS).toBe(600_000);
    const cache = new QueryVectorCache(new FixedClock());
    for (let index = 0; index <= QUERY_CACHE_MAX_ENTRIES; index += 1) {
      cache.set(`q${String(index)}`, [index]);
    }
    expect(cache.size).toBe(QUERY_CACHE_MAX_ENTRIES);
    expect(cache.get('q0')).toBeUndefined();
  });
});
