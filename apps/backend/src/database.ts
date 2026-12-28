import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { errorText, log } from "./log.ts";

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
    async ping(): Promise<void> {
      await database.execute(sql`select 1`);
    },
    close: () => pool.end(),
  };
}
