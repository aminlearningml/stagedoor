import { ConcertList, ConcertRow } from "../../components/concert-row.tsx";
import { Message } from "../../components/message.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { Status } from "../../components/status.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { formatDay, formatPrice } from "../../lib/format.ts";
import { orderLabel, ticketCount } from "../../lib/order-words.ts";
import { findOrders, type OrderPage } from "../../lib/orders.ts";

// Asked on every visit, and never kept.
export const dynamic = "force-dynamic";

export const metadata = { title: "My orders" };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function OrdersPage({ searchParams }: Props) {
  const { after } = await searchParams;
  return (
    <PageFrame title="My orders">
      {await list(typeof after === "string" ? after : undefined)}
      <TextLink href="/">All concerts</TextLink>
    </PageFrame>
  );
}

async function list(after: string | undefined) {
  let page: OrderPage;
  try {
    page = await findOrders(after);
  } catch {
    return say("We can't show your orders right now. Try again in a minute.");
  }
  if (page.orders.length === 0) {
    return say(
      after
        ? "There are no more orders."
        : "You have no orders. We show them for 7 days, in the browser you ordered with.",
    );
  }
  return (
    <>
      <ConcertList>
        {page.orders.map((order) => (
          <Row key={order.id} order={order} />
        ))}
      </ConcertList>
      {page.nextCursor && (
        <TextLink
          href={`/orders?${new URLSearchParams({ after: page.nextCursor })}`}
        >
          Older orders
        </TextLink>
      )}
    </>
  );
}

const say = (words: string) => (
  <Message>
    <p>{words}</p>
  </Message>
);

function Row({ order }: { order: OrderPage["orders"][number] }) {
  const { musicEvent } = order;
  const label = orderLabel(order.orderStatus);
  // The old date of a postponed concert is no longer its date.
  const date =
    musicEvent.eventStatus === "postponed"
      ? []
      : [formatDay(musicEvent.startDate, musicEvent.location.timeZone)];
  return (
    <ConcertRow
      href={`/orders/${order.id}`}
      seed={musicEvent.id}
      name={musicEvent.name}
      lines={[...date, ticketCount(order.ticketCount)]}
      label={<Status tone={label.tone}>{label.words}</Status>}
      price={formatPrice(order.totalInCents, order.priceCurrency)}
    />
  );
}
