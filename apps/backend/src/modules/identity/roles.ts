import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../../database.ts";
import type { DemoAccount, User } from "../../generated/graphql.ts";
import {
  isRegisteredEmail,
  organization,
  organizationRole,
  permission,
  role,
  rolePermission,
  user,
} from "./tables.ts";

export type Permission =
  | "MusicEvent.view"
  | "MusicEvent.edit"
  | "MusicEvent.publish"
  | "MusicEvent.viewIncome"
  | "Offer.pause";

/** The roles that this user has now. Read at every request, so one that ends stops at once. */
const findRoles = (db: Db, userId: string) =>
  db
    .select({
      organizer: { id: organization.id, name: organization.name },
      roleName: role.name,
      permissions: sql<
        string[]
      >`coalesce(array_agg(${permission.name} order by ${permission.name}) filter (where ${permission.name} is not null), '{}')`,
    })
    .from(organizationRole)
    .innerJoin(
      organization,
      eq(organization.id, organizationRole.organizationId),
    )
    .innerJoin(role, eq(role.id, organizationRole.roleId))
    .leftJoin(rolePermission, eq(rolePermission.roleId, role.id))
    .leftJoin(permission, eq(permission.id, rolePermission.permissionId))
    .where(
      and(
        eq(organizationRole.userId, userId),
        eq(organizationRole.kind, "organizer"),
        isNull(organizationRole.dateEnded),
      ),
    )
    .groupBy(organization.id, role.id)
    .orderBy(asc(organization.name), asc(organization.id), asc(role.name));

/**
 * What this user may do at this organiser, with all their roles there together. Undefined when
 * they don't work there.
 */
export async function findPermissions(
  db: Db,
  userId: string,
  organizerId: string,
): Promise<ReadonlySet<Permission> | undefined> {
  const roles = (await findRoles(db, userId)).filter(
    (one) => one.organizer.id === organizerId,
  );
  if (roles.length === 0) return undefined;
  return new Set(roles.flatMap((one) => one.permissions as Permission[]));
}

/** A user as they see themselves. */
export async function findUser(db: Db, userId: string): Promise<User> {
  const [found] = await db.select().from(user).where(eq(user.id, userId));
  if (!found?.name || !found.email)
    throw new Error("This user isn't registered");
  return {
    id: found.id,
    name: found.name,
    email: found.email,
    organizationRole: await findRoles(db, userId),
  };
}

/** An account to try the dashboard with. Everybody may know its password. */
export interface DemoLogin {
  name: string;
  email: string;
  passphrase: string;
}

/** The accounts of this list that exist and work somewhere, in the same order. */
export async function findDemoAccounts(
  db: Db,
  logins: readonly DemoLogin[],
): Promise<DemoAccount[]> {
  const rows = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(
      and(
        eq(user.kind, "registered"),
        inArray(
          user.email,
          logins.map((one) => one.email),
        ),
      ),
    );
  const accounts = await Promise.all(
    logins.map(async (login) => {
      const found = rows.find((row) => row.email === login.email);
      const [first] = found ? await findRoles(db, found.id) : [];
      return first
        ? [{ ...login, roleName: first.roleName, organizer: first.organizer }]
        : [];
    }),
  );
  return accounts.flat();
}

/** Whether a registered user has this address, in capitals or not. */
export async function isRegistered(db: Db, email: string): Promise<boolean> {
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(isRegisteredEmail(sql`${email}`));
  return rows.length > 0;
}
