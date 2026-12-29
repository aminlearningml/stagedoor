import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { Status } from "../../../components/status.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { orderLabel } from "../../../lib/order-words.ts";
import type { LinkedOrder } from "../../../lib/orders.ts";
import { RefundRow, Summary, Tickets } from "./order-content.tsx";

/** What someone sees who only has the link from the email. There is nothing to change here. */
export function LinkedOrderPage({ order }: { order: LinkedOrder | null }) {
  if (!order)
    return (
      <PageFrame title="Your order">
        <Message>
          <p>
            This link doesn&apos;t work any more. Open your order in the browser
            you ordered with, or use the newest email.
          </p>
        </Message>
      </PageFrame>
    );
  const label = orderLabel({ ...order, payment: null });
  return (
    <PageFrame title="Your order">
      <h2>{order.musicEvent.name}</h2>
      <p>
        <Status tone={label.tone}>{label.words}</Status>
      </p>
      <Message>
        <p>
          You opened this order with the link from the email. Here you can only
          look at it.
        </p>
      </Message>
      {order.orderStatus === "paid" && (
        <Tickets orderedItem={order.orderedItem} />
      )}
      {order.refund && <RefundRow refund={order.refund} />}
      <Summary {...order} />
      <TextLink href={`/concerts/${order.musicEvent.id}`}>
        Go to the concert
      </TextLink>
    </PageFrame>
  );
}
