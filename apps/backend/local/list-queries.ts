// Writes the list of queries that the backend accepts from Bruno (ADR-010): the ID of each
// query, which is its hash, and its text. bruno/scripts/send-id.js calculates the same ID.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The query in a request file of Bruno, or null for a request that isn't GraphQL. */
export function queryIn(file: string): string | null {
  const lines = file.split(/\r?\n/);
  if (!lines.includes("graphql:")) return null;
  // Bruno writes a text of more lines as a block, which ends where the indent ends.
  const start = lines.findIndex((line) => /^ +query: \|-?$/.test(line));
  if (start < 0) throw new Error("the query is not a block of lines");
  const indentOf = (line: string) => line.length - line.trimStart().length;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(
    (line) => line.trim() !== "" && indentOf(line) <= indentOf(lines[start]!),
  );
  const block = end < 0 ? rest : rest.slice(0, end);
  const indent = indentOf(block.find((line) => line.trim() !== "") ?? "");
  return block
    .map((line) => line.slice(indent))
    .join("\n")
    .trim();
}

export function listQueries(folder: string): Record<string, string> {
  const known: Record<string, string> = {};
  for (const name of readdirSync(folder, { recursive: true, encoding: "utf8" }))
    if (name.endsWith(".yml")) {
      try {
        const query = queryIn(readFileSync(join(folder, name), "utf8"));
        if (query)
          known[createHash("sha256").update(query).digest("hex")] = query;
      } catch (error) {
        throw new Error(`Can't read ${name}`, { cause: error });
      }
    }
  return known;
}

if (import.meta.main) {
  const [folder, target] = process.argv.slice(2) as [string, string];
  const known = listQueries(folder);
  writeFileSync(target, JSON.stringify(known));
  console.log(`Bruno has ${Object.keys(known).length} different queries`);
}
