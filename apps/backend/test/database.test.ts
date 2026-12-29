import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { connectDatabase } from "../src/database.ts";

const database = connectDatabase(process.env["DATABASE_URL"] ?? "");
const { db } = database;

beforeAll(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(() => database.close());

// More often than the pool has connections, so one that is lost for good shows.
const often = Array.from({ length: 12 });

it("goes on after connections are lost in the middle of a transaction", async () => {
  for (const _ of often) {
    await expect(
      db.transaction(async (transaction) => {
        await transaction.execute(
          sql`select pg_terminate_backend(pg_backend_pid())`,
        );
      }),
    ).rejects.toThrow();
  }
  await database.ping();
});

it("keeps no connection when a transaction can't even begin", async () => {
  for (const _ of often) {
    await expect(
      // PostgreSQL refuses this combination at "begin".
      db.transaction(async () => {}, {
        isolationLevel: "wrong" as "serializable",
      }),
    ).rejects.toThrow();
  }
  await database.ping();
});

it("leaves nothing of a transaction that fails, and uses its connection again", async () => {
  const connection = sql`select pg_backend_pid() as id`;
  const before = await db.execute(connection);
  await expect(
    db.transaction(async (transaction) => {
      await transaction.execute(sql`create table "Half" ()`);
      throw new Error("stop");
    }),
  ).rejects.toThrow("stop");
  expect((await db.execute(connection)).rows).toEqual(before.rows);
  const left = await db.execute(sql`select to_regclass('"Half"') as "table"`);
  expect(left.rows).toEqual([{ table: null }]);
});
