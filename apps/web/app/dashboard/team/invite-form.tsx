"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../components/button.tsx";
import { Form } from "../../../components/form.tsx";
import { TextField } from "../../../components/text-field.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { sendChange } from "../../../lib/send-change.ts";
import { NewLink } from "../../new-link.tsx";
import { useChange } from "../../use-change.ts";
import { Refusal } from "../change-button.tsx";

/** Makes a link that lets one person join as event manager, and shows it once. */
export function InviteForm({
  organizerId,
  closedIds,
}: {
  organizerId: string;
  /** The links that don't work any more. */
  closedIds: string[];
}) {
  const { organizer } = useWords();
  const t = organizer.team;
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [label, setLabel] = useState("");
  const [made, setMade] = useState<{
    id: string;
    name: string;
    code: string;
  }>();

  const make = () =>
    change(async () => {
      const result = await sendChange("/api/organizer/invite", {
        organizerId,
        label,
      });
      if (result.linkCode && result.linkId) {
        setMade({
          id: result.linkId,
          name: label.trim(),
          code: result.linkCode,
        });
        setLabel("");
      }
      router.refresh();
      return result;
    });

  return (
    <>
      {made && !closedIds.includes(made.id) && (
        <NewLink path="/join" name={made.name} code={made.code} />
      )}
      <Form label={t.addTitle} onSubmit={make}>
        <TextField
          label={t.forWhom}
          hint={t.forWhomHint}
          value={label}
          onChange={setLabel}
          error={
            answer.field === "label" ? organizer.fields["label"] : undefined
          }
        />
        <Button type="submit" isPending={isPending}>
          {t.make}
        </Button>
        {!answer.field && <Refusal answer={answer} />}
      </Form>
    </>
  );
}
