// The emails about a changed concert and about a refund (RFC-006, section 10).
import { eq } from "drizzle-orm";
import type { Order } from "../../generated/graphql.ts";
import { writeId } from "../../ids.ts";
import { dayInWords, timeInWords } from "../../time.ts";
import { findMusicEvents } from "../catalog/index.ts";
import { makeLinkCode } from "../identity/index.ts";
import type { WriteEmail } from "../notifications/index.ts";
import { escaped } from "./confirmation-email.ts";
import { findOrders, hasId } from "./queries.ts";
import { order, refundRequest } from "./tables.ts";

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
      .select({ userId: order.customerId, musicEventId: order.musicEventId })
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
      return orderEmail(current!, link, {
        template,
        requestId: subjectId,
        wasAccepted: request?.dateAccepted != null,
      });
    };
  };

/** The same words as HTML and as plain text. */
export function orderEmail(
  current: Order,
  link: string,
  {
    template,
    requestId,
    wasAccepted,
  }: {
    template: string;
    requestId?: string;
    /** Whether the organiser said yes before Stagedoor said no. */
    wasAccepted?: boolean;
  },
) {
  const { musicEvent: concert } = current;
  const { timeZone } = concert.location;
  const amount = (cents: number) =>
    new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: current.priceCurrency,
    }).format(cents / 100);
  const when = (moment: Date) =>
    `${dayInWords(timeZone, moment)}, ${timeInWords(timeZone, moment)}`;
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
    subject = `Cancelled: ${concert.name}`;
    paragraphs = [
      `${concert.name} is cancelled.`,
      // Nothing yet, when this was saved for an earlier change.
      ...(isGift
        ? []
        : [
            back > 0
              ? `You get ${amount(back)} back. You don't have to do anything.`
              : "Your money comes back. You don't have to do anything.",
          ]),
    ];
  } else if (now === "musicEventPostponed") {
    subject = `Postponed: ${concert.name}`;
    paragraphs = [
      `${concert.name} is postponed. There is no new date yet.`,
      isGift
        ? "Your tickets stay valid. You can also return them."
        : "Your tickets stay valid. You can also return them, and get your money back.",
    ];
  } else if (now === "musicEventMoved") {
    const isNewDate = change?.kind === "rescheduled";
    subject = `${isNewDate ? "New date" : "New venue"}: ${concert.name}`;
    const place = `${concert.location.name}, ${concert.location.addressLocality}`;
    paragraphs = [
      isNewDate
        ? `${concert.name} has a new date: ${when(concert.startDate)}.${change?.previousStartDate ? ` It was ${when(change.previousStartDate)}.` : ""}`
        : `${concert.name} has a new venue.`,
      change?.previousLocation
        ? `It is now at ${place}, and no longer at ${change.previousLocation.name}.`
        : `The venue: ${place}.`,
      "Your tickets stay valid.",
      ...(change?.refundDeadlineDate && !isGift
        ? [
            `Can't come? Return them before ${when(change.refundDeadlineDate)}, and get your money back at once.`,
          ]
        : []),
    ];
  } else {
    const request = current.refundRequests.find((one) => one.id === requestId);
    if (!request) throw new Error("This order has no such request");
    subject = `Your refund: ${concert.name}`;
    const tickets = request.tickets.map((ticket) => {
      const item = current.orderedItem.find((line) =>
        line.tickets.some((one) => one.id === ticket.id),
      )!;
      return ticket.seat
        ? `${item.name}, row ${ticket.seat.rowName}, seat ${ticket.seat.seatNumber}`
        : item.name;
    });
    paragraphs =
      request.requestStatus === "approved"
        ? [
            isGift
              ? "You returned:"
              : `You get ${amount(request.amountInCents)} back for:`,
            tickets.join("; "),
          ]
        : [
            `${wasAccepted ? "Stagedoor" : "The organiser"} declined your request for:`,
            tickets.join("; "),
            `Why: ${request.declineReason}`,
            "Your tickets stay valid.",
          ];
  }

  const warning =
    "Anyone with this link can see your tickets, so share it only with people you trust.";
  const demo =
    "This is a demo. The concert is made up, and no ticket was really sold.";
  return {
    // A line break could start another header in a real email.
    subject: subject.replaceAll(/\s+/g, " "),
    text: [...paragraphs, `Open your order: ${link}\n${warning}`, demo].join(
      "\n\n",
    ),
    // A mail app knows nothing of our design tokens, so the few styles are written out.
    html: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escaped(subject)}</title></head>
<body style="margin:0 auto;padding:24px;max-width:560px;font:16px/1.5 system-ui,sans-serif;color:#1a1a1a;background:#ffffff;overflow-wrap:anywhere">
${paragraphs.map((one) => `<p>${escaped(one)}</p>`).join("\n")}
<p><a href="${escaped(link)}" target="_blank" rel="noopener noreferrer" style="color:#1a1a1a;font-weight:bold">Open your order</a><br>${escaped(warning)}</p>
<p>${escaped(demo)}</p>
</body>
</html>
`,
  };
}
