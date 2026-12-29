import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`);

const moment = (name: string) =>
  timestamp(name, { withTimezone: true, precision: 3 });

export const organization = pgTable("Organization", {
  id: id(),
  name: text("name").notNull(),
});

/** Anyone who uses Stagedoor. A guest is a user without a password (ADR-003). */
export const user = pgTable(
  "User",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    kind: text("kind", { enum: ["guest"] }).notNull(),
    /** Made up, and only there once a guest has paid or tried to (RFC-002). */
    email: text("email"),
  },
  (table) => [check("User_kind", sql`${table.kind} in ('guest')`)],
);

export const session = pgTable("Session", {
  id: id(),
  dateCreated: moment("dateCreated").notNull().defaultNow(),
  userId: uuid("userId")
    .notNull()
    .references(() => user.id),
  /** Never the token itself: whoever reads this table can't use the session. */
  tokenHash: text("tokenHash").notNull().unique("Session_tokenHash"),
  expires: moment("expires").notNull(),
});
