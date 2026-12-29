import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { errorText, log } from "./log.ts";

/** What a module needs to read and write its own tables, also inside a transaction. */
export type Db = Pick<NodePgDatabase, "select" | "insert" | "execute">;

export function connectDatabase(url: string) {
  const pool = new pg.Pool({
    connectionString: url,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
  });
  // Without this, a database restart would stop the whole program.
  pool.on("error", (error) =>
    log("error", "database connection lost", { error: errorText(error) }),
  );
  const database = drizzle(pool);
  return {
    db: database,
    async ping(): Promise<void> {
      await database.execute(sql`select 1`);
    },
    close: () => pool.end(),
  };
}
