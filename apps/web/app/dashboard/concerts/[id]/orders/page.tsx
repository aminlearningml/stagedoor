import { Status, type Tone } from "../../../../../components/status.tsx";
import { Table } from "../../../../../components/table.tsx";
import { TextLink } from "../../../../../components/text-link.tsx";
import { findOrders, type SoldOrder } from "../../../../../lib/organizer.ts";
import { words } from "../../../../../lib/words.ts";
import { may } from "../../../work.ts";
import { ConcertFrame, concertPath, findPage } from "../concert-frame.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.tabs.orders,
});

export default async function OrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ after?: string }>;
}) {
  const { id } = await params;
  const path = `${concertPath(id)}/orders`;
  const { work, concert } = await findPage(id, path);
  const t = await words();
  const o = t.organizer.orders;
  if (!may(work.role, "MusicEvent.viewIncome"))
    return (
      <ConcertFrame t={t} work={work} concert={concert} tab="orders">
        <p>{o.forbidden}</p>
      </ConcertFrame>
    );
  const { orders, nextCursor } = await findOrders(
    concert.id,
    (await searchParams).after,
  );

  const statusOf = (order: SoldOrder): [Tone, string] => {
    if (order.orderStatus === "cancelled") return ["bad", o.cancelled];
    const returned = order.ticketCount - order.validTicketCount;
    return returned ? ["warning", o.returned(returned)] : ["good", o.paid];
  };

  return (
    <ConcertFrame t={t} work={work} concert={concert} tab="orders">
      {orders.length === 0 ? (
        <p>{o.none}</p>
      ) : (
        <Table
          label={o.label}
          columns={[
            o.columns.order,
            o.columns.tickets,
            o.columns.paid,
            o.columns.back,
            o.columns.status,
          ]}
          rows={orders.map((order) => {
            const [tone, word] = statusOf(order);
            return {
              id: order.id,
              cells: [
                t.moment(order.dateCreated, concert.location.timeZone),
                order.orderedItem
                  .map((item) => o.item(item.orderQuantity, item.name))
                  .join(", "),
                t.price(order.totalInCents, order.priceCurrency),
                t.price(order.refundedInCents, order.priceCurrency),
                <Status key="status" tone={tone}>
                  {word}
                </Status>,
              ],
            };
          })}
        />
      )}
      <p>{o.private}</p>
      {nextCursor && (
        <TextLink href={`${path}?after=${encodeURIComponent(nextCursor)}`}>
          {t.organizer.older}
        </TextLink>
      )}
    </ConcertFrame>
  );
}
