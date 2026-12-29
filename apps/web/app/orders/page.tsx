import { ConcertOrders } from "../../components/concert-orders.tsx";
import { Message } from "../../components/message.tsx";
import { PageFrame } from "../../components/page-frame.tsx";
import { Status } from "../../components/status.tsx";
import { TextLink } from "../../components/text-link.tsx";
import { signInPath } from "../../lib/next-path.ts";
import { concertTotal, groupByConcert } from "../../lib/order-groups.ts";
import { orderLabel } from "../../lib/order-words.ts";
import { findOrders, type OrderPage } from "../../lib/orders.ts";
import { isGuestHere } from "../../lib/session.ts";
import type { Words } from "../../lib/texts/index.ts";
import { words } from "../../lib/words.ts";

// Asked on every visit, and never kept.
export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).nav.myTickets,
});

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function OrdersPage({ searchParams }: Props) {
  const { after } = await searchParams;
  const t = await words();
  return (
    <PageFrame title={t.nav.myTickets}>
      {await list(t, typeof after === "string" ? after : undefined)}
      <TextLink href="/">{t.nav.allConcerts}</TextLink>
    </PageFrame>
  );
}

async function list(t: Words, after: string | undefined) {
  let page: OrderPage;
  let isGuest: boolean;
  try {
    page = await findOrders(after);
    isGuest = await isGuestHere();
  } catch {
    return say(t.orders.unavailable);
  }
  if (page.orders.length === 0) {
    if (after) return say(t.orders.noMore);
    return (
      <Message>
        <p>{isGuest ? t.orders.noneGuest : t.orders.noneAccount}</p>
        {isGuest && (
          <TextLink href={signInPath("/orders")}>{t.nav.signIn}</TextLink>
        )}
      </Message>
    );
  }
  return (
    <>
      {groupByConcert(page.orders).map((orders) => (
        <Concert
          t={t}
          key={orders[0]!.musicEvent.id}
          orders={orders}
          // With more pages, a total could miss an order.
          hasAll={!after && !page.nextCursor}
        />
      ))}
      {page.nextCursor && (
        <TextLink
          href={`/orders?${new URLSearchParams({ after: page.nextCursor })}`}
        >
          {t.orders.older}
        </TextLink>
      )}
    </>
  );
}

const say = (sentence: string) => (
  <Message>
    <p>{sentence}</p>
  </Message>
);

function Concert({
  t,
  orders,
  hasAll,
}: {
  t: Words;
  orders: OrderPage["orders"];
  hasAll: boolean;
}) {
  const { musicEvent } = orders[0]!;
  const total = hasAll ? concertTotal(t, orders) : undefined;
  return (
    <ConcertOrders
      seed={musicEvent.id}
      name={musicEvent.name}
      lines={[
        // The old date of a postponed concert is no longer its date.
        ...(musicEvent.eventStatus === "postponed"
          ? []
          : [t.day(musicEvent.startDate, musicEvent.location.timeZone)]),
        ...(total ? [total] : []),
      ]}
      orders={orders.map((order) => {
        const label = orderLabel(t, order);
        return {
          href: `/orders/${order.id}`,
          tickets: t.tickets(order.ticketCount),
          label: <Status tone={label.tone}>{label.words}</Status>,
          price: t.price(order.totalInCents, order.priceCurrency),
        };
      })}
    />
  );
}
