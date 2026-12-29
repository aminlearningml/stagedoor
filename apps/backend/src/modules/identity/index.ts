import { inArray } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { organization } from "./tables.ts";

export { findSessionUser, startGuestSession } from "./sessions.ts";

/** The names of these organisations, by ID. */
export async function organizationNames(
  db: Db,
  ids: string[],
): Promise<Map<string, string>> {
  const rows = await db
    .select()
    .from(organization)
    .where(inArray(organization.id, ids));
  return new Map(rows.map((row) => [row.id, row.name]));
}

export async function addOrganizations(
  db: Db,
  rows: (typeof organization.$inferInsert)[],
): Promise<string[]> {
  const added = await db
    .insert(organization)
    .values(rows)
    .returning({ id: organization.id });
  return added.map((row) => row.id);
}

export async function hasOrganizations(db: Db): Promise<boolean> {
  const rows = await db.select().from(organization).limit(1);
  return rows.length > 0;
}
