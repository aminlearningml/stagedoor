"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../../../components/button.tsx";
import { Form } from "../../../../../components/form.tsx";
import { Select } from "../../../../../components/select.tsx";
import { TextField } from "../../../../../components/text-field.tsx";
import { useWords } from "../../../../../components/visitor.tsx";
import { sendChange } from "../../../../../lib/send-change.ts";
import { useChange } from "../../../../use-change.ts";
import { fieldKey, Refusal } from "../../../change-button.tsx";

const empty = {
  code: "",
  kind: "percentage",
  value: "",
  maximumUses: "100",
  until: "",
};

export function CodeForm({
  musicEventId,
  currency,
  timeZone,
}: {
  musicEventId: string;
  currency: string;
  timeZone: string;
}) {
  const { organizer } = useWords();
  const t = organizer.codes;
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [typed, setTyped] = useState(empty);
  const set = (part: Partial<typeof empty>) =>
    setTyped((now) => ({ ...now, ...part }));
  const errorAt = (field: string) =>
    answer.field === field ? organizer.fields[fieldKey(field)] : undefined;

  const make = () =>
    change(async () => {
      const result = await sendChange("/api/organizer/create-code", {
        musicEventId,
        timeZone,
        ...typed,
      });
      if (!result.code) setTyped(empty);
      router.refresh();
      return result;
    });

  return (
    <Form label={t.newTitle} onSubmit={make}>
      <TextField
        label={t.code}
        hint={t.codeHint}
        value={typed.code}
        onChange={(code) => set({ code })}
        error={errorAt("code")}
      />
      <Select
        label={t.kind}
        options={[
          { value: "percentage", label: t.percentage },
          { value: "amount", label: t.amount(currency) },
        ]}
        value={typed.kind}
        onChange={(kind) => set({ kind })}
      />
      <TextField
        label={t.value}
        inputMode="decimal"
        value={typed.value}
        onChange={(value) => set({ value })}
        error={errorAt("value")}
      />
      <TextField
        label={t.most}
        inputMode="numeric"
        value={typed.maximumUses}
        onChange={(maximumUses) => set({ maximumUses })}
        error={errorAt("maximumUses")}
      />
      <TextField
        label={t.until}
        hint={t.untilHint}
        type="date"
        value={typed.until}
        onChange={(until) => set({ until })}
        error={errorAt("validThrough")}
      />
      <p>{t.note}</p>
      <Button type="submit" isPending={isPending}>
        {t.make}
      </Button>
      <Refusal answer={answer} />
    </Form>
  );
}
