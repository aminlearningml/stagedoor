import { Message } from "../../../components/message.tsx";
import { PageFrame } from "../../../components/page-frame.tsx";
import { Status } from "../../../components/status.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { orderLabel } from "../../../lib/order-words.ts";
import type { LinkedOrder } from "../../../lib/orders.ts";
import type { Words } from "../../../lib/texts/index.ts";
import {
  changeWords,
  Refunds,
  Summary,
  Tickets,
  whenAndWhere,
} from "./order-content.tsx";

/** What someone sees who only has the link from the email. There is nothing to change here. */
export function LinkedOrderPage({
  t,
  order,
}: {
  t: Words;
  order: LinkedOrder | null;
}) {
  if (!order)
    return (
      <PageFrame title={t.order.title}>
        <Message>
          <p>{t.order.linkDead}</p>
        </Message>
      </PageFrame>
    );
  const label = orderLabel(t, { ...order, payment: null });
  return (
    <PageFrame title={order.musicEvent.name}>
      <p>
        <Status tone={label.tone}>{label.words}</Status>
      </p>
      <p>{whenAndWhere(t, order.musicEvent)}</p>
      <Message>
        <p>{t.order.onlyLook}</p>
        {changeWords(t, order).map((sentence) => (
          <p key={sentence}>{sentence}</p>
        ))}
      </Message>
      {order.orderStatus === "paid" && (
        <Tickets t={t} orderedItem={order.orderedItem} />
      )}
      <Refunds t={t} refunds={order.refunds} />
      <Summary t={t} {...order} />
      <TextLink href={`/concerts/${order.musicEvent.id}`}>
        {t.order.toConcert}
      </TextLink>
    </PageFrame>
  );
}
