import { isUuid } from "../../ids.ts";

// Two concerts can start at the same moment, so the start alone is not enough.
export interface Position {
  startDate: Date;
  id: string;
}

export const writeCursor = ({ startDate, id }: Position): string =>
  Buffer.from(`${startDate.toISOString()} ${id}`).toString("base64url");

export function readCursor(cursor: string): Position | undefined {
  const [time, id, ...rest] = Buffer.from(cursor, "base64url")
    .toString()
    .split(" ");
  if (!time || !id || rest.length > 0 || !isUuid(id)) return undefined;
  const startDate = new Date(time);
  // Only exactly what we wrote, so that nothing strange reaches the database.
  // Four digits and no year 0: PostgreSQL can't hold every date that JavaScript can.
  if (
    !/^(?!0000)\d{4}-/.test(time) ||
    Number.isNaN(startDate.getTime()) ||
    startDate.toISOString() !== time
  )
    return undefined;
  return { startDate, id };
}
