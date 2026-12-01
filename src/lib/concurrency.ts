/**
 * Runs `fn` over `items` with at most `limit` calls in flight at once, and returns the results in the order of the
 * items. Rejects with the first error. A limit below 1 counts as 1.
 */
export async function mapWithLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  const workers = Math.max(1, Math.floor(limit));
  let next = 0;

  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index] as T, index);
    }
  }

  await Promise.all(Array.from({ length: Math.min(workers, items.length) }, () => worker()));
  return results;
}
