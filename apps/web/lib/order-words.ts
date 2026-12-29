import type { Label } from "./concert-words.ts";
import type { Order } from "./orders.ts";

/** The label of an order in the list (RFC-002). */
const labels: Record<Order["orderStatus"], Label> = {
  paymentDue: { tone: "warning", words: "Held, not paid yet" },
  paid: { tone: "good", words: "Paid" },
  expired: { tone: "quiet", words: "Expired" },
  cancelled: { tone: "quiet", words: "Let go" },
};

export const orderLabel = (orderStatus: Order["orderStatus"]): Label =>
  labels[orderStatus];

/** Such as "1 ticket" or "3 tickets". */
export const ticketCount = (count: number): string =>
  `${count} ${count === 1 ? "ticket" : "tickets"}`;
