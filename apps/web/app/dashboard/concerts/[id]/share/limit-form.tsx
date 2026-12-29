"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../../../components/button.tsx";
import { FieldWithButton } from "../../../../../components/field-with-button.tsx";
import { Form } from "../../../../../components/form.tsx";
import { TextField } from "../../../../../components/text-field.tsx";
import { useWords } from "../../../../../components/visitor.tsx";
import { sendChange } from "../../../../../lib/send-change.ts";
import { useChange } from "../../../../use-change.ts";
import { Refusal } from "../../../change-button.tsx";

/** How many tickets the organiser keeps to share. */
export function LimitForm({
  musicEventId,
  ticketLimit,
  ticketsShared,
}: {
  musicEventId: string;
  ticketLimit: number;
  ticketsShared: number;
}) {
  const t = useWords().organizer.share;
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [typed, setTyped] = useState(String(ticketLimit));
  const save = () =>
    change(async () => {
      const result = await sendChange("/api/organizer/set-limit", {
        musicEventId,
        ticketLimit: typed,
      });
      router.refresh();
      return result;
    });
  return (
    <Form label={t.limit} onSubmit={save}>
      <FieldWithButton
        button={
          <Button type="submit" variant="secondary" isPending={isPending}>
            {t.save}
          </Button>
        }
      >
        <TextField
          label={t.limit}
          inputMode="numeric"
          value={typed}
          onChange={setTyped}
        />
      </FieldWithButton>
      <p>
        {t.shared(ticketsShared, ticketLimit)} {t.limitHint}
      </p>
      <Refusal answer={answer} />
    </Form>
  );
}
