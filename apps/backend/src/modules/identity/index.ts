import { eq, inArray } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import { organization, user } from "./tables.ts";

export { findLinkUser, makeLinkCode, revokeLinks } from "./order-links.ts";
export { saveAuditEntry } from "./audit.ts";
export { addRegisteredUser, findOrganizer } from "./add-user.ts";
export { identityChanges, identityQueries } from "./resolvers.ts";
export { findPermissions, isRegistered, type Permission } from "./roles.ts";
export {
  currentDashboardUser,
  currentGuest,
  findSessionUser,
} from "./sessions.ts";

/** Only made-up addresses, so we never send anything to a real inbox. */
export function checkEmail(email: string): void {
  if (!/^[a-z0-9._+-]{1,64}@example\.com$/i.test(email))
    throw refusal("invalidInput", "Use an address that ends in @example.com");
}

export async function saveEmail(
  db: Db,
  userId: string,
  email: string,
): Promise<void> {
  await db.update(user).set({ email }).where(eq(user.id, userId));
}

export async function findEmail(db: Db, userId: string): Promise<string> {
  const [found] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, userId));
  if (!found?.email) throw new Error("This user has no email address");
  return found.email;
}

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
