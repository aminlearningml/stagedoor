import type { ReactNode } from "react";
import { ItemCard, ItemCards } from "../../../components/item-card.tsx";
import {
  OrderSummary,
  type OrderLine,
} from "../../../components/order-summary.tsx";
import { RowList } from "../../../components/row-list.tsx";
import { Status } from "../../../components/status.tsx";
import { seatWords } from "../../../lib/order-words.ts";
import type { LinkedOrder, Order } from "../../../lib/orders.ts";
import type { Words } from "../../../lib/texts/index.ts";

// What the page of an order shows in both cases: for the customer, and for someone with the link.

type AnyOrder = Order | LinkedOrder;
type Ticket = AnyOrder["orderedItem"][number]["tickets"][number];

/** When and where. A postponed concert has no date. */
export function whenAndWhere(
  t: Words,
  { eventStatus, startDate, location }: AnyOrder["musicEvent"],
): string {
  const where = `${location.name}, ${location.addressLocality}`;
  return eventStatus === "postponed"
    ? `${t.concerts.newDateToCome}. ${where}`
    : `${t.moment(startDate, location.timeZone)}. ${where}`;
}

export function Tickets({
  t,
  orderedItem,
  askedIds = new Set(),
  friends = new Map(),
  renderAction,
}: Pick<AnyOrder, "orderedItem"> & {
  t: Words;
  /** The tickets in a request that still waits. */
  askedIds?: ReadonlySet<string>;
  /** For whom the customer made the link of a ticket, by the ID of the ticket. */
  friends?: ReadonlyMap<string, string>;
  /** What someone can do with a ticket that is still theirs. */
  renderAction?: (ticket: Ticket) => ReactNode;
}) {
  const atTheEnd = (ticket: Ticket): ReactNode => {
    if (ticket.ticketStatus === "cancelled")
      return <Status tone="quiet">{t.order.ticketReturned}</Status>;
    if (ticket.ticketStatus === "shared")
      return (
        <Status tone="quiet">
          {t.order.ticketShared(friends.get(ticket.id))}
        </Status>
      );
    if (askedIds.has(ticket.id))
      return <Status tone="warning">{t.order.ticketAsked}</Status>;
    return renderAction?.(ticket);
  };
  return (
    <ItemCards label={t.order.ticketsLabel}>
      {orderedItem.flatMap((item) =>
        item.tickets.map((ticket) => (
          <ItemCard
            key={ticket.id}
            name={item.name}
            detail={
              ticket.seat
                ? t.seats.seat(ticket.seat.rowName, ticket.seat.seatNumber)
                : t.order.position(ticket.position, item.orderQuantity)
            }
          >
            {atTheEnd(ticket)}
          </ItemCard>
        )),
      )}
    </ItemCards>
  );
}

export function Refunds({
  t,
  refunds,
}: {
  t: Words;
  refunds: LinkedOrder["refunds"];
}) {
  if (refunds.length === 0) return null;
  return (
    <RowList
      rows={refunds.map((refund) => ({
        id: refund.id,
        label: t.order.refundOf(
          t.price(refund.amountInCents, refund.priceCurrency),
        ),
        value:
          refund.refundStatus === "complete" ? (
            <Status tone="good">{t.order.sentBack}</Status>
          ) : (
            <Status tone="warning">{t.order.onItsWay}</Status>
          ),
      }))}
    />
  );
}

export function Summary({
  t,
  orderedItem,
  priceCurrency,
  totalInCents,
  discountCode,
}: Pick<AnyOrder, "orderedItem" | "priceCurrency" | "totalInCents"> & {
  t: Words;
  discountCode?: string | null | undefined;
}) {
  const price = (cents: number) => t.price(cents, priceCurrency);
  const sum = (field: "discountInCents" | "feeInCents") =>
    orderedItem.reduce(
      (total, item) => total + item.orderQuantity * item[field],
      0,
    );
  const discount = sum("discountInCents");
  const fee = sum("feeInCents");
  const lines: OrderLine[] = [
    ...orderedItem.map((item) => ({
      label: `${item.orderQuantity} × ${item.name}`,
      detail: seatWords(t, item.seats),
      price: price(item.orderQuantity * item.originalPriceInCents),
    })),
    ...(discount > 0
      ? [{ label: discountCode ?? t.order.discount, price: price(-discount) }]
      : []),
    ...(fee > 0 ? [{ label: t.order.fee, price: price(fee) }] : []),
  ];
  return (
    <OrderSummary
      lines={lines}
      totalLabel={t.order.total}
      total={price(totalInCents)}
    />
  );
}

/** What changed about the concert since the order. Null when the order's own news says it. */
export function changeWords(
  t: Words,
  {
    lastChange,
    musicEvent,
    totalInCents,
  }: Pick<AnyOrder, "lastChange" | "musicEvent" | "totalInCents">,
): string[] {
  if (!lastChange) return [];
  const { kind, previousStartDate, previousLocation, refundDeadlineDate } =
    lastChange;
  const { timeZone, name } = musicEvent.location;
  // Who got a gift paid nothing, so nothing comes back to them.
  const isFree = totalInCents === 0;
  // What the organiser changes and what the visitor does are both shown on the venue's clock.
  const until = refundDeadlineDate
    ? [
        (isFree ? t.change.returnBeforeFree : t.change.returnBefore)(
          t.moment(refundDeadlineDate, timeZone),
        ),
      ]
    : [];
  switch (kind) {
    case "postponed":
      return [isFree ? t.change.postponedFree : t.change.postponed];
    case "rescheduled":
      return [
        t.change.rescheduled(
          previousStartDate ? t.moment(previousStartDate, timeZone) : undefined,
          t.moment(musicEvent.startDate, timeZone),
        ),
        ...until,
      ];
    case "placeChanged":
      return [t.change.placeChanged(previousLocation?.name, name), ...until];
    default:
      // cancelled: the order is cancelled too, and says so.
      return [];
  }
}
