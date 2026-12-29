import { defineConfig } from "drizzle-kit";

// Writes the migrations from the tables of every module: `npm run db:generate`.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/modules/*/tables.ts",
  out: "./migrations",
});
