"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "../../../components/button.tsx";
import { Message } from "../../../components/message.tsx";
import { TextField } from "../../../components/text-field.tsx";
import {
  addressEnding,
  isName,
  nameHint,
  nameOf,
} from "../../../lib/email-address.ts";
import { sendChange } from "../../../lib/send-change.ts";
import styles from "./pay.module.css";

/** Sends the confirmation to a corrected address. */
export function SendAgain({
  orderId,
  currentName,
}: {
  orderId: string;
  /** The part of the address before the @. */
  currentName: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState(currentName);
  const [code, setCode] = useState<string>();

  const send = () => {
    if (isPending) return;
    if (!isName(nameOf(name))) {
      setCode("invalidInput");
      return;
    }
    startTransition(async () => {
      setCode(undefined);
      const answer = await sendChange(`/api/orders/${orderId}/confirmation`, {
        email: nameOf(name) + addressEnding,
      });
      // Another tab was first, and the page shows what became of it.
      if (answer.code !== "alreadySent" && answer.code !== "resendLimit")
        setCode(answer.code);
      router.refresh();
    });
  };

  return (
    <form
      aria-label="Send the confirmation again"
      className={styles.pay}
      onSubmit={(event) => {
        event.preventDefault();
        send();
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
        <Button type="submit" isPending={isPending}>
          {isPending ? "Sending" : "Send again"}
        </Button>
      </p>
      {code && code !== "invalidInput" && (
        <Message isAlert>
          <p>We didn&apos;t get an answer. Try again.</p>
        </Message>
      )}
    </form>
  );
}
