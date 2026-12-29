"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../components/button.tsx";
import { Form } from "../../components/form.tsx";
import { TextField } from "../../components/text-field.tsx";
import { useWords } from "../../components/visitor.tsx";
import { sendChange } from "../../lib/send-change.ts";
import { AccountRefusal } from "../account-refusal.tsx";
import { useChange } from "../use-change.ts";

/** Starts an organiser of their own, so this account can sell tickets. */
export function StartOrganizer() {
  const { account } = useWords();
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [name, setName] = useState("");

  const start = () =>
    change(async () => {
      const result = await sendChange("/api/account/organizer", { name });
      router.refresh();
      // Another tab was first, and the page shows it.
      return result.code === "organizerLimit" ? undefined : result;
    });

  return (
    <>
      <h2>{account.sellTitle}</h2>
      <p>{account.sellText}</p>
      <Form label={account.sellTitle} onSubmit={start}>
        <TextField
          label={account.organizerName}
          value={name}
          onChange={setName}
          error={answer.field ? account.fields.organizerName : undefined}
        />
        <Button type="submit" isWide isPending={isPending}>
          {account.start}
        </Button>
        <AccountRefusal answer={answer} />
      </Form>
    </>
  );
}
