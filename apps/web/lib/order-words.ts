import type { Label } from "./concert-words.ts";
import type { Order, OrderPage } from "./orders.ts";
import type { Words } from "./texts/index.ts";

const tones: Record<Order["orderStatus"], Label["tone"]> = {
  paymentDue: "warning",
  paid: "good",
  expired: "quiet",
  cancelled: "quiet",
};

/** The label of an order in the list (RFC-002). */
export function orderLabel(
  t: Words,
  {
    orderStatus,
    payment,
    musicEvent,
  }: Pick<OrderPage["orders"][number], "orderStatus" | "payment"> & {
    musicEvent: { eventStatus: string };
  },
): Label {
  const { labels } = t.order;
  if (orderStatus === "paymentDue" && payment?.paymentStatus === "open")
    return { tone: "warning", words: labels.checking };
  if (orderStatus === "cancelled" && musicEvent.eventStatus === "cancelled")
    return { tone: "quiet", words: labels.concertCancelled };
  // Paid once, so the tickets went back later.
  if (orderStatus === "cancelled" && payment?.paymentStatus === "complete")
    return { tone: "quiet", words: labels.returned };
  return { tone: tones[orderStatus], words: labels[orderStatus] };
}

/** Such as "Row B, seats 11 and 12". Null for a standing place. */
export function seatWords(
  t: Words,
  seats: { rowName: string; seatNumber: number }[],
): string | null {
  const rows = new Map<string, number[]>();
  for (const { rowName, seatNumber } of seats)
    rows.set(rowName, [...(rows.get(rowName) ?? []), seatNumber]);
  if (rows.size === 0) return null;
  return [...rows]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([row, numbers]) =>
      t.seats.seatsInRow(
        row,
        numbers.toSorted((a, b) => a - b),
      ),
    )
    .join(". ");
}
