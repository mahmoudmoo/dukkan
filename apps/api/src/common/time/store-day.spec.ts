import { storeDayOf } from './store-day';

describe('storeDayOf (Africa/Cairo)', () => {
  it('starts the day at Cairo midnight, two hours before UTC midnight in winter', () => {
    expect(storeDayOf(new Date('2026-12-17T10:00:00Z'))).toEqual({
      start: new Date('2026-12-16T22:00:00Z'),
      end: new Date('2026-12-17T22:00:00Z'),
    });
  });

  it('puts 23:30 UTC in the next Cairo day', () => {
    const { start, end } = storeDayOf(new Date('2026-12-16T23:30:00Z'));
    expect(start).toEqual(new Date('2026-12-16T22:00:00Z'));
    expect(end).toEqual(new Date('2026-12-17T22:00:00Z'));
  });

  it('keeps 21:59 UTC in the same Cairo day', () => {
    expect(storeDayOf(new Date('2026-12-16T21:59:59.999Z')).start).toEqual(
      new Date('2026-12-15T22:00:00Z'),
    );
  });

  it('uses the summer offset (UTC+3) while Egypt is on daylight time', () => {
    expect(storeDayOf(new Date('2026-07-01T12:00:00Z'))).toEqual({
      start: new Date('2026-06-30T21:00:00Z'),
      end: new Date('2026-07-01T21:00:00Z'),
    });
  });

  it('gives a 23-hour day when the clocks go forward and a 25-hour day when they go back', () => {
    const lengthOf = (iso: string) => {
      const { start, end } = storeDayOf(new Date(iso));
      return (end.getTime() - start.getTime()) / 3_600_000;
    };
    // 2026: forward on Friday Apr 24, back on Thursday Oct 29 (last Friday of April and last
    // Thursday of October).
    expect(lengthOf('2026-04-24T12:00:00Z')).toBe(23);
    expect(lengthOf('2026-10-29T12:00:00Z')).toBe(25);
  });
});
