import { and, eq, sql, type SQL } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`);

const moment = (name: string) =>
  timestamp(name, { withTimezone: true, precision: 3 });

/** Where a role counts: at an organiser, or for the whole platform (ADR-003). */
const roleKinds = ["organizer", "platform"] as const;

export const organization = pgTable(
  "Organization",
  {
    id: id(),
    kind: text("kind", { enum: roleKinds }).notNull().default("organizer"),
    name: text("name").notNull(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    /** Only our demo organisers: their concerts are on the front page and in search. */
    isListed: boolean("isListed").notNull().default(false),
    organizationStatus: text("organizationStatus", {
      enum: ["active", "suspended"],
    })
      .notNull()
      .default("active"),
  },
  (table) => [
    check(
      "Organization_organizationStatus",
      sql`${table.organizationStatus} in ('active', 'suspended')`,
    ),
    check(
      "Organization_isListed",
      sql`${table.kind} = 'organizer' or not ${table.isListed}`,
    ),
    uniqueIndex("Organization_platform")
      .on(table.kind)
      .where(sql`${table.kind} = 'platform'`),
    // Catalog asks for the blocked ones at every list of concerts.
    index("Organization_suspended")
      .on(table.id)
      .where(sql`${table.organizationStatus} = 'suspended'`),
    // Only so that OrganizationRole can refer to both.
    unique("Organization_id_kind").on(table.id, table.kind),
    check("Organization_kind", sql`${table.kind} in ('organizer', 'platform')`),
  ],
);

/**
 * Anyone who uses Stagedoor. A guest is a user without a password, and a registered user is an
 * account (ADR-003, RFC-005).
 */
export const user = pgTable(
  "User",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    kind: text("kind", { enum: ["guest", "registered"] }).notNull(),
    /** Of a registered user. A guest has none. */
    name: text("name"),
    /** Made up. For a guest only there once they have paid or tried to (RFC-002). */
    email: text("email"),
    /** A demo account that every visitor may use. */
    isShared: boolean("isShared").notNull().default(false),
    /** For the emails. A guest and an account each choose their own (RFC-007, section 12). */
    language: text("language").notNull().default("en"),
    userStatus: text("userStatus", { enum: ["active", "disabled"] })
      .notNull()
      .default("active"),
    /** Of a guest: the account that this browser knows (RFC-005). */
    accountUserId: uuid("accountUserId"),
    /** Of an account: the guest whose inbox gets the email for a new password. */
    inboxUserId: uuid("inboxUserId"),
  },
  (table) => [
    // A guest may type any address, also that of a registered user.
    uniqueIndex("User_registered_email")
      .on(sql`lower(${table.email})`)
      .where(sql`${table.kind} = 'registered'`),
    check(
      "User_userStatus",
      sql`${table.userStatus} in ('active', 'disabled')`,
    ),
    check(
      "User_accountUserId",
      sql`${table.accountUserId} is null or ${table.kind} = 'guest'`,
    ),
    check(
      "User_inboxUserId",
      sql`${table.inboxUserId} is null or (${table.kind} = 'registered' and not ${table.isShared})`,
    ),
    check("User_kind", sql`${table.kind} in ('guest', 'registered')`),
    check(
      "User_registered",
      sql`${table.kind} <> 'registered' or (${table.name} is not null and ${table.email} is not null)`,
    ),
  ],
);

/** In capitals or not, just as the index compares them. */
export const isRegisteredEmail = (email: SQL) =>
  and(eq(user.kind, "registered"), sql`lower(${user.email}) = lower(${email})`);

export const session = pgTable("Session", {
  id: id(),
  dateCreated: moment("dateCreated").notNull().defaultNow(),
  userId: uuid("userId")
    .notNull()
    .references(() => user.id),
  /** Never the token itself: whoever reads this table can't use the session. */
  tokenHash: text("tokenHash").notNull().unique("Session_tokenHash"),
  expires: moment("expires").notNull(),
  dateRevoked: moment("dateRevoked"),
});

/** What a registered user proves who they are with. */
export const credential = pgTable(
  "Credential",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    userId: uuid("userId")
      .notNull()
      .references(() => user.id),
    kind: text("kind", { enum: ["password"] }).notNull(),
    /** With the settings and the salt that made it (passwords.ts). */
    secretHash: text("secretHash").notNull(),
    dateEnded: moment("dateEnded"),
    /** Wrong passwords since the last right one, or since a quiet period. */
    failedAttempts: integer("failedAttempts").notNull().default(0),
    dateLastFailed: moment("dateLastFailed"),
    blockedUntil: moment("blockedUntil"),
  },
  (table) => [
    check("Credential_failedAttempts", sql`${table.failedAttempts} >= 0`),
    uniqueIndex("Credential_userId_kind")
      .on(table.userId, table.kind)
      .where(sql`${table.dateEnded} is null`),
    check("Credential_kind", sql`${table.kind} in ('password')`),
  ],
);

/** A code that works once, such as the one for a new password. */
export const oneTimeToken = pgTable(
  "OneTimeToken",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    userId: uuid("userId")
      .notNull()
      .references(() => user.id),
    purpose: text("purpose", { enum: ["resetPassword"] }).notNull(),
    /** Never the code itself. Empty until the email with the code is written. */
    tokenHash: text("tokenHash").unique("OneTimeToken_tokenHash"),
    expires: moment("expires"),
    /** Also set when a newer code, or a new password, ends this one. */
    dateUsed: moment("dateUsed"),
  },
  (table) => [
    index("OneTimeToken_userId").on(table.userId),
    check("OneTimeToken_purpose", sql`${table.purpose} in ('resetPassword')`),
  ],
);

/** The rows of Role, Permission and RolePermission come with a migration. */
export const role = pgTable(
  "Role",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    name: text("name").notNull().unique("Role_name"),
    kind: text("kind", { enum: roleKinds }).notNull(),
  },
  (table) => [
    unique("Role_id_kind").on(table.id, table.kind),
    check("Role_kind", sql`${table.kind} in ('organizer', 'platform')`),
  ],
);

export const permission = pgTable("Permission", {
  id: id(),
  dateCreated: moment("dateCreated").notNull().defaultNow(),
  name: text("name").notNull().unique("Permission_name"),
});

export const rolePermission = pgTable(
  "RolePermission",
  {
    roleId: uuid("roleId")
      .notNull()
      .references(() => role.id),
    permissionId: uuid("permissionId")
      .notNull()
      .references(() => permission.id),
  },
  (table) => [primaryKey({ columns: [table.roleId, table.permissionId] })],
);

/** What a user may do, and where. */
export const organizationRole = pgTable(
  "OrganizationRole",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    userId: uuid("userId")
      .notNull()
      .references(() => user.id),
    organizationId: uuid("organizationId").notNull(),
    roleId: uuid("roleId").notNull(),
    /** That of the organisation and of the role, which must be the same. */
    kind: text("kind", { enum: roleKinds }).notNull(),
    dateEnded: moment("dateEnded"),
  },
  (table) => [
    foreignKey({
      name: "OrganizationRole_organization",
      columns: [table.organizationId, table.kind],
      foreignColumns: [organization.id, organization.kind],
    }),
    foreignKey({
      name: "OrganizationRole_role",
      columns: [table.roleId, table.kind],
      foreignColumns: [role.id, role.kind],
    }),
    uniqueIndex("OrganizationRole_current")
      .on(table.userId, table.organizationId, table.roleId)
      .where(sql`${table.dateEnded} is null`),
  ],
);

/** The link in an email. It gives the right to look at one order, and nothing else (RFC-003). */
export const guestAccessToken = pgTable(
  "GuestAccessToken",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    userId: uuid("userId")
      .notNull()
      .references(() => user.id),
    orderId: uuid("orderId").notNull(),
    /** Never the code itself, as with a session. */
    tokenHash: text("tokenHash").notNull().unique("GuestAccessToken_tokenHash"),
    expires: moment("expires").notNull(),
    dateRevoked: moment("dateRevoked"),
  },
  (table) => [index("GuestAccessToken_orderId").on(table.orderId)],
);

/** Who changed what at an organiser (ADR-003). It never holds a password, a token or an address. */
export const auditEntry = pgTable(
  "AuditEntry",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    actorKind: text("actorKind", { enum: ["user"] }).notNull(),
    actorUserId: uuid("actorUserId")
      .notNull()
      .references(() => user.id),
    /** Empty for what happens to an account. */
    organizationId: uuid("organizationId").references(() => organization.id),
    /** Why an admin blocked or unblocked. */
    reason: text("reason"),
    /** The table, a dot, and what happened, such as MusicEvent.published. */
    action: text("action").notNull(),
    subjectKind: text("subjectKind", {
      enum: [
        "MusicEvent",
        "Offer",
        "User",
        "Organization",
        "RefundRequest",
        "PlatformSettings",
        "FeePromotion",
        "PayoutAccount",
        "DiscountCode",
        "TicketInvitation",
        "OrganizationRole",
      ],
    }).notNull(),
    /** No foreign key: the entry stays when its subject is deleted. */
    subjectId: uuid("subjectId").notNull(),
  },
  (table) => [
    check("AuditEntry_actorKind", sql`${table.actorKind} in ('user')`),
    check(
      "AuditEntry_subjectKind",
      sql`${table.subjectKind} in ('MusicEvent', 'Offer', 'User', 'Organization', 'RefundRequest', 'PlatformSettings', 'FeePromotion', 'PayoutAccount', 'DiscountCode', 'TicketInvitation', 'OrganizationRole')`,
    ),
  ],
);

/** A link that makes who opens it an event manager (RFC-007, section 11). */
export const teamInvitation = pgTable(
  "TeamInvitation",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    organizationId: uuid("organizationId")
      .notNull()
      .references(() => organization.id),
    roleId: uuid("roleId")
      .notNull()
      .references(() => role.id),
    /** A note for the owner, such as "Joris". */
    label: text("label").notNull(),
    /** Never the code itself. */
    tokenHash: text("tokenHash").notNull().unique("TeamInvitation_tokenHash"),
    invitedByUserId: uuid("invitedByUserId")
      .notNull()
      .references(() => user.id),
    acceptedByUserId: uuid("acceptedByUserId").references(() => user.id),
    invitationStatus: text("invitationStatus", {
      enum: ["open", "accepted", "withdrawn"],
    })
      .notNull()
      .default("open"),
    expires: moment("expires").notNull(),
  },
  (table) => [
    index("TeamInvitation_organizationId").on(table.organizationId),
    check(
      "TeamInvitation_invitationStatus",
      sql`${table.invitationStatus} in ('open', 'accepted', 'withdrawn')`,
    ),
    check(
      "TeamInvitation_acceptedByUserId",
      sql`(${table.invitationStatus} = 'accepted') = (${table.acceptedByUserId} is not null)`,
    ),
  ],
);
