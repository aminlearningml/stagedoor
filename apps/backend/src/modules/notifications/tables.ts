import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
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
    template: text("template", {
      enum: [
        "orderPaid",
        "passwordReset",
        "musicEventCancelled",
        "musicEventPostponed",
        "musicEventMoved",
        "refundDecided",
        "ticketShared",
        "giftRefunded",
      ],
    }).notNull(),
    /** What it is about. For orderPaid the order, for passwordReset the request. */
    subjectId: uuid("subjectId").notNull(),
    /** For an email about a change of a concert: that change. */
    causeId: uuid("causeId"),
  },
  (table) => [
    unique("Notification_recipient_template_subject_cause")
      .on(table.recipientUserId, table.template, table.subjectId, table.causeId)
      // Two empty causes are the same.
      .nullsNotDistinct(),
    check(
      "Notification_template",
      sql`${table.template} in ('orderPaid', 'passwordReset', 'musicEventCancelled', 'musicEventPostponed', 'musicEventMoved', 'refundDecided', 'ticketShared', 'giftRefunded')`,
    ),
  ],
);

/** The first time, and 3 times again (RFC-003). */
export const mostSends = 4;

/** One email, and what became of it. */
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
    messageStatus: text("messageStatus", {
      enum: ["queued", "sending", "sent", "delivered", "bounced", "failed"],
    })
      .notNull()
      .default("queued"),
    /** 1, and one more each time the guest sends it again. Part of its ID at the provider. */
    sendNumber: integer("sendNumber").notNull().default(1),
    /** How often we tried with this sendNumber. */
    attempts: integer("attempts").notNull().default(0),
    /** Also while it is being sent: then it is the time at which we think that the worker stopped. */
    nextAttemptDate: moment("nextAttemptDate").defaultNow(),
    /** When the provider accepted it. */
    dateSent: moment("dateSent"),
  },
  (table) => [
    unique("Message_notificationId_channel").on(
      table.notificationId,
      table.channel,
    ),
    check("Message_channel", sql`${table.channel} in ('email')`),
    check(
      "Message_messageStatus",
      sql`${table.messageStatus} in ('queued', 'sending', 'sent', 'delivered', 'bounced', 'failed')`,
    ),
    check("Message_sendNumber", sql`${table.sendNumber} between 1 and 4`),
    check("Message_attempts", sql`${table.attempts} between 0 and 8`),
    check(
      "Message_nextAttemptDate",
      sql`(${table.messageStatus} in ('queued', 'sending')) = (${table.nextAttemptDate} is not null)`,
    ),
    check(
      "Message_dateSent",
      sql`(${table.messageStatus} in ('sent', 'delivered', 'bounced')) = (${table.dateSent} is not null)`,
    ),
    // For the job of every minute. Only what still has to be sent is in it.
    index("Message_nextAttemptDate_due")
      .on(table.nextAttemptDate)
      .where(sql`${table.nextAttemptDate} is not null`),
  ],
);

/** Each attempt to send a message, and each report of the provider. Rows never change. */
export const messageHistory = pgTable(
  "MessageHistory",
  {
    id: id(),
    dateCreated: moment("dateCreated").notNull().defaultNow(),
    messageId: uuid("messageId")
      .notNull()
      .references(() => message.id),
    sendNumber: integer("sendNumber").notNull(),
    kind: text("kind", {
      enum: ["attempted", "accepted", "delivered", "bounced", "failed"],
    }).notNull(),
    /** The provider's own ID of its report, so the same one counts once. */
    providerEventId: text("providerEventId").unique(
      "MessageHistory_providerEventId",
    ),
  },
  (table) => [
    index("MessageHistory_messageId").on(table.messageId),
    check(
      "MessageHistory_kind",
      sql`${table.kind} in ('attempted', 'accepted', 'delivered', 'bounced', 'failed')`,
    ),
    check(
      "MessageHistory_providerEventId_kind",
      sql`(${table.kind} in ('delivered', 'bounced')) = (${table.providerEventId} is not null)`,
    ),
  ],
);
