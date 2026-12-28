import { DrizzleQueryError } from "drizzle-orm";
import pg from "pg";

// One line of JSON per event. Only IDs, never names, addresses or tokens (docs/conventions.md).
export function log(
  level: "info" | "error",
  message: string,
  fields: object = {},
): void {
  console.log(
    JSON.stringify({
      time: new Date().toISOString(),
      level,
      message,
      ...fields,
    }),
  );
}

/** An error and its causes, without any value that a query carried. */
export function errorText(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const own = ownText(error);
  return error.cause ? `${own}\ncaused by: ${errorText(error.cause)}` : own;
}

function ownText(error: Error): string {
  // Drizzle writes the values of a query into its message, and PostgreSQL can too.
  if (error instanceof DrizzleQueryError) return `Failed query: ${error.query}`;
  if (error instanceof pg.DatabaseError) return `database error ${error.code}`;
  return error.stack ?? error.message;
}
