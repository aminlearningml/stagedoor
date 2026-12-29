"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "../../../components/button.tsx";
import { Choice, type ChoiceOption } from "../../../components/choice.tsx";
import { Message } from "../../../components/message.tsx";
import { TextField } from "../../../components/text-field.tsx";
import type { PaymentOutcome } from "../../../generated/graphql.ts";
import {
  addressEnding,
  isName,
  nameHint,
  nameOf,
} from "../../../lib/email-address.ts";
import { sendChange } from "../../../lib/send-change.ts";
import styles from "./pay.module.css";

const outcomes: ChoiceOption<PaymentOutcome>[] = [
  { value: "succeed", label: "It succeeds" },
  { value: "decline", label: "It is declined" },
  { value: "loseAnswer", label: "It succeeds, but its answer gets lost" },
];

/** Pays for a held order. There is no card form: the visitor chooses what happens (RFC-002). */
export function Pay({
  orderId,
  suggestedName,
  total,
}: {
  orderId: string;
  /** The part of the made-up address before the @. */
  suggestedName: string;
  total: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState(suggestedName);
  const [outcome, setOutcome] = useState<PaymentOutcome>("succeed");
  const [code, setCode] = useState<string>();

  const pay = () => {
    if (isPending) return;
    if (!isName(nameOf(name))) {
      setCode("invalidInput");
      return;
    }
    startTransition(async () => {
      setCode(undefined);
      const answer = await sendChange(`/api/orders/${orderId}/pay`, {
        email: nameOf(name) + addressEnding,
        outcome,
      });
      // orderClosed: it was paid or ended meanwhile, and the page shows which.
      if (answer.code !== "orderClosed") setCode(answer.code);
      router.refresh();
    });
  };

  return (
    <form
      aria-label="Pay"
      className={styles.pay}
      onSubmit={(event) => {
        event.preventDefault();
        pay();
      }}
    >
      <TextField
        label="Made-up email address"
        ending={addressEnding}
        value={name}
        onChange={setName}
        error={code === "invalidInput" ? nameHint : undefined}
      />
      <p>
        Try bounce@example.com for an email that can&apos;t be delivered, or
        slow@example.com for one that takes a minute.
      </p>
      <Choice
        label="No real money moves. What should this payment do?"
        options={outcomes}
        value={outcome}
        onChange={setOutcome}
      />
      <p>
        <Button type="submit" isPending={isPending}>
          {isPending ? "Paying" : "Pay"} {total}
        </Button>
      </p>
      {code && code !== "invalidInput" && (
        <Message isAlert>
          <p>
            {code === "noAnswer"
              ? "We didn't get an answer. Try again. You won't be charged twice."
              : "We couldn't start this payment. Reload the page and try again."}
          </p>
        </Message>
      )}
    </form>
  );
}
