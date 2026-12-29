// Runs before the backend starts: brings the tables up to date, and fills them if empty.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { required } from "./config.ts";
import { loadDemoAccounts, loadDemoData } from "./demo/load.ts";
import { log } from "./log.ts";
import { databaseNow } from "./modules/catalog/index.ts";

const client = new pg.Client({ connectionString: required("DATABASE_URL") });
await client.connect();
const db = drizzle(client);

await migrate(db, {
  migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)),
});
// All or nothing, so that a stop halfway doesn't leave half of the data.
const added = await db.transaction(async (transaction) => {
  // The database's clock, as for every query (conventions, time).
  const concerts = await loadDemoData(
    transaction,
    await databaseNow(transaction),
  );
  return {
    concerts,
    accounts: await loadDemoAccounts(transaction, {
      platform: process.env["DEMO_PLATFORM_ACCOUNTS"] === "true",
    }),
  };
});
log("info", "database is ready", {
  concertsAdded: added.concerts,
  accountsAdded: added.accounts,
});
await client.end();
