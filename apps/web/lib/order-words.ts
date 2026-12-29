import type { Label } from "./concert-words.ts";
import type { Order, OrderPage } from "./orders.ts";

/** The label of an order in the list (RFC-002). */
const labels: Record<Order["orderStatus"], Label> = {
  paymentDue: { tone: "warning", words: "Held, not paid yet" },
  paid: { tone: "good", words: "Paid" },
  expired: { tone: "quiet", words: "Expired" },
  cancelled: { tone: "quiet", words: "Let go" },
};

export const orderLabel = (
  order: Pick<OrderPage["orders"][number], "orderStatus" | "payment">,
): Label =>
  order.orderStatus === "paymentDue" && order.payment?.paymentStatus === "open"
    ? { tone: "warning", words: "Checking your payment" }
    : labels[order.orderStatus];

/** Such as "1 ticket" or "3 tickets". */
export const ticketCount = (count: number): string =>
  `${count} ${count === 1 ? "ticket" : "tickets"}`;
