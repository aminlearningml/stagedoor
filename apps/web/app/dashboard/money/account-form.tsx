"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../components/button.tsx";
import { Form } from "../../../components/form.tsx";
import { LinkRow } from "../../../components/link-row.tsx";
import { TextField } from "../../../components/text-field.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { sendChange } from "../../../lib/send-change.ts";
import { useChange } from "../../use-change.ts";
import { Refusal } from "../change-button.tsx";

/** Chooses where the payouts go. The number is made up, and never shown again. */
export function AccountForm({
  organizerId,
  hasOne,
}: {
  organizerId: string;
  /** There is an account already, so this one takes its place. */
  hasOne: boolean;
}) {
  const { organizer } = useWords();
  const t = organizer.money;
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [isOpen, setOpen] = useState(false);
  const [holderName, setHolderName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const errorAt = (field: string) =>
    answer.field === field ? organizer.fields[field] : undefined;

  const save = () =>
    change(async () => {
      const result = await sendChange("/api/organizer/payout-account", {
        organizerId,
        holderName,
        accountNumber,
      });
      if (!result.code) {
        setOpen(false);
        setAccountNumber("");
      }
      router.refresh();
      return result;
    });

  if (!isOpen)
    return (
      <LinkRow>
        <Button variant="secondary" onPress={() => setOpen(true)}>
          {hasOne ? t.change : t.add}
        </Button>
      </LinkRow>
    );
  return (
    <Form label={hasOne ? t.change : t.add} onSubmit={save}>
      <TextField
        label={t.holder}
        value={holderName}
        onChange={setHolderName}
        error={errorAt("holderName")}
      />
      <TextField
        label={t.number}
        hint={t.numberHint}
        value={accountNumber}
        onChange={setAccountNumber}
        error={errorAt("accountNumber")}
      />
      {hasOne && <p>{t.waits}</p>}
      <LinkRow>
        <Button type="submit" isPending={isPending}>
          {t.save}
        </Button>
        <Button variant="secondary" onPress={() => setOpen(false)}>
          {t.cancel}
        </Button>
      </LinkRow>
      {!answer.field && <Refusal answer={answer} />}
    </Form>
  );
}
