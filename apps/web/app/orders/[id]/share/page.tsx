import { notFound } from "next/navigation";
import { Message } from "../../../../components/message.tsx";
import { NeedsScript } from "../../../../components/needs-script.tsx";
import { PageFrame } from "../../../../components/page-frame.tsx";
import { TextLink } from "../../../../components/text-link.tsx";
import { findOrder } from "../../../../lib/orders.ts";
import { words } from "../../../../lib/words.ts";
import { ShareTicket } from "./share-ticket.tsx";

// Asked on every visit, and never kept.
export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).share.title,
});

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SharePage({ params, searchParams }: Props) {
  const t = await words();
  const { id } = await params;
  const { ticket: ticketId } = await searchParams;
  const order = await load(id);
  if (order === null) notFound();
  if (order === "unavailable")
    return (
      <PageFrame title={t.share.title}>
        <Message>
          <p>{t.order.unavailable}</p>
        </Message>
      </PageFrame>
    );
  const item = order.orderedItem.find((one) =>
    one.tickets.some((ticket) => ticket.id === ticketId),
  );
  const ticket = item?.tickets.find((one) => one.id === ticketId);
  if (!item || !ticket) notFound();
  const which = ticket.seat
    ? t.seats.seat(ticket.seat.rowName, ticket.seat.seatNumber)
    : t.order.position(ticket.position, item.orderQuantity);
  return (
    <PageFrame
      title={t.share.title}
      above={<TextLink href={`/orders/${order.id}`}>{t.share.back}</TextLink>}
    >
      <p>
        <strong>{order.musicEvent.name}</strong>
        <br />
        {item.name}, {which}
      </p>
      <NeedsScript
        otherwise={
          <Message>
            <p>{t.common.needsScript}</p>
          </Message>
        }
      >
        <ShareTicket
          key={ticket.id}
          ticket={ticket}
          price={t.price(
            item.originalPriceInCents - item.discountInCents + item.feeInCents,
            order.priceCurrency,
          )}
        />
      </NeedsScript>
    </PageFrame>
  );
}

async function load(id: string) {
  try {
    return await findOrder(id);
  } catch {
    return "unavailable" as const;
  }
}
