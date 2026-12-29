// The emails to a customer about a ticket that they gave to a friend (RFC-007, section 11).
import { eq } from "drizzle-orm";
import type { Db } from "../../database.ts";
import { textsIn } from "../../texts/index.ts";
import { findMusicEvents } from "../catalog/index.ts";
import { findTicketPlaces } from "../inventory/index.ts";
import { findLanguage, makeLinkCode } from "../identity/index.ts";
import type { WriteEmail } from "../notifications/index.ts";
import { writeId } from "../../ids.ts";
import { layout } from "./order-emails.ts";
import { order, payment, refund, ticketInvitation } from "./tables.ts";

const day = 86_400_000;

/** For ticketShared the subject is the link, and for giftRefunded the refund. */
async function findOrderOf(db: Db, subjectId: string, template: string) {
  if (template === "giftRefunded") {
    const [found] = await db
      .select({ order, amountInCents: refund.amountInCents })
      .from(refund)
      .innerJoin(payment, eq(refund.paymentId, payment.id))
      .innerJoin(order, eq(payment.orderId, order.id))
      .where(eq(refund.id, subjectId));
    return found;
  }
  const [link] = await db
    .select()
    .from(ticketInvitation)
    .where(eq(ticketInvitation.id, subjectId));
  if (!link) return undefined;
  const [place] = await findTicketPlaces(db, [link.ticketId!]);
  const [found] = await db
    .select()
    .from(order)
    .where(eq(order.id, place!.orderId));
  // What the friend paid goes back to them in full.
  const [friend] = await db
    .select({ totalInCents: order.totalInCents })
    .from(order)
    .where(eq(order.id, link.orderId!));
  return found && { order: found, amountInCents: friend!.totalInCents };
}

export const writeShareEmail =
  (webUrl: string): WriteEmail =>
  async (transaction, subjectId, template) => {
    const found = await findOrderOf(transaction, subjectId, template);
    const [concert] = found
      ? await findMusicEvents(transaction, [found.order.musicEventId])
      : [];
    if (!found || !concert)
      throw new Error(`The order of ${template} ${subjectId} is missing`);
    const { customerId: userId, id: orderId, accountId } = found.order;
    const code = await makeLinkCode(transaction, {
      userId,
      orderId,
      expires: new Date(
        Math.max(concert.startDate.getTime(), Date.now()) + 7 * day,
      ),
    });
    const link = new URL(
      `/orders/${writeId("Order", orderId)}/open?code=${code}`,
      webUrl,
    ).href;

    return async (db) => {
      const words = textsIn(await findLanguage(db, accountId ?? userId));
      const amount = new Intl.NumberFormat(words.locale, {
        style: "currency",
        currency: found.order.priceCurrency,
      }).format(found.amountInCents / 100);
      return template === "giftRefunded"
        ? layout(
            words,
            words.refundSubject(concert.name),
            [words.giftReturned(amount)],
            link,
          )
        : layout(
            words,
            words.sharedSubject(concert.name),
            [
              words.friendHasTicket(concert.name),
              ...(found.amountInCents > 0 ? [words.friendPaid(amount)] : []),
            ],
            link,
          );
    };
  };
