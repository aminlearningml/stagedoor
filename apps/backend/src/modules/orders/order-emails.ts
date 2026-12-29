// The emails about a changed concert and about a refund (RFC-006, section 10).
import { eq } from "drizzle-orm";
import type { Order } from "../../generated/graphql.ts";
import { writeId } from "../../ids.ts";
import { textsIn, type Texts } from "../../texts/index.ts";
import { dayInWords, timeInWords } from "../../time.ts";
import { findMusicEvents } from "../catalog/index.ts";
import { findLanguage, makeLinkCode } from "../identity/index.ts";
import type { WriteEmail } from "../notifications/index.ts";
import { escaped } from "./confirmation-email.ts";
import { findOrders, hasId } from "./queries.ts";
import { order, refundRequest } from "./tables.ts";
import { hasValidGifts } from "./transfers.ts";

const day = 86_400_000;

export const writeOrderEmail =
  (webUrl: string): WriteEmail =>
  async (transaction, subjectId, template) => {
    // For a refund the subject is the request, and otherwise the order.
    const isRefund = template === "refundDecided";
    const [request] = isRefund
      ? await transaction
          .select()
          .from(refundRequest)
          .where(eq(refundRequest.id, subjectId))
      : [];
    const orderId = request?.orderId ?? subjectId;
    const [found] = await transaction
      .select({
        userId: order.customerId,
        accountId: order.accountId,
        musicEventId: order.musicEventId,
      })
      .from(order)
      .where(eq(order.id, orderId));
    const [concert] = found
      ? await findMusicEvents(transaction, [found.musicEventId])
      : [];
    if (!found || !concert || (isRefund && !request))
      throw new Error(`${writeId("Order", orderId)} or its concert is missing`);
    const { userId } = found;
    const expires =
      concert.eventStatus === "cancelled"
        ? new Date(Date.now() + 30 * day)
        : concert.eventStatus === "postponed"
          ? new Date(Date.now() + 90 * day)
          : // A late decision can come long after the start: the link must still work.
            new Date(
              Math.max(concert.startDate.getTime(), Date.now()) + 7 * day,
            );
    const code = await makeLinkCode(transaction, { userId, orderId, expires });
    const link = new URL(
      `/orders/${writeId("Order", orderId)}/open?code=${code}`,
      webUrl,
    ).href;

    return async (db) => {
      const [current] = await findOrders(db, userId, {
        where: hasId(orderId),
        limit: 1,
      });
      // An order that is also in an account: the account says the language.
      const language = await findLanguage(db, found.accountId ?? userId);
      return orderEmail(current!, link, {
        words: textsIn(language),
        template,
        requestId: subjectId,
        mayGrow: await hasValidGifts(db, orderId),
        wasAccepted: request?.dateAccepted != null,
      });
    };
  };

/** The same words as HTML and as plain text. */
export function orderEmail(
  current: Order,
  link: string,
  {
    words,
    template,
    requestId,
    wasAccepted,
    mayGrow,
  }: {
    words: Texts;
    template: string;
    requestId?: string;
    /** Whether the organiser said yes before Stagedoor said no. */
    wasAccepted?: boolean;
    /** A gift of this order is still to be refunded, so we name no amount yet. */
    mayGrow?: boolean;
  },
) {
  const { musicEvent: concert } = current;
  const { timeZone } = concert.location;
  const amount = (cents: number) =>
    new Intl.NumberFormat(words.locale, {
      style: "currency",
      currency: current.priceCurrency,
    }).format(cents / 100);
  const when = (moment: Date) =>
    `${dayInWords(words.locale, timeZone, moment)}, ${timeInWords(words.locale, timeZone, moment)}`;
  const change = concert.lastChange;
  // A gift: nothing was paid, so no email speaks of money.
  const isGift = current.totalInCents === 0;

  // Written with the facts of now: the concert may have changed again since it was saved.
  const now =
    template === "refundDecided"
      ? template
      : concert.eventStatus === "cancelled"
        ? "musicEventCancelled"
        : concert.eventStatus === "postponed"
          ? "musicEventPostponed"
          : "musicEventMoved";

  let subject: string;
  let paragraphs: string[];
  if (now === "musicEventCancelled") {
    // Its own refunds: what went back before stays apart.
    const back = (current.payment?.refunds ?? [])
      .filter((one) => one.reason === "eventCancelled")
      .reduce((sum, one) => sum + one.amountInCents, 0);
    subject = words.cancelledSubject(concert.name);
    paragraphs = [
      words.isCancelled(concert.name),
      // Nothing yet, when this was saved for an earlier change.
      ...(isGift
        ? []
        : [
            back > 0 && !mayGrow
              ? words.moneyBack(amount(back))
              : words.moneyComesBack,
          ]),
    ];
  } else if (now === "musicEventPostponed") {
    subject = words.postponedSubject(concert.name);
    paragraphs = [
      words.isPostponed(concert.name),
      isGift ? words.stayValidOrReturn : words.stayValidOrMoneyBack,
    ];
  } else if (now === "musicEventMoved") {
    const isNewDate = change?.kind === "rescheduled";
    subject = isNewDate
      ? words.newDateSubject(concert.name)
      : words.newVenueSubject(concert.name);
    const place = `${concert.location.name}, ${concert.location.addressLocality}`;
    paragraphs = [
      isNewDate
        ? `${words.hasNewDate(concert.name, when(concert.startDate))}${change?.previousStartDate ? ` ${words.dateWas(when(change.previousStartDate))}` : ""}`
        : words.hasNewVenue(concert.name),
      change?.previousLocation
        ? words.noLongerAt(place, change.previousLocation.name)
        : words.theVenue(place),
      words.stayValid,
      ...(change?.refundDeadlineDate && !isGift
        ? [words.returnBefore(when(change.refundDeadlineDate))]
        : []),
    ];
  } else {
    const request = current.refundRequests.find((one) => one.id === requestId);
    if (!request) throw new Error("This order has no such request");
    subject = words.refundSubject(concert.name);
    const tickets = request.tickets.map((ticket) => {
      const item = current.orderedItem.find((line) =>
        line.tickets.some((one) => one.id === ticket.id),
      )!;
      return ticket.seat
        ? words.seat(item.name, ticket.seat.rowName, ticket.seat.seatNumber)
        : item.name;
    });
    paragraphs =
      request.requestStatus === "approved"
        ? [
            isGift
              ? words.youReturned
              : words.moneyBackFor(amount(request.amountInCents)),
            tickets.join("; "),
          ]
        : [
            wasAccepted ? words.stagedoorDeclined : words.organizerDeclined,
            tickets.join("; "),
            words.why(request.declineReason!),
            words.stayValid,
          ];
  }

  return layout(words, subject, paragraphs, link);
}

/** The same words as HTML and as plain text, with a link to the order. */
export function layout(
  words: Texts,
  subject: string,
  paragraphs: string[],
  link: string,
) {
  return {
    // A line break could start another header in a real email.
    subject: subject.replaceAll(/\s+/g, " "),
    text: [
      ...paragraphs,
      `${words.openOrder}: ${link}\n${words.linkWarning}`,
      words.demo,
    ].join("\n\n"),
    // A mail app knows nothing of our design tokens, so the few styles are written out.
    html: `<!doctype html>
<html lang="${words.language}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escaped(subject)}</title></head>
<body style="margin:0 auto;padding:24px;max-width:560px;font:16px/1.5 system-ui,sans-serif;color:#1a1a1a;background:#ffffff;overflow-wrap:anywhere">
${paragraphs.map((one) => `<p>${escaped(one)}</p>`).join("\n")}
<p><a href="${escaped(link)}" target="_blank" rel="noopener noreferrer" style="color:#1a1a1a;font-weight:bold">${escaped(words.openOrder)}</a><br>${escaped(words.linkWarning)}</p>
<p>${escaped(words.demo)}</p>
</body>
</html>
`,
  };
}
