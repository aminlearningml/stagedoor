import { DrizzleQueryError } from "drizzle-orm";
import pg from "pg";
import { expect, it } from "vitest";
import { errorText } from "../src/log.ts";

it("logs why a query failed, without the values it carried", () => {
  const cause = new pg.DatabaseError(
    'invalid input: "ana@example.com"',
    0,
    "error",
  );
  cause.code = "22P02";
  const text = errorText(
    new DrizzleQueryError("select $1", ["ana@example.com"], cause),
  );
  expect(text).toBe("Failed query: select $1\ncaused by: database error 22P02");
});

it("logs the cause of any other error", () => {
  const error = new Error("fetch failed", {
    cause: new Error("connection refused"),
  });
  expect(errorText(error)).toContain("connection refused");
});
