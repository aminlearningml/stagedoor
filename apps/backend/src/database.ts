import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { errorText, log } from "./log.ts";

type Transaction = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];

/** What a module needs to read and write its own tables, also inside a transaction. */
export type Db = Pick<
  NodePgDatabase,
  | "select"
  | "selectDistinct"
  | "insert"
  | "update"
  | "delete"
  | "execute"
  | "transaction"
>;

const onLost = (error: Error) =>
  log("error", "database connection lost", { error: errorText(error) });

export function connectDatabase(url: string) {
  const pool = new pg.Pool({
    connectionString: url,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
    // The database gives up first. If we did, a transaction could stay open on a connection
    // that the next request gets.
    statement_timeout: 1500,
    idle_in_transaction_session_timeout: 5000,
  });
  // Without this, a database restart would stop the whole program.
  pool.on("error", onLost);
  const database = drizzle(pool);
  database.transaction = (work, config) => inTransaction(pool, work, config);
  return {
    db: database,
    async ping(): Promise<void> {
      await database.execute(sql`select 1`);
    },
    close: () => pool.end(),
  };
}

/**
 * Drizzle's own version loses a connection when "begin" fails, and a connection that breaks
 * during a transaction would stop the whole program.
 */
async function inTransaction<Result>(
  pool: pg.Pool,
  work: (transaction: Transaction) => Promise<Result>,
  config: Parameters<NodePgDatabase["transaction"]>[1],
): Promise<Result> {
  const client = await pool.connect();
  client.on("error", onLost);
  let hasBegun = false;
  try {
    return await drizzle(client).transaction((transaction) => {
      hasBegun = true;
      return work(transaction);
    }, config);
  } finally {
    // Only a connection that is surely idle ("I") may serve the next request.
    const isIdle = hasBegun && client.getTransactionStatus() === "I";
    client.release(!isIdle);
    if (isIdle) client.off("error", onLost);
  }
}
