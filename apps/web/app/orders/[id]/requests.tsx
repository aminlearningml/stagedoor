"use client";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/button.tsx";
import { ItemCard, ItemCards } from "../../../components/item-card.tsx";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { Status, type Tone } from "../../../components/status.tsx";
import { useWords } from "../../../components/visitor.tsx";
import type { Order } from "../../../lib/orders.ts";
import { waitingRequest } from "../../../lib/refund-words.ts";
import { sendChange } from "../../../lib/send-change.ts";
import { useChange } from "../../use-change.ts";

type Request = Order["refundRequests"][number];

const tones: Record<Request["requestStatus"], Tone> = {
  open: "warning",
  inReview: "warning",
  approved: "good",
  declined: "bad",
  withdrawn: "quiet",
};

/** What the customer asked, and what became of it. */
export function Requests({
  requests,
  organizerName,
}: {
  requests: Request[];
  organizerName: string;
}) {
  const { common, price, refund } = useWords();
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  if (requests.length === 0) return null;
  const waiting = waitingRequest({ refundRequests: requests });
  const refused: Record<string, string> = refund.refused;

  const takeBack = (id: string) =>
    change(async () => {
      const next = await sendChange(`/api/refund-requests/${id}/withdraw`);
      router.refresh();
      return next;
    });

  return (
    <>
      <h2>{refund.requests}</h2>
      <ItemCards label={refund.requests}>
        {requests.map((request) => (
          <ItemCard
            key={request.id}
            name={refund.request(
              request.tickets.length,
              price(request.amountInCents, request.priceCurrency),
            )}
            detail={request.declineReason ?? null}
          >
            <Status tone={tones[request.requestStatus]}>
              {refund[request.requestStatus]}
            </Status>
          </ItemCard>
        ))}
      </ItemCards>
      {waiting && (
        <>
          <p>
            {waiting.requestStatus === "open"
              ? refund.openNote(organizerName)
              : refund.inReviewNote}
          </p>
          <NeedsScript>
            <Button
              variant="secondary"
              isPending={isPending}
              onPress={() => takeBack(waiting.id)}
            >
              {refund.takeBack}
            </Button>
          </NeedsScript>
        </>
      )}
      {answer.code && (
        <Message isAlert>
          <p>{refused[answer.code] ?? common.noAnswer}</p>
        </Message>
      )}
    </>
  );
}
