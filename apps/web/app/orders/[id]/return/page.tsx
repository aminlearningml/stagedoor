import { notFound } from "next/navigation";
import { Message } from "../../../../components/message.tsx";
import { NeedsScript } from "../../../../components/needs-script.tsx";
import { PageFrame } from "../../../../components/page-frame.tsx";
import { TextLink } from "../../../../components/text-link.tsx";
import { findOrder } from "../../../../lib/orders.ts";
import {
  returnableTickets,
  waitingRequest,
} from "../../../../lib/refund-words.ts";
import { words } from "../../../../lib/words.ts";
import { ReturnForm } from "./return-form.tsx";

// Asked on every visit, and never kept.
export const dynamic = "force-dynamic";

export const generateMetadata = async () => ({
  title: (await words()).refund.title,
});

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ReturnPage({ params, searchParams }: Props) {
  const t = await words();
  const { id } = await params;
  const { ticket } = await searchParams;
  const order = await load(id);
  if (order === null) notFound();
  if (order === "unavailable")
    return (
      <PageFrame title={t.refund.title}>
        <Message>
          <p>{t.order.unavailable}</p>
        </Message>
      </PageFrame>
    );
  const tickets = returnableTickets(order);
  return (
    <PageFrame title={t.refund.title}>
      <p>{order.musicEvent.name}</p>
      {tickets.length === 0 ? (
        <Message>
          <p>{t.refund.nothing}</p>
        </Message>
      ) : (
        <NeedsScript
          otherwise={
            <Message>
              <p>{t.common.needsScript}</p>
            </Message>
          }
        >
          <ReturnForm
            orderId={order.id}
            tickets={tickets}
            chosenAtFirst={tickets
              .filter((one) => one.id === ticket || tickets.length === 1)
              .map((one) => one.id)}
            priceCurrency={order.priceCurrency}
            isAtOnce={order.refundOption === "atOnce"}
            isFree={order.totalInCents === 0}
            hasWaiting={waitingRequest(order) !== undefined}
          />
        </NeedsScript>
      )}
      <TextLink href={`/orders/${order.id}`}>{t.refund.keep}</TextLink>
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
