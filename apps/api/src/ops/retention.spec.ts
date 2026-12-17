import { DAY_MS, daysBefore } from './retention';

describe('daysBefore (unit)', () => {
  const now = new Date('2026-12-17T03:00:00.000Z');

  it('is exactly the given number of whole days earlier', () => {
    expect(daysBefore(now, 30)).toEqual(new Date('2026-11-17T03:00:00.000Z'));
    expect(now.getTime() - daysBefore(now, 90).getTime()).toBe(90 * DAY_MS);
  });

  it('puts a row 31 days old before the 30-day cutoff and one 29 days old after it', () => {
    const cutoff = daysBefore(now, 30);
    expect(daysBefore(now, 31) < cutoff).toBe(true);
    expect(daysBefore(now, 29) < cutoff).toBe(false);
    // Exactly 30 days old is kept: deletion is strictly older than the cutoff.
    expect(daysBefore(now, 30) < cutoff).toBe(false);
  });
});
