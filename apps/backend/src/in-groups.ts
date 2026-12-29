/** A few at once, so that a program that never answers can't keep a job busy for long. */
export async function inGroups<Row>(
  rows: Row[],
  work: (row: Row) => Promise<void>,
): Promise<void> {
  const size = 20;
  for (let start = 0; start < rows.length; start += size)
    await Promise.all(rows.slice(start, start + size).map(work));
}
