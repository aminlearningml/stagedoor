import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { Table } from "../../../components/table.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import {
  findRefundRequests,
  type AskedRefund,
} from "../../../lib/organizer.ts";
import { words } from "../../../lib/words.ts";
import { Frame, requestsPath } from "../frame.tsx";
import { findWork, isBarred, may } from "../work.ts";
import { Answer } from "./answer.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).organizer.requests.title,
});

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ organizer?: string; after?: string }>;
}) {
  const { organizer, after } = await searchParams;
  const work = await findWork("/dashboard/requests", organizer);
  const t = await words();
  const o = t.organizer.requests;
  const id = work.role.organizer.id;
  if (!may(work.role, "RefundRequest.decide"))
    return (
      <Frame t={t} work={work} section="requests" title={o.title}>
        <p>{o.forbidden}</p>
      </Frame>
    );
  const { refundRequests, nextCursor } = await findRefundRequests(id, after);
  const isShared = isBarred(work);

  /** Such as "1 × Balcony, row B, seat 11": only the tickets that they want to return. */
  const whatOf = ({ request, order }: AskedRefund) => {
    const asked = new Set(request.tickets.map((ticket) => ticket.id));
    const types = order.orderedItem.flatMap((item) => {
      const count = item.tickets.filter((ticket) =>
        asked.has(ticket.id),
      ).length;
      return count ? [t.organizer.orders.item(count, item.name)] : [];
    });
    const seats = request.tickets.flatMap(({ seat }) =>
      seat ? [o.seat(seat.rowName, seat.seatNumber)] : [],
    );
    return [...types, ...seats].join(", ");
  };

  return (
    <Frame t={t} work={work} section="requests" title={o.title}>
      <p>{o.intro}</p>
      {isShared && (
        <Message>
          <p>{o.shared}</p>
          <TextLink href="/sign-up">{t.organizer.createAccount}</TextLink>
        </Message>
      )}
      {refundRequests.length === 0 ? (
        <p>{o.none}</p>
      ) : (
        <Table
          label={o.title}
          columns={[
            o.columns.request,
            o.columns.reason,
            o.columns.back,
            ...(isShared ? [] : [o.columns.answer]),
          ]}
          rows={refundRequests.map((asked) => {
            const { request, musicEvent } = asked;
            const what = whatOf(asked);
            return {
              id: request.id,
              cells: [
                <>
                  <strong>{musicEvent.name}</strong>
                  <br />
                  {what}
                  <br />
                  {o.asked(
                    t.moment(request.dateCreated, musicEvent.location.timeZone),
                  )}
                </>,
                o.reasons[request.reason],
                t.price(request.amountInCents, request.priceCurrency),
                ...(isShared
                  ? []
                  : [
                      <NeedsScript key="answer">
                        <Answer
                          refundRequestId={request.id}
                          name={`${musicEvent.name}, ${what}`}
                        />
                      </NeedsScript>,
                    ]),
              ],
            };
          })}
        />
      )}
      {nextCursor && (
        <TextLink
          href={`${requestsPath(id)}&after=${encodeURIComponent(nextCursor)}`}
        >
          {t.organizer.older}
        </TextLink>
      )}
    </Frame>
  );
}
