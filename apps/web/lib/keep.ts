/**
 * Keeps an answer for a short while, so that a rush of visitors doesn't become a rush on
 * the backend. Never older than that: Next.js's own cache would give an old answer once more.
 * A failure isn't kept.
 */
export function keepFor<Value>(
  milliseconds: number,
  load: (key: string) => Promise<Value>,
  { now = Date.now, most = 500 } = {},
) {
  const kept = new Map<string, { until: number; value: Promise<Value> }>();
  return (key: string): Promise<Value> => {
    const found = kept.get(key);
    if (found && now() < found.until) return found.value;
    const value = load(key);
    kept.delete(key);
    kept.set(key, { until: now() + milliseconds, value });
    // The oldest goes first, so that the memory can't grow without end.
    if (kept.size > most) kept.delete(kept.keys().next().value as string);
    value.catch(() => {
      if (kept.get(key)?.value === value) kept.delete(key);
    });
    return value;
  };
}
