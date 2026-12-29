import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { hashPassword } from "./passwords.ts";
import type { DemoLogin } from "./roles.ts";
import {
  credential,
  organization,
  organizationRole,
  role,
  user,
  isRegisteredEmail,
} from "./tables.ts";

/**
 * Adds someone who works for an organiser, or for the platform. Used by the demo data, and by
 * tests.
 */
export async function addRegisteredUser(
  db: Db,
  login: DemoLogin & {
    organizerId: string;
    roleName: string;
    isShared?: boolean;
  },
): Promise<string> {
  const secretHash = await hashPassword(login.passphrase);
  return db.transaction(async (transaction) => {
    const [added] = await transaction
      .insert(user)
      .values({
        kind: "registered",
        name: login.name,
        email: login.email,
        isShared: login.isShared ?? false,
      })
      .returning({ id: user.id });
    const userId = added!.id;
    await transaction
      .insert(credential)
      .values({ userId, kind: "password", secretHash });
    await addRole(transaction, userId, login.organizerId, login.roleName);
    return userId;
  });
}

/** Gives a role, unless the user has it already. */
async function addRole(
  db: Db,
  userId: string,
  organizationId: string,
  roleName: string,
): Promise<void> {
  const [found] = await db
    .select({ id: role.id, kind: role.kind })
    .from(role)
    .where(eq(role.name, roleName));
  if (!found) throw new Error(`There is no role ${roleName}`);
  await db
    .insert(organizationRole)
    .values({ userId, organizationId, roleId: found.id, kind: found.kind })
    .onConflictDoNothing();
}

/** An account of the demo data that nobody can sign in to: it has no password. */
export async function addAccountWithoutPassword(
  db: Db,
  account: { name: string; email: string; isBlocked?: boolean },
): Promise<string> {
  const [added] = await db
    .insert(user)
    .values({
      kind: "registered",
      name: account.name,
      email: account.email,
      userStatus: account.isBlocked ? "disabled" : "active",
    })
    .returning({ id: user.id });
  return added!.id;
}

/** Makes this account the owner of this organiser. Used by the demo data. */
export const addOwner = (db: Db, userId: string, organizerId: string) =>
  addRole(db, userId, organizerId, "owner");

/** The organisation that support and admin work for. Made when it is missing. */
export async function findPlatform(db: Db, name: string): Promise<string> {
  await db
    .insert(organization)
    .values({ name, kind: "platform" })
    .onConflictDoNothing();
  const [found] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.kind, "platform"));
  return found!.id;
}

/**
 * Gives a shared demo account its role again. Never an account that someone else made with the
 * same address.
 */
export async function restoreDemoRole(
  db: Db,
  email: string,
  organizationId: string,
  roleName: string,
): Promise<void> {
  const [found] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(isRegisteredEmail(sql`${email}`), eq(user.isShared, true)));
  if (found) await addRole(db, found.id, organizationId, roleName);
}

/** Ends the platform roles of these demo accounts: they exist only where compose.yaml says so. */
export async function endPlatformRoles(
  db: Db,
  emails: string[],
): Promise<void> {
  for (const email of emails)
    await db
      .update(organizationRole)
      .set({ dateEnded: sql`now()` })
      .where(
        and(
          eq(organizationRole.kind, "platform"),
          isNull(organizationRole.dateEnded),
          inArray(
            organizationRole.userId,
            db
              .select({ id: user.id })
              .from(user)
              .where(
                and(isRegisteredEmail(sql`${email}`), eq(user.isShared, true)),
              ),
          ),
        ),
      );
}

/** The oldest organiser with this name. */
export async function findOrganizer(
  db: Db,
  name: string,
): Promise<string | undefined> {
  const [found] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(
      and(
        eq(organization.name, name),
        eq(organization.kind, "organizer"),
        // A visitor may give their organiser the name of one of ours.
        eq(organization.isListed, true),
      ),
    )
    .orderBy(organization.id)
    .limit(1);
  return found?.id;
}
