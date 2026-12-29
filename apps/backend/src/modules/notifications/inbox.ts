import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import type { Db } from "../../database.ts";
import type { EmailProvider } from "../../email-simulator.ts";
import type { Message, QueryResolvers } from "../../generated/graphql.ts";
import { readId } from "../../ids.ts";
import { currentCustomer } from "../identity/index.ts";
import { emailIdOf } from "./send.ts";
import { message, notification } from "./tables.ts";

const mostShown = 20;
/** Some of the newest can still be on their way, and we only hear that from the provider. */
const mostAsked = 2 * mostShown;

/**
 * The demo inbox: only the emails of this session, and never those of an address (RFC-003). An
 * account never gets one for a new password here: those go to the guest who signed up (RFC-005).
 */
export function inboxQueries(
  db: Db,
  provider: EmailProvider,
): Pick<QueryResolvers, "message" | "messages"> {
  async function find(userId: string, where?: SQL): Promise<Message[]> {
    const rows = await db
      .select({ id: message.id, sendNumber: message.sendNumber })
      .from(message)
      .innerJoin(notification, eq(notification.id, message.notificationId))
      .where(
        and(
          eq(notification.recipientUserId, userId),
          inArray(message.messageStatus, ["sent", "delivered"]),
          where,
        ),
      )
      .orderBy(desc(message.dateSent), desc(message.id))
      .limit(mostAsked);
    const emails = await provider.findDelivered(
      rows.map((row) => emailIdOf(row.id, row.sendNumber)),
    );
    return rows
      .flatMap((row) => {
        const email = emails.find(
          (one) => one.id === emailIdOf(row.id, row.sendNumber),
        );
        return email
          ? [
              {
                id: row.id,
                toRecipient: email.to,
                subject: email.subject,
                html: email.html,
                text: email.text,
                dateReceived: new Date(email.dateDelivered),
              },
            ]
          : [];
      })
      .toSorted((one, other) => +other.dateReceived - +one.dateReceived);
  }

  return {
    async messages(_parent, _input, caller) {
      return (await find((await currentCustomer(db, caller)).id)).slice(
        0,
        mostShown,
      );
    },

    // Null both for a wrong ID and for the email of someone else: they look the same.
    async message(_parent, { id }, caller) {
      const { id: userId } = await currentCustomer(db, caller);
      const uuid = readId("Message", id);
      if (!uuid) return null;
      const [found] = await find(userId, eq(message.id, uuid));
      return found ?? null;
    },
  };
}
