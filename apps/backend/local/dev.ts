// The backend under ./dev.sh, started again after each change. It does first what
// compose.yaml does in programs of their own: list Bruno's queries and migrate.
import { writeFileSync } from "node:fs";
import { required } from "../src/config.ts";
import { listQueries } from "./list-queries.ts";

const { known } = listQueries("/app/dev/bruno");
writeFileSync(required("MORE_KNOWN_QUERIES_FILE"), JSON.stringify(known));
await import("../src/migrate.ts");
await import("../src/main.ts");
