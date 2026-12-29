import { OrderSummary } from "../../../components/order-summary.tsx";
import { RowList } from "../../../components/row-list.tsx";
import { Status } from "../../../components/status.tsx";
import { formatPrice } from "../../../lib/format.ts";
import type { LinkedOrder, Order } from "../../../lib/orders.ts";

// What the page of an order shows in both cases: for the guest, and for someone with the link.

export function Tickets({
  orderedItem,
}: Pick<Order | LinkedOrder, "orderedItem">) {
  return (
    <section aria-label="Your tickets">
      <RowList
        rows={orderedItem.flatMap((item) =>
          item.tickets.map((ticket) => ({
            id: ticket.id,
            label: item.name,
            value: `${ticket.position} of ${item.orderQuantity}`,
          })),
        )}
      />
    </section>
  );
}

export function RefundRow({
  refund,
}: {
  refund: NonNullable<LinkedOrder["refund"]>;
}) {
  return (
    <RowList
      rows={[
        {
          label: `Refund of ${formatPrice(refund.amountInCents, refund.priceCurrency)}`,
          value:
            refund.refundStatus === "complete" ? (
              <Status tone="good">Sent back</Status>
            ) : (
              <Status tone="warning">On its way</Status>
            ),
        },
      ]}
    />
  );
}

export function Summary({
  orderedItem,
  priceCurrency,
  totalInCents,
}: Pick<
  Order | LinkedOrder,
  "orderedItem" | "priceCurrency" | "totalInCents"
>) {
  return (
    <OrderSummary
      lines={orderedItem.map((item) => ({
        ticketType: item.name,
        quantity: item.orderQuantity,
        price: formatPrice(
          item.orderQuantity * item.priceInCents,
          priceCurrency,
        ),
      }))}
      total={formatPrice(totalInCents, priceCurrency)}
    />
  );
}
