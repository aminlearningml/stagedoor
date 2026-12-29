"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../../components/button.tsx";
import { Checkbox, CheckboxGroup } from "../../../../components/checkbox.tsx";
import { Form } from "../../../../components/form.tsx";
import { Message } from "../../../../components/message.tsx";
import { Select } from "../../../../components/select.tsx";
import { useWords } from "../../../../components/visitor.tsx";
import type { RefundRequestReason } from "../../../../generated/graphql.ts";
import type { ReturnableTicket } from "../../../../lib/refund-words.ts";
import { sendChange } from "../../../../lib/send-change.ts";
import type { Words } from "../../../../lib/texts/index.ts";
import { useChange } from "../../../use-change.ts";

/** Why tickets can't go back. No money comes back for tickets that cost nothing. */
export const refusedWords = (
  { order, refund }: Pick<Words, "order" | "refund">,
  isFree: boolean,
): Record<string, string> => ({
  ...refund.refused,
  ...(isFree && { concertCancelled: order.concertCancelledFree }),
});

/** Asks money back for some tickets of an order, and says first how much that is. */
export function ReturnForm({
  orderId,
  tickets,
  chosenAtFirst,
  priceCurrency,
  isAtOnce,
  isFree,
  hasWaiting,
}: {
  orderId: string;
  tickets: ReturnableTicket[];
  chosenAtFirst: string[];
  priceCurrency: string;
  /** Nobody has to accept it. */
  isAtOnce: boolean;
  /** These tickets were a gift of the organiser. */
  isFree: boolean;
  /** A request that still waits, which this one replaces. */
  hasWaiting: boolean;
}) {
  const { common, order, price, refund, seats } = useWords();
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [chosenIds, setChosenIds] = useState(chosenAtFirst);
  const [reason, setReason] = useState<RefundRequestReason>("cannotAttend");
  const chosen = tickets.filter((ticket) => chosenIds.includes(ticket.id));
  const sum = (field: "amountInCents" | "feeInCents") =>
    chosen.reduce((total, ticket) => total + ticket[field], 0);
  const amount = price(sum("amountInCents"), priceCurrency);
  const fee = sum("feeInCents");
  const refused = refusedWords({ order, refund }, isFree);

  const ask = () =>
    change(async () => {
      if (chosen.length === 0) return undefined;
      const next = await sendChange(`/api/orders/${orderId}/refund`, {
        ticketIds: chosen.map((ticket) => ticket.id),
        reason,
      });
      if (next.code) return next;
      router.push(`/orders/${orderId}`);
      router.refresh();
      return undefined;
    });

  return (
    <Form label={refund.title} onSubmit={ask}>
      <CheckboxGroup label={refund.which}>
        {tickets.map((ticket) => (
          <Checkbox
            key={ticket.id}
            label={
              ticket.seat
                ? `${ticket.name}, ${seats.seat(ticket.seat.rowName, ticket.seat.seatNumber)}`
                : refund.ticket(ticket.name, ticket.position)
            }
            isChecked={chosenIds.includes(ticket.id)}
            onChange={(isChecked) =>
              setChosenIds((now) =>
                isChecked
                  ? [...now, ticket.id]
                  : now.filter((id) => id !== ticket.id),
              )
            }
          />
        ))}
      </CheckboxGroup>
      <Select
        label={refund.why}
        options={(["cannotAttend", "ill", "other"] as const).map((value) => ({
          value,
          label: refund.reasons[value],
        }))}
        value={reason}
        onChange={setReason}
      />
      <div aria-live="polite">
        <Message>
          {isFree ? (
            <p>{refund.free}</p>
          ) : (
            <>
              <p>
                <strong>
                  {chosen.length === 0
                    ? refund.chooseFirst
                    : refund.youGet(amount)}
                </strong>
              </p>
              {isAtOnce ? (
                <p>{refund.atOnce}</p>
              ) : (
                <>
                  <p>
                    {fee > 0
                      ? refund.feeStays(price(fee, priceCurrency))
                      : refund.noFee}
                  </p>
                  <p>{refund.late}</p>
                </>
              )}
            </>
          )}
          {hasWaiting && <p>{refund.replaces}</p>}
        </Message>
      </div>
      <Button
        type="submit"
        isWide
        isPending={isPending}
        isDisabled={chosen.length === 0}
      >
        {isAtOnce || chosen.length === 0
          ? refund.giveBack(chosen.length)
          : refund.ask(amount)}
      </Button>
      {answer.code && (
        <Message isAlert>
          <p>{refused[answer.code] ?? common.noAnswer}</p>
        </Message>
      )}
    </Form>
  );
}
