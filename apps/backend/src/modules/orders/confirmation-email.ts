import { eq } from "drizzle-orm";
import type { Order } from "../../generated/graphql.ts";
import { writeId } from "../../ids.ts";
import { dayInWords, timeInWords } from "../../time.ts";
import { findMusicEvents } from "../catalog/index.ts";
import { makeLinkCode } from "../identity/index.ts";
import type { WriteEmail } from "../notifications/index.ts";
import { findOrders, hasId } from "./queries.ts";
import { order } from "./tables.ts";

const linkDays = 7;

/** The confirmation of a paid order, with a new link to it. */
export const writeConfirmation =
  (webUrl: string): WriteEmail =>
  async (transaction, orderId) => {
    const [found] = await transaction
      .select({ userId: order.customerId, musicEventId: order.musicEventId })
      .from(order)
      .where(eq(order.id, orderId));
    const [musicEvent] = found
      ? await findMusicEvents(transaction, [found.musicEventId])
      : [];
    if (!found || !musicEvent)
      throw new Error(`${writeId("Order", orderId)} or its concert is missing`);
    const { userId } = found;
    // You need it at the door, and shortly after.
    const expires = new Date(
      musicEvent.startDate.getTime() + linkDays * 86_400_000,
    );
    const code = await makeLinkCode(transaction, { userId, orderId, expires });
    const link = new URL(
      `/orders/${writeId("Order", orderId)}/open?code=${code}`,
      webUrl,
    ).href;

    return async (db) => {
      const [paid] = await findOrders(db, userId, {
        where: hasId(orderId),
        limit: 1,
      });
      return confirmationEmail(paid!, link);
    };
  };

/** The same words as HTML and as plain text. */
export function confirmationEmail(
  paid: Pick<
    Order,
    | "musicEvent"
    | "orderedItem"
    | "priceCurrency"
    | "ticketCount"
    | "totalInCents"
  >,
  link: string,
) {
  const { musicEvent: concert } = paid;
  const amount = (cents: number) =>
    new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: paid.priceCurrency,
    }).format(cents / 100);
  const isOn =
    concert.eventStatus === "scheduled" ||
    concert.eventStatus === "rescheduled";

  const tickets = `${paid.ticketCount} ${paid.ticketCount === 1 ? "ticket" : "tickets"}`;
  const got =
    paid.totalInCents === 0
      ? `You got ${tickets} as a gift.`
      : `You paid ${amount(paid.totalInCents)} for ${tickets}.`;
  const thanks = `${got}${isOn ? " Enjoy the concert." : ""}`;
  const where = `${concert.location.name}, ${concert.location.addressLocality}`;
  const about = `, ${when(concert)}, ${where}.${isOn && concert.doorTime ? ` Doors open at ${timeInWords(concert.location.timeZone, concert.doorTime)}.` : ""}`;
  const lines = paid.orderedItem.map(
    (item) =>
      `${item.orderQuantity} × ${item.name}, ${amount(item.orderQuantity * item.priceInCents)}`,
  );
  const warning =
    "Anyone with this link can see your tickets, so share it only with people you trust.";
  const demo =
    "This is a demo. The concert is made up, and no ticket was really sold.";

  return {
    // A line break could start another header in a real email.
    subject: `Your tickets for ${concert.name}`.replaceAll(/\s+/g, " "),
    text: [
      thanks,
      concert.name + about,
      lines.join("\n"),
      `Open your order: ${link}\n${warning}`,
      demo,
    ].join("\n\n"),
    // A mail app knows nothing of our design tokens, so the few styles are written out.
    html: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escaped(`Your tickets for ${concert.name}`)}</title></head>
<body style="margin:0 auto;padding:24px;max-width:560px;font:16px/1.5 system-ui,sans-serif;color:#1a1a1a;background:#ffffff;overflow-wrap:anywhere">
<p>${escaped(thanks)}</p>
<p><strong>${escaped(concert.name)}</strong>${escaped(about)}</p>
<p>${lines.map(escaped).join("<br>")}</p>
<p><a href="${escaped(link)}" target="_blank" rel="noopener noreferrer" style="color:#1a1a1a;font-weight:bold">Open your order</a><br>${escaped(warning)}</p>
<p>${escaped(demo)}</p>
</body>
</html>
`,
  };
}

function when({
  eventStatus,
  location,
  startDate,
}: Order["musicEvent"]): string {
  if (eventStatus === "cancelled") return "cancelled";
  // Its old date is no longer the date.
  if (eventStatus === "postponed")
    return "postponed to a date that isn't known yet";
  return `${dayInWords(location.timeZone, startDate)}, ${timeInWords(location.timeZone, startDate)}`;
}

/** So that a name can't become a piece of HTML (RFC-003, section 5). */
export const escaped = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
