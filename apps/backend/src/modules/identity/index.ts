import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { isRegisteredEmail, organization, user } from "./tables.ts";

export { findLinkUser, makeLinkCode, revokeLinks } from "./order-links.ts";
export { saveAuditEntry } from "./audit.ts";
export { findLanguage } from "./language.ts";
export { hashOf, newSecret } from "./secrets.ts";
export { teamChanges, teamQueries } from "./team.ts";
export {
  addAccountWithoutPassword,
  addOwner,
  addRegisteredUser,
  endPlatformRoles,
  findOrganizer,
  findPlatform,
  restoreDemoRole,
} from "./add-user.ts";
export {
  writePasswordReset,
  type AddGuestOrders,
  type SaveResetEmail,
} from "./accounts.ts";
export {
  currentPlatformUser,
  findOrganizerStanding,
  findPlatformAccount,
  suspendedOrganizers,
} from "./organizations.ts";
export { identityChanges, identityQueries } from "./resolvers.ts";
export {
  findPermissions,
  findPlatformRole,
  isBarredAsShared,
  isRegistered,
  type Permission,
} from "./roles.ts";
export { checkEmail, checkText } from "./rules.ts";
export {
  currentCustomer,
  findCustomer,
  currentDashboardUser,
  currentGuest,
  findSessionUser,
} from "./sessions.ts";

/** Only of a guest: the address of an account never changes with an order. */
export async function saveEmail(
  db: Db,
  userId: string,
  email: string,
): Promise<void> {
  await db
    .update(user)
    .set({ email })
    .where(and(eq(user.id, userId), eq(user.kind, "guest")));
}

/**
 * The account that the browser of this guest knows, if it has this address: only then does a new
 * order also go into the account (RFC-005, section 6).
 */
export async function findKnownAccount(
  db: Db,
  guestId: string,
  email: string,
): Promise<string | undefined> {
  const [guest] = await db
    .select({ accountUserId: user.accountUserId })
    .from(user)
    .where(eq(user.id, guestId));
  if (!guest?.accountUserId) return undefined;
  const [account] = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(eq(user.id, guest.accountUserId), isRegisteredEmail(sql`${email}`)),
    );
  return account?.id;
}

/** Null for a guest who has not tried to pay yet. */
export async function findAnyEmail(
  db: Db,
  userId: string,
): Promise<string | null> {
  const [found] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, userId));
  return found?.email ?? null;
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
  const rows = await db
    .select()
    .from(organization)
    .where(eq(organization.kind, "organizer"))
    .limit(1);
  return rows.length > 0;
}
