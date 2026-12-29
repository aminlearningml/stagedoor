import { sql } from "drizzle-orm";
import {
  check,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`);

const moment = (name: string) =>
  timestamp(name, { withTimezone: true, precision: 3 });

/** Something that someone must hear, once. */
export const notification = pgTable(
  "Notification",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    recipientUserId: uuid("recipientUserId").notNull(),
    template: text("template", { enum: ["orderPaid"] }).notNull(),
    /** What it is about. For orderPaid, the order. */
    subjectId: uuid("subjectId").notNull(),
  },
  (table) => [
    unique("Notification_recipient_template_subject").on(
      table.recipientUserId,
      table.template,
      table.subjectId,
    ),
    check("Notification_template", sql`${table.template} in ('orderPaid')`),
  ],
);

/** One email, and what became of it. Step 6 of the roadmap sends it. */
export const message = pgTable(
  "Message",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    notificationId: uuid("notificationId")
      .notNull()
      .references(() => notification.id),
    channel: text("channel", { enum: ["email"] }).notNull(),
    toRecipient: text("toRecipient").notNull(),
    messageStatus: text("messageStatus", { enum: ["queued"] })
      .notNull()
      .default("queued"),
  },
  (table) => [
    unique("Message_notificationId_channel").on(
      table.notificationId,
      table.channel,
    ),
    check("Message_channel", sql`${table.channel} in ('email')`),
    check("Message_messageStatus", sql`${table.messageStatus} in ('queued')`),
  ],
);
