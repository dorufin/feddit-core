/** A pending control shows for at least this long, so a quick answer does not flicker its spinner. */
export const MIN_PENDING_MS = 1000;

/** Settles once a spinner shown now has shown for long enough. */
export const shownLongEnough = () => new Promise<void>((resolve) => setTimeout(resolve, MIN_PENDING_MS));

/** Answers no sooner than MIN_PENDING_MS after it started; a failure waits as long. */
export async function held<T>(work: Promise<T>): Promise<T> {
  const settled = work.catch(() => undefined);
  await Promise.all([settled, shownLongEnough()]);
  return work;
}
