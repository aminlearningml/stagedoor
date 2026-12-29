import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ButtonLink } from "../../../components/button.tsx";
import { LinkRow } from "../../../components/link-row.tsx";
import { LocalTime } from "../../../components/local-time.tsx";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { Status } from "../../../components/status.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { linkCode } from "../../../lib/order-link.ts";
import { orderLabel } from "../../../lib/order-words.ts";
import {
  findLinkedOrder,
  findOrder,
  type LinkedOrder,
  type Order,
} from "../../../lib/orders.ts";
import { waitingRequest } from "../../../lib/refund-words.ts";
import { findAccount } from "../../../lib/session.ts";
import type { Words } from "../../../lib/texts/index.ts";
import { words } from "../../../lib/words.ts";
import { KeepFresh } from "../../keep-fresh.tsx";
import { Confirmation } from "./confirmation.tsx";
import { LetGo } from "./let-go.tsx";
import { LinkedOrderPage } from "./linked-order-page.tsx";
import {
  changeWords,
  Refunds,
  Summary,
  Tickets,
  whenAndWhere,
} from "./order-content.tsx";
import { Pay } from "./pay.tsx";
import { Requests } from "./requests.tsx";

// An order is asked on every visit, and never kept.
export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).order.title,
});

type Props = { params: Promise<{ id: string }> };

export default async function OrderPage({ params }: Props) {
  const t = await words();
  const found = await load((await params).id);
  if (found === null) notFound();
  if (found === "unavailable") {
    return (
      <PageFrame title={t.order.title}>
        <KeepFresh />
        <Message>
          <p>{t.order.unavailable}</p>
        </Message>
      </PageFrame>
    );
  }
  if ("linked" in found) return <LinkedOrderPage t={t} order={found.linked} />;
  const { order, accountEmail } = found;
  const { musicEvent } = order;
  const label = orderLabel(t, order);
  const refunds = order.payment?.refunds ?? [];
  // Until we know what happened to the payment, there is nothing to press.
  const isChecking = order.payment?.paymentStatus === "open";
  const isRefunding = refunds.some((one) => one.refundStatus !== "complete");
  const isHeld = order.orderStatus === "paymentDue";
  const waiting = waitingRequest(order);
  const canReturn = order.refundOption !== "none";
  const own = new Map(
    order.orderedItem.flatMap((item) =>
      item.tickets.map((ticket) => [ticket.id, ticket]),
    ),
  );
  // A friend can take the ticket at any moment.
  const hasOpenLink = [...own.values()].some(
    (one) => one.ticketStatus === "valid" && one.invitation,
  );
  return (
    <PageFrame
      title={musicEvent.name}
      above={
        <p>
          <Status tone={label.tone}>{label.words}</Status>
        </p>
      }
    >
      <p>{whenAndWhere(t, musicEvent)}</p>
      {/* Read aloud when it changes, because the page updates itself. */}
      <div aria-live="polite">
        <Message>
          {news(t, order)}
          {order.orderStatus === "paid" &&
            changeWords(t, order).map((sentence) => (
              <p key={sentence}>{sentence}</p>
            ))}
        </Message>
      </div>
      {order.orderStatus === "paid" && (
        <Tickets
          t={t}
          orderedItem={order.orderedItem}
          askedIds={new Set(waiting?.tickets.map((ticket) => ticket.id))}
          friends={
            new Map(
              [...own.values()].flatMap(({ id, invitation }) =>
                invitation ? [[id, invitation.label]] : [],
              ),
            )
          }
          renderAction={(ticket) => (
            <LinkRow>
              <ShareLink
                t={t}
                orderId={order.id}
                ticket={own.get(ticket.id)!}
              />
              {/* The backend refuses it while a friend is paying. */}
              {canReturn &&
                own.get(ticket.id)!.invitation?.invitationStatus !==
                  "accepted" && (
                  <TextLink
                    href={`/orders/${order.id}/return?ticket=${ticket.id}`}
                  >
                    {t.refund.returnOne}
                  </TextLink>
                )}
            </LinkRow>
          )}
        />
      )}
      {canReturn && order.refundOption === "atOnce" && (
        <ButtonLink variant="secondary" href={`/orders/${order.id}/return`}>
          {t.refund.returnTickets}
        </ButtonLink>
      )}
      <Requests
        requests={order.refundRequests}
        organizerName={musicEvent.organizer.name}
      />
      {order.confirmation && (
        <Confirmation
          t={t}
          orderId={order.id}
          confirmation={order.confirmation}
          isAccount={accountEmail !== null}
        />
      )}
      <Refunds t={t} refunds={refunds} />
      {!isHeld && <h2>{t.order.payment}</h2>}
      <Summary t={t} {...order} />
      {(isHeld || isChecking || isRefunding || waiting || hasOpenLink) && (
        <KeepFresh everySeconds={isChecking ? 5 : 20} />
      )}
      {isHeld && (
        <NeedsScript
          otherwise={
            <Message>
              <p>{t.order.needsScript}</p>
            </Message>
          }
        >
          {!isChecking && (
            <Pay
              orderId={order.id}
              // Made up, and the same after a refresh.
              suggestedName={`guest-${order.id.slice(-4)}`}
              accountEmail={accountEmail}
              total={t.price(order.totalInCents, order.priceCurrency)}
            />
          )}
          <LetGo orderId={order.id} isChecking={isChecking} />
        </NeedsScript>
      )}
      <TextLink href={`/concerts/${musicEvent.id}`}>
        {t.order.toConcert}
      </TextLink>
    </PageFrame>
  );
}

/** To send a ticket to a friend, or to look at the link that it has. */
function ShareLink({
  t,
  orderId,
  ticket: { id, invitation, isShareable },
}: {
  t: Words;
  orderId: string;
  ticket: Order["orderedItem"][number]["tickets"][number];
}) {
  if (!invitation && !isShareable) return null;
  return (
    <TextLink href={`/orders/${orderId}/share?ticket=${id}`}>
      {!invitation
        ? t.share.send
        : invitation.invitationStatus === "open"
          ? t.share.linkFor(invitation.label)
          : t.share.isPaying(invitation.label)}
    </TextLink>
  );
}

// The words of RFC-002, and of RFC-006 for tickets that went back.
function news(t: Words, order: Order): ReactNode {
  const paymentStatus = order.payment?.paymentStatus;
  if (order.orderStatus === "paid") {
    const tickets = order.orderedItem.flatMap((item) => item.tickets);
    const isGone =
      tickets.length > 0 &&
      tickets.every((ticket) => ticket.ticketStatus !== "valid");
    return <p>{isGone ? t.order.allShared : t.order.enjoy}</p>;
  }
  if (order.orderStatus === "cancelled") {
    // Also for a held order: the concert ended it, or the visitor did before that.
    if (order.musicEvent.eventStatus === "cancelled")
      return (
        <>
          <p>
            {!hadTickets(order) && paymentStatus !== "complete"
              ? t.order.concertGone
              : order.totalInCents === 0
                ? t.order.concertCancelledFree
                : hasShared(order)
                  ? t.order.concertCancelledShared
                  : t.order.concertCancelled}
          </p>
          {paymentStatus === "open" && <p>{t.order.maybeCharged}</p>}
        </>
      );
    if (hasShared(order)) return <p>{t.order.returnedShared}</p>;
    return <p>{hadTickets(order) ? t.order.returned : t.order.letGo}</p>;
  }
  if (order.orderStatus === "expired") {
    if (paymentStatus === "complete") return <p>{t.order.tooLate}</p>;
    return (
      <>
        <p>{t.order.backOnSale}</p>
        {paymentStatus === "open" && <p>{t.order.maybeCharged}</p>}
      </>
    );
  }
  if (paymentStatus === "open") return <p>{t.order.checking}</p>;
  return (
    <>
      {/* Declined, or it never arrived: nothing was paid in both cases. */}
      {paymentStatus && <p>{t.order.declined}</p>}
      <p>
        {order.isLate ? (
          t.order.late
        ) : (
          <>
            {t.order.heldUntil} <LocalTime moment={order.expires} />.{" "}
            {t.order.payToKeep}
          </>
        )}
      </p>
    </>
  );
}

/** Tickets exist only after the payment, so this order was paid once. */
const hadTickets = (order: Order): boolean =>
  order.orderedItem.some((item) => item.tickets.length > 0);

/** A friend got a ticket of this order. It also says so after that friend returned it. */
const hasShared = (order: Order): boolean =>
  order.orderedItem.some((item) =>
    item.tickets.some((ticket) => ticket.ticketStatus === "shared"),
  );

/** Null when there is nothing to show, and "linked" for someone who only has the link. */
async function load(
  id: string,
): Promise<
  | { order: Order; accountEmail: string | null }
  | { linked: LinkedOrder | null }
  | "unavailable"
  | null
> {
  try {
    const order = await findOrder(id);
    if (order) {
      const account = await findAccount();
      return {
        order,
        // A shared demo account buys nothing: then the guest of this browser is the customer.
        accountEmail: account && !account.isShared ? account.email : null,
      };
    }
    const code = await linkCode();
    return code ? { linked: await findLinkedOrder(id, code) } : null;
  } catch {
    return "unavailable";
  }
}
