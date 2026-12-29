"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../components/button.tsx";
import { Choice } from "../../../components/choice.tsx";
import { Form } from "../../../components/form.tsx";
import { Message } from "../../../components/message.tsx";
import { TextField } from "../../../components/text-field.tsx";
import { useWords } from "../../../components/visitor.tsx";
import type { PaymentOutcome } from "../../../generated/graphql.ts";
import { addressEnding, isName, nameOf } from "../../../lib/email-address.ts";
import { sendChange } from "../../../lib/send-change.ts";
import { useChange } from "../../use-change.ts";

/** Pays for a held order. There is no card form: the visitor chooses what happens (RFC-002). */
export function Pay({
  orderId,
  suggestedName,
  accountEmail,
  total,
}: {
  orderId: string;
  /** The part of the made-up address before the @. */
  suggestedName: string;
  /** An account has its address already. Null for a guest. */
  accountEmail: string | null;
  total: string;
}) {
  const { common, pay } = useWords();
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [name, setName] = useState(suggestedName);
  const [outcome, setOutcome] = useState<PaymentOutcome>("succeed");

  const send = () =>
    change(async () => {
      if (!accountEmail && !isName(nameOf(name)))
        return { code: "invalidInput", field: "email" };
      const next = await sendChange(`/api/orders/${orderId}/pay`, {
        ...(!accountEmail && { email: nameOf(name) + addressEnding }),
        outcome,
      });
      router.refresh();
      // orderClosed: it was paid or ended meanwhile, and the page shows which.
      return next.code === "orderClosed" ? undefined : next;
    });

  return (
    <Form label={pay.title} onSubmit={send}>
      {accountEmail ? (
        <p>
          {pay.goesTo} <strong>{accountEmail}</strong>.
        </p>
      ) : (
        <>
          <TextField
            label={common.madeUpEmail}
            ending={addressEnding}
            value={name}
            onChange={setName}
            error={
              answer.code === "invalidInput" ? common.emailHint : undefined
            }
          />
          <p>{pay.emailTips}</p>
        </>
      )}
      <Choice
        label={pay.outcome}
        options={(["succeed", "decline", "loseAnswer"] as const).map(
          (value) => ({ value, label: pay[value] }),
        )}
        value={outcome}
        onChange={setOutcome}
      />
      <Button type="submit" isWide isPending={isPending}>
        {isPending ? pay.paying(total) : pay.pay(total)}
      </Button>
      {answer.code && answer.code !== "invalidInput" && (
        <Message isAlert>
          <p>{answer.code === "noAnswer" ? pay.noAnswer : pay.failed}</p>
        </Message>
      )}
    </Form>
  );
}
