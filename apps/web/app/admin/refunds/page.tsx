import { NeedsScript } from "../../../components/needs-script.tsx";
import { Table } from "../../../components/table.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { findLateRefunds } from "../../../lib/admin.ts";
import { words } from "../../../lib/words.ts";
import { AdminFrame, allowed, findAdmin } from "../frame.tsx";
import { Answer } from "./answer.tsx";

export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).admin.refunds.title,
});

export default async function LateRefundsPage({
  searchParams,
}: {
  searchParams: Promise<{ after?: string }>;
}) {
  const work = await findAdmin("refunds");
  const { t } = work;
  const r = t.admin.refunds;
  if (!allowed(work)) return <AdminFrame work={work} title={r.title} />;
  const { refundRequests, nextCursor } = await findLateRefunds(
    (await searchParams).after,
  );
  return (
    <AdminFrame work={work} title={r.title}>
      <p>{r.intro}</p>
      {refundRequests.length === 0 ? (
        <p>{r.none}</p>
      ) : (
        <Table
          label={r.title}
          columns={[
            r.columns.request,
            r.columns.customer,
            r.columns.reason,
            r.columns.back,
            r.columns.answer,
          ]}
          rows={refundRequests.map(({ request, order }) => {
            const { musicEvent, id } = order.order;
            const what = r.ticketsOf(request.tickets.length, id);
            return {
              id: request.id,
              cells: [
                <>
                  <strong>{musicEvent.name}</strong>
                  <br />
                  {what}
                  <br />
                  {t.organizer.requests.asked(
                    t.moment(request.dateCreated, musicEvent.location.timeZone),
                  )}
                </>,
                order.customerEmail ?? r.noEmail,
                t.organizer.requests.reasons[request.reason],
                t.price(request.amountInCents, request.priceCurrency),
                <NeedsScript key="answer">
                  <Answer
                    refundRequestId={request.id}
                    name={`${musicEvent.name}, ${what}`}
                  />
                </NeedsScript>,
              ],
            };
          })}
        />
      )}
      {nextCursor && (
        <TextLink
          href={`/admin/refunds?after=${encodeURIComponent(nextCursor)}`}
        >
          {t.organizer.older}
        </TextLink>
      )}
    </AdminFrame>
  );
}
