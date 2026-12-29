import type { OrderPage } from "./orders.ts";
import type { Words } from "./texts/index.ts";

type ListedOrder = OrderPage["orders"][number];

const hasEnded = ({ orderStatus }: ListedOrder): boolean =>
  orderStatus === "expired" || orderStatus === "cancelled";

/**
 * The orders of each concert together. The concert with the newest order comes first. Within
 * a concert, orders that have ended come last, so they never hide tickets that count.
 */
export function groupByConcert(orders: ListedOrder[]): ListedOrder[][] {
  const groups = new Map<string, ListedOrder[]>();
  for (const order of orders) {
    const { id } = order.musicEvent;
    groups.set(id, [...(groups.get(id) ?? []), order]);
  }
  return [...groups.values()].map((group) =>
    group.toSorted((a, b) => Number(hasEnded(a)) - Number(hasEnded(b))),
  );
}

/**
 * Such as "5 tickets paid, 2 tickets held", for a concert with several orders that count. One
 * order says it itself.
 */
export function concertTotal(
  t: Words,
  group: ListedOrder[],
): string | undefined {
  if (group.filter((order) => !hasEnded(order)).length < 2) return undefined;
  const parts = (
    [
      ["paid", t.orders.paid],
      ["paymentDue", t.orders.held],
    ] as const
  ).flatMap(([status, say]) => {
    const count = group
      .filter((order) => order.orderStatus === status)
      .reduce((total, order) => total + order.ticketCount, 0);
    return count > 0 ? [say(count)] : [];
  });
  return parts.join(", ");
}
