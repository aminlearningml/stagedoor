// Own organisers, and what support and admin see and do (RFC-005, sections 7 and 8).
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type {
  Organization,
  PlatformOrganizer,
  PlatformOrganizerPage,
  PlatformUser,
} from "../../generated/graphql.ts";
import { readId, writeId } from "../../ids.ts";
import { saveAuditEntry } from "./audit.ts";
import { findPlatformRole, type Permission } from "./roles.ts";
import { checkText } from "./rules.ts";
import { currentDashboardUser, revokeSessions } from "./sessions.ts";
import { organization, organizationRole, role, user } from "./tables.ts";

/** One per account. The caller becomes its owner. */
export async function createOrganizer(
  db: Db,
  caller: Caller,
  input: { name: string },
): Promise<Organization> {
  const userId = await currentDashboardUser(db, caller);
  return db.transaction(async (transaction) => {
    // The lock on the user keeps two requests at once from making two.
    const [account] = await transaction
      .select({ isShared: user.isShared })
      .from(user)
      .where(eq(user.id, userId))
      .for("update");
    if (account!.isShared)
      throw refusal("sharedAccount", "A demo account can't start an organiser");
    const name = checkText("name", input.name, { min: 2, max: 60 });
    // An event manager of someone else can still start their own (RFC-007).
    const [has] = await transaction
      .select({ id: organizationRole.id })
      .from(organizationRole)
      .innerJoin(role, eq(role.id, organizationRole.roleId))
      .where(
        and(
          eq(organizationRole.userId, userId),
          eq(organizationRole.kind, "organizer"),
          eq(role.name, "owner"),
          isNull(organizationRole.dateEnded),
        ),
      )
      .limit(1);
    if (has)
      throw refusal("organizerLimit", "This account has an organiser already");
    const [added] = await transaction
      .insert(organization)
      .values({ name })
      .returning({ id: organization.id });
    const [owner] = await transaction
      .select({ id: role.id })
      .from(role)
      .where(and(eq(role.name, "owner"), eq(role.kind, "organizer")));
    await transaction.insert(organizationRole).values({
      userId,
      organizationId: added!.id,
      roleId: owner!.id,
      kind: "organizer",
    });
    await saveAuditEntry(transaction, {
      userId,
      organizerId: added!.id,
      action: "Organization.created",
      subjectId: added!.id,
    });
    return { id: added!.id, name };
  });
}

/** The caller, who must have this permission for the whole platform. */
export async function currentPlatformUser(
  db: Db,
  caller: Caller,
  permission: Permission,
): Promise<string> {
  const userId = await currentDashboardUser(db, caller);
  const platform = await findPlatformRole(db, userId);
  if (!platform?.permissions.includes(permission))
    throw refusal("forbidden", "Your role doesn't allow this");
  return userId;
}

const asOrganizer = (
  row: typeof organization.$inferSelect,
): PlatformOrganizer => ({
  id: row.id,
  name: row.name,
  dateCreated: row.dateCreated,
  isBlocked: row.organizationStatus === "suspended",
});

/** An account as support sees it. Undefined for a guest, or when there is none. */
export async function findPlatformAccount(
  db: Db,
  whose: { userId: string } | { email: string },
): Promise<PlatformUser | undefined> {
  if ("email" in whose && whose.email.includes("\0")) return undefined;
  const [found] = await db
    .select()
    .from(user)
    .where(
      and(
        eq(user.kind, "registered"),
        "email" in whose
          ? sql`lower(${user.email}) = lower(${whose.email})`
          : eq(user.id, whose.userId),
      ),
    );
  if (!found) return undefined;
  const organizers = await db
    .select({ organization })
    .from(organizationRole)
    .innerJoin(
      organization,
      eq(organization.id, organizationRole.organizationId),
    )
    .where(
      and(
        eq(organizationRole.userId, found.id),
        eq(organizationRole.kind, "organizer"),
        isNull(organizationRole.dateEnded),
      ),
    );
  return {
    id: found.id,
    name: found.name!,
    email: found.email!,
    dateCreated: found.dateCreated,
    isBlocked: found.userStatus === "disabled",
    // Once each, also with two roles there.
    organizer: [
      ...new Map(
        organizers.map((row) => [
          row.organization.id,
          asOrganizer(row.organization),
        ]),
      ).values(),
    ],
  };
}

/** Newest first. */
export async function findPlatformOrganizers(
  db: Db,
  first: number,
  after: string | null | undefined,
): Promise<PlatformOrganizerPage> {
  if (first < 1 || first > 50)
    throw refusal("invalidInput", "first must be from 1 to 50");
  const last = after == null ? undefined : readId("Organization", after);
  if (after != null && !last) throw refusal("invalidInput", "Unknown cursor");
  // An ID starts with the time it was made (conventions, values), so it sorts by age.
  const rows = await db
    .select()
    .from(organization)
    .where(
      and(
        eq(organization.kind, "organizer"),
        last ? lt(organization.id, last) : undefined,
      ),
    )
    .orderBy(desc(organization.id))
    .limit(first + 1);
  const page = rows.slice(0, first);
  return {
    organizers: page.map(asOrganizer),
    nextCursor:
      rows.length > first ? writeId("Organization", page.at(-1)!.id) : null,
  };
}

const checkReason = (reason: string) =>
  checkText("reason", reason, { min: 5, max: 500 });

/** Blocks an account, or ends the block. Doing it twice changes nothing. */
export async function setUserBlocked(
  db: Db,
  caller: Caller,
  input: { userId: string; reason: string },
  isBlocked: boolean,
): Promise<PlatformUser> {
  const adminId = await currentPlatformUser(db, caller, "User.block");
  const reason = checkReason(input.reason);
  const userId = readId("User", input.userId);
  const notFound = refusal("notFound", "We can't find this account");
  if (!userId) throw notFound;
  return db.transaction(async (transaction) => {
    const [found] = await transaction
      .select({ kind: user.kind, userStatus: user.userStatus })
      .from(user)
      .where(eq(user.id, userId))
      .for("update");
    if (found?.kind !== "registered") throw notFound;
    if (
      userId === adminId ||
      (await findPlatformRole(transaction, userId)) !== undefined
    )
      throw refusal("forbidden", "A platform account can't be blocked");
    const userStatus = isBlocked ? "disabled" : "active";
    if (found.userStatus !== userStatus) {
      await transaction
        .update(user)
        .set({ userStatus })
        .where(eq(user.id, userId));
      // So that they don't work again when the block ends.
      if (isBlocked) await revokeSessions(transaction, userId);
      await saveAuditEntry(transaction, {
        userId: adminId,
        reason,
        action: isBlocked ? "User.blocked" : "User.unblocked",
        subjectId: userId,
      });
    }
    return (await findPlatformAccount(transaction, { userId }))!;
  });
}

export async function setOrganizerBlocked(
  db: Db,
  caller: Caller,
  input: { organizerId: string; reason: string },
  isBlocked: boolean,
): Promise<PlatformOrganizer> {
  const adminId = await currentPlatformUser(db, caller, "Organization.block");
  const reason = checkReason(input.reason);
  const organizerId = readId("Organization", input.organizerId);
  const notFound = refusal("notFound", "We can't find this organiser");
  if (!organizerId) throw notFound;
  return db.transaction(async (transaction) => {
    const [found] = await transaction
      .select()
      .from(organization)
      .where(
        and(
          eq(organization.id, organizerId),
          eq(organization.kind, "organizer"),
        ),
      )
      .for("update");
    if (!found) throw notFound;
    const organizationStatus = isBlocked ? "suspended" : "active";
    if (found.organizationStatus !== organizationStatus) {
      await transaction
        .update(organization)
        .set({ organizationStatus })
        .where(eq(organization.id, organizerId));
      await saveAuditEntry(transaction, {
        userId: adminId,
        organizerId,
        reason,
        action: isBlocked ? "Organization.blocked" : "Organization.unblocked",
        subjectId: organizerId,
      });
    }
    return asOrganizer({ ...found, organizationStatus });
  });
}

/** Catalog leaves their concerts out. The list is short, and has its own index. */
export async function suspendedOrganizers(db: Db): Promise<string[]> {
  const rows = await db
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.organizationStatus, "suspended"));
  return rows.map((row) => row.id);
}

/**
 * What Catalog needs to know of an organiser before it changes a concert. The lock keeps a block
 * from happening halfway, so call it in the transaction of the change.
 */
export async function findOrganizerStanding(
  db: Db,
  organizerId: string,
): Promise<{ isListed: boolean; isBlocked: boolean }> {
  const [found] = await db
    .select()
    .from(organization)
    .where(eq(organization.id, organizerId))
    .for("share");
  if (!found) throw new Error("This organiser is missing");
  return {
    isListed: found.isListed,
    isBlocked: found.organizationStatus === "suspended",
  };
}
