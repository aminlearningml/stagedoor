/**
 * Runs at most `atOnce` pieces of work at the same time and lets `waiting` others wait their
 * turn. Anyone after that is refused at once, with `full`.
 */
export function queue(
  { atOnce, waiting }: { atOnce: number; waiting: number },
  full: () => Error,
) {
  let running = 0;
  const line: (() => void)[] = [];
  return async <Result>(work: () => Promise<Result>): Promise<Result> => {
    if (running < atOnce) running += 1;
    else if (line.length < waiting)
      // Whoever finishes gives its place to the first in line, so `running` stays the same.
      await new Promise<void>((start) => line.push(start));
    else throw full();
    try {
      return await work();
    } finally {
      const next = line.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
