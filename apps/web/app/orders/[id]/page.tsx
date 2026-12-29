import { notFound } from "next/navigation";
import { LocalTime } from "../../../components/local-time.tsx";
import { Message } from "../../../components/message.tsx";
import { OrderSummary } from "../../../components/order-summary.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { Status } from "../../../components/status.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { formatPrice } from "../../../lib/format.ts";
import { orderLabel } from "../../../lib/order-words.ts";
import { findOrder, type Order } from "../../../lib/orders.ts";
import { KeepFresh } from "./keep-fresh.tsx";
import { LetGo } from "./let-go.tsx";

// An order is asked on every visit, and never kept.
export const dynamic = "force-dynamic";

export const metadata = { title: "Your order" };

type Props = { params: Promise<{ id: string }> };

export default async function OrderPage({ params }: Props) {
  const order = await load((await params).id);
  if (order === null) notFound();
  if (order === "unavailable") {
    return (
      <PageFrame title="Your order">
        <KeepFresh />
        <Message>
          <p>We can&apos;t show your order right now. Try again in a minute.</p>
        </Message>
      </PageFrame>
    );
  }
  const { musicEvent, orderedItem, priceCurrency } = order;
  const label = orderLabel(order.orderStatus);
  const isHeld = order.orderStatus === "paymentDue";
  return (
    <PageFrame title="Your order">
      <h2>{musicEvent.name}</h2>
      <p>
        <Status tone={label.tone}>{label.words}</Status>
      </p>
      <Message>
        <p>{news(order)}</p>
      </Message>
      <OrderSummary
        lines={orderedItem.map((item) => ({
          ticketType: item.name,
          quantity: item.orderQuantity,
          price: formatPrice(
            item.orderQuantity * item.priceInCents,
            priceCurrency,
          ),
        }))}
        total={formatPrice(order.totalInCents, priceCurrency)}
      />
      {isHeld && (
        <>
          <KeepFresh />
          <LetGo orderId={order.id} />
        </>
      )}
      <TextLink href={`/concerts/${musicEvent.id}`}>Go to the concert</TextLink>
    </PageFrame>
  );
}

// The words of RFC-002. Paying comes in step 5, so until then we say that it isn't there yet.
function news({ orderStatus, isLate, expires }: Order) {
  if (orderStatus === "paid") return "You paid for these tickets.";
  if (orderStatus === "cancelled") return "You let these tickets go.";
  if (orderStatus === "expired")
    return "Your tickets are back on sale, because they weren't paid in time.";
  if (isLate)
    return "Your time is up. These tickets can go back on sale at any moment.";
  return (
    <>
      Your tickets are held until <LocalTime moment={expires} />. You can&apos;t
      pay in this demo yet, so they go back on sale after that.
    </>
  );
}

async function load(id: string) {
  try {
    return await findOrder(id);
  } catch {
    return "unavailable" as const;
  }
}
