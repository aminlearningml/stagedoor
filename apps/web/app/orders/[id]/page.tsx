import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { LocalTime } from "../../../components/local-time.tsx";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { Status } from "../../../components/status.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { formatPrice } from "../../../lib/format.ts";
import { orderLabel } from "../../../lib/order-words.ts";
import { linkCode } from "../../../lib/order-link.ts";
import { findLinkedOrder, findOrder, type Order } from "../../../lib/orders.ts";
import { Confirmation } from "./confirmation.tsx";
import { KeepFresh } from "../../keep-fresh.tsx";
import { LetGo } from "./let-go.tsx";
import { LinkedOrderPage } from "./linked-order-page.tsx";
import { RefundRow, Summary, Tickets } from "./order-content.tsx";
import { Pay } from "./pay.tsx";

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
  if ("linked" in order) return <LinkedOrderPage order={order.linked} />;
  const { musicEvent, priceCurrency } = order;
  const label = orderLabel(order);
  const refund = order.payment?.refund;
  // Until we know what happened to the payment, there is nothing to press.
  const isChecking = order.payment?.paymentStatus === "open";
  const isRefunding = refund != null && refund.refundStatus !== "complete";
  const isHeld = order.orderStatus === "paymentDue";
  const total = formatPrice(order.totalInCents, priceCurrency);
  return (
    <PageFrame title="Your order">
      <h2>{musicEvent.name}</h2>
      <p>
        <Status tone={label.tone}>{label.words}</Status>
      </p>
      {/* Read aloud when it changes, because the page updates itself. */}
      <div aria-live="polite">
        <Message>{news(order)}</Message>
      </div>
      {order.orderStatus === "paid" && (
        <Tickets orderedItem={order.orderedItem} />
      )}
      {order.confirmation && (
        <Confirmation orderId={order.id} confirmation={order.confirmation} />
      )}
      {refund && <RefundRow refund={refund} />}
      <Summary {...order} />
      {(isHeld || isChecking || isRefunding) && (
        <KeepFresh everySeconds={isChecking ? 5 : 20} />
      )}
      {isHeld && (
        <NeedsScript
          otherwise={
            <Message>
              <p>Turn on JavaScript to pay, or to let these tickets go.</p>
            </Message>
          }
        >
          {!isChecking && (
            <Pay
              orderId={order.id}
              // Made up, and the same after a refresh.
              suggestedName={`guest-${order.id.slice(-4)}`}
              total={total}
            />
          )}
          <LetGo orderId={order.id} isChecking={isChecking} />
        </NeedsScript>
      )}
      <TextLink href={`/concerts/${musicEvent.id}`}>Go to the concert</TextLink>
    </PageFrame>
  );
}

// The words of RFC-002.
function news(order: Order): ReactNode {
  const paymentStatus = order.payment?.paymentStatus;
  if (order.orderStatus === "paid")
    return <p>These tickets are yours. Enjoy the concert.</p>;
  if (order.orderStatus === "cancelled")
    return <p>You let these tickets go.</p>;
  if (order.orderStatus === "expired") {
    if (paymentStatus === "complete")
      return <p>Your payment came too late. You get the full amount back.</p>;
    return (
      <>
        <p>
          Your tickets are back on sale, because they weren&apos;t paid in time.
        </p>
        {paymentStatus === "open" && (
          <p>
            We&apos;re still checking your payment. If you were charged, you get
            the full amount back.
          </p>
        )}
      </>
    );
  }
  if (paymentStatus === "open")
    return (
      <p>
        We&apos;re checking your payment. You won&apos;t be charged twice. This
        takes about two minutes at most, and this page updates itself.
      </p>
    );
  return (
    <>
      {/* Declined, or it never arrived: nothing was paid in both cases. */}
      {paymentStatus && (
        <p>
          Your payment didn&apos;t go through. You haven&apos;t been charged.
          Try again.
        </p>
      )}
      <p>
        {order.isLate ? (
          "Your time is up. These tickets can go back on sale at any moment."
        ) : (
          <>
            Your tickets are held until <LocalTime moment={order.expires} />.
            Pay to keep them.
          </>
        )}
      </p>
    </>
  );
}

/** Null when there is nothing to show, and "linked" for someone who only has the link. */
async function load(id: string) {
  try {
    const order = await findOrder(id);
    const code = order ? undefined : await linkCode();
    return code ? { linked: await findLinkedOrder(id, code) } : order;
  } catch {
    return "unavailable" as const;
  }
}
