let counter = 0;

/** Monotonic number for unique test values (emails, slugs, keys) within one test file. */
export function nextSequence(): number {
  counter += 1;
  return counter;
}
