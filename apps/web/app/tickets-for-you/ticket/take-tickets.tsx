"use client";
import { useState } from "react";
import { Button } from "../../../components/button.tsx";
import { Form } from "../../../components/form.tsx";
import { Message } from "../../../components/message.tsx";
import { TextField } from "../../../components/text-field.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { addressEnding, isName, nameOf } from "../../../lib/email-address.ts";
import { startGuest } from "../../../lib/hold.ts";
import { sendChange } from "../../../lib/send-change.ts";
import { useChange } from "../../use-change.ts";

/** Takes the tickets of a link. After that, their page is that of every other order. */
export function TakeTickets({
  mark,
  isGift,
  ticketCount,
  accountEmail,
  suggestedName,
}: {
  /** Which link this page shows. */
  mark: string;
  /** Nothing to pay, so a guest gives the address for the confirmation here. */
  isGift: boolean;
  ticketCount: number;
  /** Null for a guest. */
  accountEmail: string | null;
  suggestedName: string;
}) {
  const { common, forYou, nav } = useWords();
  const { isPending, answer, change } = useChange();
  const [name, setName] = useState(suggestedName);
  const asksEmail = isGift && !accountEmail;

  const take = () =>
    change(async () => {
      if (asksEmail && !isName(nameOf(name)))
        return { code: "invalidInput", field: "email" };
      const guest = await startGuest();
      if (guest.code) return guest;
      const next = await sendChange("/tickets-for-you/accept", {
        mark,
        isGuest: !accountEmail,
        ...(asksEmail && { email: nameOf(name) + addressEnding }),
      });
      if (!next.orderId) return next;
      window.location.assign(`/orders/${next.orderId}`);
      return undefined;
    });

  return (
    <Form label={forYou.title} onSubmit={take}>
      {asksEmail && (
        <TextField
          label={common.madeUpEmail}
          ending={addressEnding}
          value={name}
          onChange={setName}
          error={answer.code === "invalidInput" ? common.emailHint : undefined}
        />
      )}
      {isGift && accountEmail && (
        <p>
          {forYou.goesTo} <strong>{accountEmail}</strong>.
        </p>
      )}
      <Button type="submit" isWide isPending={isPending}>
        {forYou.take(ticketCount)}
      </Button>
      <p>{isGift ? forYou.giftNote : forYou.payNote}</p>
      {answer.code && answer.code !== "invalidInput" && (
        <Message isAlert>
          <p>{forYou.refused[answer.code] ?? common.noAnswer}</p>
          {answer.code === "alreadyHolding" && (
            <TextLink href="/orders">{nav.myTickets}</TextLink>
          )}
        </Message>
      )}
    </Form>
  );
}
