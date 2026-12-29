"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../components/button.tsx";
import { Form } from "../../../components/form.tsx";
import { Message } from "../../../components/message.tsx";
import { TextField } from "../../../components/text-field.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { addressEnding, isName, nameOf } from "../../../lib/email-address.ts";
import { sendChange } from "../../../lib/send-change.ts";
import { useChange } from "../../use-change.ts";

/** Sends the confirmation again. A guest can correct the address. */
export function SendAgain({
  orderId,
  currentName,
  isAccount,
}: {
  orderId: string;
  /** The part of the address before the @. */
  currentName: string;
  /** An account always gets it on its own address. */
  isAccount: boolean;
}) {
  const { common, confirmation } = useWords();
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [name, setName] = useState(currentName);

  const send = () =>
    change(async () => {
      if (!isAccount && !isName(nameOf(name)))
        return { code: "invalidInput", field: "email" };
      const next = await sendChange(
        `/api/orders/${orderId}/confirmation`,
        isAccount ? {} : { email: nameOf(name) + addressEnding },
      );
      router.refresh();
      // Another tab was first, and the page shows what became of it.
      return next.code === "alreadySent" || next.code === "resendLimit"
        ? undefined
        : next;
    });

  return (
    <Form label={confirmation.again} onSubmit={send}>
      {!isAccount && (
        <TextField
          label={common.madeUpEmail}
          ending={addressEnding}
          value={name}
          onChange={setName}
          error={answer.code === "invalidInput" ? common.emailHint : undefined}
        />
      )}
      <Button type="submit" isPending={isPending}>
        {isPending ? confirmation.busy : confirmation.send}
      </Button>
      {answer.code && answer.code !== "invalidInput" && (
        <Message isAlert>
          <p>{common.noAnswer}</p>
        </Message>
      )}
    </Form>
  );
}
