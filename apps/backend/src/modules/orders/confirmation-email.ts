import { eq } from "drizzle-orm";
import type { Order } from "../../generated/graphql.ts";
import { writeId } from "../../ids.ts";
import { textsIn, type Texts } from "../../texts/index.ts";
import { dayInWords, timeInWords } from "../../time.ts";
import { findMusicEvents } from "../catalog/index.ts";
import { findLanguage, makeLinkCode } from "../identity/index.ts";
import type { WriteEmail } from "../notifications/index.ts";
import { findOrders, hasId } from "./queries.ts";
import { order } from "./tables.ts";

const linkDays = 7;

/** The confirmation of a paid order, with a new link to it. */
export const writeConfirmation =
  (webUrl: string): WriteEmail =>
  async (transaction, orderId) => {
    const [found] = await transaction
      .select({
        userId: order.customerId,
        accountId: order.accountId,
        musicEventId: order.musicEventId,
      })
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
      // An order that is also in an account: the account says the language.
      const language = await findLanguage(db, found.accountId ?? userId);
      return confirmationEmail(paid!, link, textsIn(language));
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
  words: Texts,
) {
  const { musicEvent: concert } = paid;
  const amount = (cents: number) =>
    new Intl.NumberFormat(words.locale, {
      style: "currency",
      currency: paid.priceCurrency,
    }).format(cents / 100);
  const isOn =
    concert.eventStatus === "scheduled" ||
    concert.eventStatus === "rescheduled";

  const tickets = words.tickets(paid.ticketCount);
  const got =
    paid.totalInCents === 0
      ? words.gotAsGift(tickets)
      : words.youPaid(amount(paid.totalInCents), tickets);
  const thanks = `${got}${isOn ? ` ${words.enjoy}` : ""}`;
  const where = `${concert.location.name}, ${concert.location.addressLocality}`;
  const doors =
    isOn && concert.doorTime
      ? ` ${words.doorsOpen(timeInWords(words.locale, concert.location.timeZone, concert.doorTime))}`
      : "";
  const about = `, ${when(words, concert)}, ${where}.${doors}`;
  const lines = paid.orderedItem.map(
    (item) =>
      `${item.orderQuantity} × ${item.name}, ${amount(item.orderQuantity * item.priceInCents)}`,
  );
  const subject = words.confirmationSubject(concert.name);

  return {
    // A line break could start another header in a real email.
    subject: subject.replaceAll(/\s+/g, " "),
    text: [
      thanks,
      concert.name + about,
      lines.join("\n"),
      `${words.openOrder}: ${link}\n${words.linkWarning}`,
      words.demo,
    ].join("\n\n"),
    // A mail app knows nothing of our design tokens, so the few styles are written out.
    html: `<!doctype html>
<html lang="${words.language}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escaped(subject)}</title></head>
<body style="margin:0 auto;padding:24px;max-width:560px;font:16px/1.5 system-ui,sans-serif;color:#1a1a1a;background:#ffffff;overflow-wrap:anywhere">
<p>${escaped(thanks)}</p>
<p><strong>${escaped(concert.name)}</strong>${escaped(about)}</p>
<p>${lines.map(escaped).join("<br>")}</p>
<p><a href="${escaped(link)}" target="_blank" rel="noopener noreferrer" style="color:#1a1a1a;font-weight:bold">${escaped(words.openOrder)}</a><br>${escaped(words.linkWarning)}</p>
<p>${escaped(words.demo)}</p>
</body>
</html>
`,
  };
}

function when(
  words: Texts,
  { eventStatus, location, startDate }: Order["musicEvent"],
): string {
  if (eventStatus === "cancelled") return words.cancelled;
  // Its old date is no longer the date.
  if (eventStatus === "postponed") return words.postponedToUnknown;
  return `${dayInWords(words.locale, location.timeZone, startDate)}, ${timeInWords(words.locale, location.timeZone, startDate)}`;
}

/** So that a name can't become a piece of HTML (RFC-003, section 5). */
export const escaped = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
