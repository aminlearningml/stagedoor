import type { Order } from "./orders.ts";

/** The request that still waits for an answer. An order has at most one. */
export const waitingRequest = ({
  refundRequests,
}: Pick<Order, "refundRequests">) =>
  refundRequests.find(
    (one) => one.requestStatus === "open" || one.requestStatus === "inReview",
  );

export interface ReturnableTicket {
  id: string;
  name: string;
  seat: { rowName: string; seatNumber: number } | null;
  position: number;
  /** What comes back for it: our fee stays, unless the concert changed (RFC-007, section 9). */
  amountInCents: number;
  feeInCents: number;
}

/** The tickets that a customer can still return, with what each one gives back. */
export const returnableTickets = ({
  orderedItem,
  refundOption,
  totalInCents,
}: Pick<
  Order,
  "orderedItem" | "refundOption" | "totalInCents"
>): ReturnableTicket[] => {
  if (refundOption === "none") return [];
  return orderedItem.flatMap((item) => {
    const paid =
      item.originalPriceInCents - item.discountInCents + item.feeInCents;
    const feeInCents = refundOption === "atOnce" ? 0 : item.feeInCents;
    return item.tickets
      .filter((ticket) => ticket.ticketStatus === "valid")
      .map((ticket) => ({
        id: ticket.id,
        name: item.name,
        seat: ticket.seat ?? null,
        position: ticket.position,
        amountInCents: totalInCents === 0 ? 0 : paid - feeInCents,
        feeInCents,
      }));
  });
};
