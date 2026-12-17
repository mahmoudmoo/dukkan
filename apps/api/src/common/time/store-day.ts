import { STORE_TIME_ZONE } from '@dukkan/shared';

/** A half-open range of instants: `start` ≤ t < `end`. */
export interface InstantRange {
  start: Date;
  end: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const partsFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: STORE_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

/** The wall-clock reading in the store's time zone at `instant`, as if that reading were UTC. */
function wallClockAsUtc(instant: Date): number {
  const parts: Record<string, number> = {};
  for (const part of partsFormat.formatToParts(instant)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return Date.UTC(
    parts.year ?? 0,
    (parts.month ?? 1) - 1,
    parts.day ?? 1,
    parts.hour ?? 0,
    parts.minute ?? 0,
    parts.second ?? 0,
  );
}

/** How far the store's clock is ahead of UTC at `instant`, in ms (Cairo: +2 h, +3 h in summer). */
function offsetAt(instant: Date): number {
  const wholeSeconds = new Date(Math.floor(instant.getTime() / 1000) * 1000);
  return wallClockAsUtc(wholeSeconds) - wholeSeconds.getTime();
}

/** The instant the store's clock shows midnight of the given calendar day (UTC fields). */
function midnightOf(dayAsUtc: number): Date {
  // A first guess with the offset at that moment, then once more in case the offset changes
  // between the guess and the real midnight (a daylight-saving switch).
  const guess = dayAsUtc - offsetAt(new Date(dayAsUtc));
  return new Date(dayAsUtc - offsetAt(new Date(guess)));
}

/**
 * The store's calendar day (Africa/Cairo) that `now` falls in, as instants: from its midnight to
 * the next. An order at 23:30 UTC on Dec 16 is at 01:30 on Dec 17 in Cairo, so it belongs to
 * Dec 17. Daylight saving is handled by the time zone database, not by a fixed offset.
 */
export function storeDayOf(now: Date): InstantRange {
  const wall = wallClockAsUtc(now);
  const day = wall - (((wall % DAY_MS) + DAY_MS) % DAY_MS);
  return { start: midnightOf(day), end: midnightOf(day + DAY_MS) };
}
