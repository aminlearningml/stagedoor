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
  | "Offer.pause"
  | "User.view"
  | "Order.view"
  | "Organization.view"
  | "User.block"
  | "Organization.block"
  | "MusicEvent.cancel"
  | "MusicEvent.move"
  | "RefundRequest.decide"
  | "RefundRequest.review"
  | "PlatformSettings.view"
  | "PlatformSettings.edit"
  | "PlatformIncome.view"
  | "Payout.view"
  | "PayoutAccount.edit"
  | "DiscountCode.edit"
  | "TicketInvitation.edit"
  | "OrganizationRole.edit";

/**
 * The roles that this user has now, at organisers or for the platform. Read at every request, so
 * one that ends stops at once.
 */
const findRoles = (
  db: Db,
  userId: string,
  kind: "organizer" | "platform" = "organizer",
) =>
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
        eq(organizationRole.kind, kind),
        isNull(organizationRole.dateEnded),
      ),
    )
    .groupBy(organization.id, role.id)
    .orderBy(asc(organization.name), asc(organization.id), asc(role.name));

/** What this user may do for every organiser, or undefined when they are no support or admin. */
export async function findPlatformRole(db: Db, userId: string) {
  const roles = await findRoles(db, userId, "platform");
  if (roles.length === 0) return undefined;
  return {
    // With both roles, the one that may do more.
    roleName: roles.some((one) => one.roleName === "admin")
      ? "admin"
      : roles[0]!.roleName,
    permissions: [...new Set(roles.flatMap((one) => one.permissions))],
  };
}

/**
 * What this user may do at this organiser, with all their roles there and for the platform
 * together. Undefined when they have nothing to do with it, or when it doesn't exist.
 */
export async function findPermissions(
  db: Db,
  userId: string,
  organizerId: string,
): Promise<ReadonlySet<Permission> | undefined> {
  const own = (await findRoles(db, userId)).filter(
    (one) => one.organizer.id === organizerId,
  );
  const [exists] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(
      and(eq(organization.id, organizerId), eq(organization.kind, "organizer")),
    );
  if (!exists) return undefined;
  const platform = await findPlatformRole(db, userId);
  if (own.length === 0 && !platform) return undefined;
  return new Set([
    ...own.flatMap((one) => one.permissions as Permission[]),
    ...((platform?.permissions ?? []) as Permission[]),
  ]);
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
    isShared: found.isShared,
    language: found.language,
    platformRole: (await findPlatformRole(db, userId)) ?? null,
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
        // Never an account that someone made with the same address.
        eq(user.isShared, true),
        inArray(
          user.email,
          logins.map((one) => one.email),
        ),
      ),
    );
  const accounts = await Promise.all(
    logins.map(async (login) => {
      const found = rows.find((row) => row.email === login.email);
      const [first] = found
        ? [
            ...(await findRoles(db, found.id)),
            ...(await findRoles(db, found.id, "platform")),
          ]
        : [];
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

/**
 * Whether a shared account may not use this permission: with a role at an organiser, one visitor
 * would cancel or refund what another made (RFC-006). Our platform roles may.
 */
export async function isBarredAsShared(
  db: Db,
  userId: string,
  needed: Permission,
): Promise<boolean> {
  const [found] = await db
    .select({ isShared: user.isShared })
    .from(user)
    .where(eq(user.id, userId));
  if (!found?.isShared) return false;
  const platform = await findPlatformRole(db, userId);
  return !platform?.permissions.includes(needed);
}
