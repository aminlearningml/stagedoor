// The team of an organiser, and the links that add to it (RFC-007, section 11).
import { and, asc, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Caller } from "../../caller.ts";
import type { Db } from "../../database.ts";
import { refusal } from "../../errors.ts";
import type {
  MutationResolvers,
  Organization,
  OrganizerTeam,
  QueryResolvers,
  TeamInvitation,
} from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import { saveAuditEntry } from "./audit.ts";
import { findPermissions, isBarredAsShared } from "./roles.ts";
import { checkText } from "./rules.ts";
import { hashOf, newSecret } from "./secrets.ts";
import { currentDashboardUser } from "./sessions.ts";
import {
  organization,
  organizationRole,
  role,
  teamInvitation,
  user,
} from "./tables.ts";

/** Event managers and open links for them, together. */
const mostManagers = 20;
const linkDays = sql`now() + interval '7 days'`;

/** A link that still waits for someone. By the database's clock. */
const isOpen = and(
  eq(teamInvitation.invitationStatus, "open"),
  gt(teamInvitation.expires, sql`now()`),
);

const show = (row: typeof teamInvitation.$inferSelect, now: Date) => ({
  id: row.id,
  label: row.label,
  invitationStatus:
    row.invitationStatus === "open" && row.expires <= now
      ? ("expired" as const)
      : row.invitationStatus,
  expires: row.expires,
});

const linkExpired = () =>
  refusal("linkExpired", "This link doesn't work any more");

/** For who may change the team. Another organiser looks like one that doesn't exist. */
async function checkMayEditTeam(
  db: Db,
  userId: string,
  organizerId: string | undefined,
  notFound = refusal("notFound", "We can't find this organiser"),
): Promise<string> {
  const permissions =
    organizerId && (await findPermissions(db, userId, organizerId));
  if (!permissions) throw notFound;
  if (!permissions.has("OrganizationRole.edit"))
    throw refusal("forbidden", "Your role doesn't allow this");
  await checkNotShared(db, userId);
  return organizerId;
}

async function checkNotShared(db: Db, userId: string): Promise<void> {
  if (await isBarredAsShared(db, userId, "OrganizationRole.edit"))
    throw refusal(
      "sharedAccount",
      "A shared demo account can't do this: make your own account",
    );
}

async function findTeam(db: Db, organizerId: string): Promise<OrganizerTeam> {
  // Named one by one: nobody sees the address of another.
  const members = await db
    .select({
      id: organizationRole.id,
      name: user.name,
      roleName: role.name,
      dateJoined: organizationRole.dateCreated,
    })
    .from(organizationRole)
    .innerJoin(user, eq(user.id, organizationRole.userId))
    .innerJoin(role, eq(role.id, organizationRole.roleId))
    .where(
      and(
        eq(organizationRole.organizationId, organizerId),
        eq(organizationRole.kind, "organizer"),
        isNull(organizationRole.dateEnded),
      ),
    )
    .orderBy(asc(organizationRole.id));
  const invitations = await db
    .select()
    .from(teamInvitation)
    .where(eq(teamInvitation.organizationId, organizerId))
    .orderBy(desc(teamInvitation.id))
    .limit(100);
  const now = new Date();
  return {
    members: members.map((one) => ({ ...one, name: one.name! })),
    invitations: invitations.map((one) => show(one, now)),
  };
}

export function teamQueries(
  db: Db,
): Pick<QueryResolvers, "organizerTeam" | "linkedTeamInvitation"> {
  return {
    async organizerTeam(_parent, input, caller) {
      const userId = await currentDashboardUser(db, caller);
      const organizerId = readId("Organization", input.organizerId);
      if (!organizerId || !(await findPermissions(db, userId, organizerId)))
        return null;
      await checkMayEditTeam(db, userId, organizerId);
      return findTeam(db, organizerId);
    },

    // Needs no session. Null for every link that doesn't work, whatever the reason.
    async linkedTeamInvitation(_parent, { code }) {
      const [found] = await db
        .select({
          organizerName: organization.name,
          roleName: role.name,
          expires: teamInvitation.expires,
        })
        .from(teamInvitation)
        .innerJoin(
          organization,
          eq(organization.id, teamInvitation.organizationId),
        )
        .innerJoin(role, eq(role.id, teamInvitation.roleId))
        .where(
          and(
            eq(teamInvitation.tokenHash, hashOf(code)),
            isOpen,
            eq(organization.organizationStatus, "active"),
          ),
        );
      return found ?? null;
    },
  };
}

async function createTeamInvitation(
  db: Db,
  caller: Caller,
  input: { organizerId: string; label: string },
) {
  const userId = await currentDashboardUser(db, caller);
  const code = newSecret();
  const invitation = await db.transaction(async (transaction) => {
    const organizerId = await checkMayEditTeam(
      transaction,
      userId,
      readId("Organization", input.organizerId),
    );
    const label = checkText("label", input.label, { min: 1, max: 40 });
    // The lock keeps two links at once from passing the limit.
    const [found] = await transaction
      .select({ status: organization.organizationStatus })
      .from(organization)
      .where(eq(organization.id, organizerId))
      .for("update");
    if (found!.status === "suspended")
      throw refusal("organizerBlocked", "This organiser is blocked");
    const [manager] = await transaction
      .select({ id: role.id })
      .from(role)
      .where(and(eq(role.name, "eventManager"), eq(role.kind, "organizer")));
    const [members] = await transaction
      .select({ total: count() })
      .from(organizationRole)
      .where(
        and(
          eq(organizationRole.organizationId, organizerId),
          eq(organizationRole.roleId, manager!.id),
          isNull(organizationRole.dateEnded),
        ),
      );
    const [links] = await transaction
      .select({ total: count() })
      .from(teamInvitation)
      .where(and(eq(teamInvitation.organizationId, organizerId), isOpen));
    if (members!.total + links!.total >= mostManagers)
      throw refusal(
        "teamLimit",
        `An organiser has at most ${mostManagers} event managers`,
      );
    const [added] = await transaction
      .insert(teamInvitation)
      .values({
        organizationId: organizerId,
        roleId: manager!.id,
        label,
        tokenHash: hashOf(code),
        invitedByUserId: userId,
        expires: linkDays,
      })
      .returning();
    await saveAuditEntry(transaction, {
      userId,
      organizerId,
      action: "OrganizationRole.invited",
      subjectId: added!.id,
    });
    return added!;
  });
  return { invitation: show(invitation, new Date()), code };
}

async function withdrawTeamInvitation(
  db: Db,
  caller: Caller,
  readableId: string,
): Promise<TeamInvitation> {
  const userId = await currentDashboardUser(db, caller);
  const notFound = refusal("notFound", "We can't find this link");
  const id = readId("TeamInvitation", readableId);
  if (!id) throw notFound;
  return db.transaction(async (transaction) => {
    const [found] = await transaction
      .select()
      .from(teamInvitation)
      .where(eq(teamInvitation.id, id))
      .for("update");
    await checkMayEditTeam(
      transaction,
      userId,
      found?.organizationId,
      notFound,
    );
    if (found!.invitationStatus === "accepted")
      throw refusal("linkUsed", "Someone has used this link already");
    if (found!.invitationStatus === "open")
      await transaction
        .update(teamInvitation)
        .set({ invitationStatus: "withdrawn" })
        .where(eq(teamInvitation.id, id));
    return show({ ...found!, invitationStatus: "withdrawn" }, new Date());
  });
}

async function acceptTeamInvitation(
  db: Db,
  caller: Caller,
  code: string,
): Promise<Organization> {
  const userId = await currentDashboardUser(db, caller);
  return db.transaction(async (transaction) => {
    // Two links of the same organiser at once must not add someone twice.
    const [account] = await transaction
      .select({ isShared: user.isShared })
      .from(user)
      .where(eq(user.id, userId))
      .for("update");
    if (account!.isShared)
      throw refusal("sharedAccount", "A demo account can't join a team");
    const [found] = await transaction
      .select()
      .from(teamInvitation)
      .where(eq(teamInvitation.tokenHash, hashOf(code)))
      .for("update");
    if (!found) throw linkExpired();
    const [organizer] = await transaction
      .select()
      .from(organization)
      .where(eq(organization.id, found.organizationId));
    const [current] = await transaction
      .select({ id: organizationRole.id })
      .from(organizationRole)
      .where(
        and(
          eq(organizationRole.userId, userId),
          eq(organizationRole.organizationId, found.organizationId),
          isNull(organizationRole.dateEnded),
        ),
      )
      .limit(1);
    const joined = { id: organizer!.id, name: organizer!.name };
    // A second press. Not after they were removed.
    if (found.acceptedByUserId === userId && current) return joined;
    const [open] = await transaction
      .select({ id: teamInvitation.id })
      .from(teamInvitation)
      .where(and(eq(teamInvitation.id, found.id), isOpen));
    if (!open || organizer!.organizationStatus === "suspended")
      throw linkExpired();
    if (current)
      throw refusal("alreadyMember", "You work for this organiser already");
    const [added] = await transaction
      .insert(organizationRole)
      .values({
        userId,
        organizationId: found.organizationId,
        roleId: found.roleId,
        kind: "organizer",
      })
      .returning({ id: organizationRole.id });
    await transaction
      .update(teamInvitation)
      .set({ invitationStatus: "accepted", acceptedByUserId: userId })
      .where(eq(teamInvitation.id, found.id));
    await saveAuditEntry(transaction, {
      userId,
      organizerId: found.organizationId,
      action: "OrganizationRole.joined",
      subjectId: added!.id,
    });
    return joined;
  });
}

const endRole = (db: Db, id: string) =>
  db
    .update(organizationRole)
    .set({ dateEnded: sql`now()` })
    .where(and(eq(organizationRole.id, id), isNull(organizationRole.dateEnded)))
    .returning({ id: organizationRole.id });

/** The roles of these members at this organiser, with their names, locked. */
const lockRoles = (db: Db, organizerId: string, where: ReturnType<typeof eq>) =>
  db
    .select({ id: organizationRole.id, roleName: role.name })
    .from(organizationRole)
    .innerJoin(role, eq(role.id, organizationRole.roleId))
    .where(
      and(
        eq(organizationRole.organizationId, organizerId),
        eq(organizationRole.kind, "organizer"),
        where,
      ),
    )
    .for("update", { of: organizationRole });

async function removeMember(
  db: Db,
  caller: Caller,
  input: { organizerId: string; memberId: string },
): Promise<OrganizerTeam> {
  const userId = await currentDashboardUser(db, caller);
  return db.transaction(async (transaction) => {
    const organizerId = await checkMayEditTeam(
      transaction,
      userId,
      readId("Organization", input.organizerId),
    );
    const memberId = readId("OrganizerMember", input.memberId);
    const [found] = memberId
      ? await lockRoles(
          transaction,
          organizerId,
          eq(organizationRole.id, memberId),
        )
      : [];
    if (!found) throw refusal("notFound", "We can't find this member");
    if (found.roleName === "owner")
      throw refusal("forbidden", "An owner can't be removed");
    if ((await endRole(transaction, found.id)).length > 0)
      await saveAuditEntry(transaction, {
        userId,
        organizerId,
        action: "OrganizationRole.removed",
        subjectId: found.id,
      });
    return findTeam(transaction, organizerId);
  });
}

async function leaveOrganizer(
  db: Db,
  caller: Caller,
  input: { organizerId: string },
): Promise<boolean> {
  const userId = await currentDashboardUser(db, caller);
  const organizerId = readId("Organization", input.organizerId);
  const notFound = refusal("notFound", "We can't find this organiser");
  if (!organizerId) throw notFound;
  return db.transaction(async (transaction) => {
    const roles = (
      await lockRoles(
        transaction,
        organizerId,
        and(
          eq(organizationRole.userId, userId),
          isNull(organizationRole.dateEnded),
        )!,
      )
    ).toSorted((a) => (a.roleName === "owner" ? -1 : 1));
    if (roles.length === 0) throw notFound;
    // Otherwise one visitor takes the demo away from the next.
    await checkNotShared(transaction, userId);
    if (roles[0]!.roleName === "owner")
      throw refusal("forbidden", "An owner can't leave");
    for (const { id } of roles)
      if ((await endRole(transaction, id)).length > 0)
        await saveAuditEntry(transaction, {
          userId,
          organizerId,
          action: "OrganizationRole.left",
          subjectId: id,
        });
    return true;
  });
}

export function teamChanges(
  db: Db,
): Pick<
  MutationResolvers,
  | "createTeamInvitation"
  | "withdrawTeamInvitation"
  | "acceptTeamInvitation"
  | "removeMember"
  | "leaveOrganizer"
> {
  return {
    createTeamInvitation: (_parent, { input }, caller) =>
      createTeamInvitation(db, caller, input),
    withdrawTeamInvitation: (_parent, { input }, caller) =>
      withdrawTeamInvitation(db, caller, input.teamInvitationId),
    acceptTeamInvitation: (_parent, { input }, caller) =>
      acceptTeamInvitation(db, caller, input.code),
    removeMember: (_parent, { input }, caller) =>
      removeMember(db, caller, input),
    leaveOrganizer: (_parent, { input }, caller) =>
      leaveOrganizer(db, caller, input),
  };
}
