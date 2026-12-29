"use client";
import { useState } from "react";
import { TextField } from "../../../../../components/text-field.tsx";
import { useWords } from "../../../../../components/visitor.tsx";
import { ChangeButton } from "../../../change-button.tsx";

/** Cancelling can't be undone, so someone types the name first. */
export function CancelForm({
  musicEventId,
  version,
  name,
}: {
  musicEventId: string;
  version: number;
  name: string;
}) {
  const { change } = useWords().organizer;
  const [typed, setTyped] = useState("");
  return (
    <>
      <TextField
        label={change.typeName(name)}
        value={typed}
        onChange={setTyped}
      />
      <ChangeButton
        change="cancel"
        body={{ musicEventId, version }}
        variant="danger"
        isDisabled={typed.trim().toLowerCase() !== name.toLowerCase()}
        then={`/dashboard/concerts/${musicEventId}`}
      >
        {change.cancelButton}
      </ChangeButton>
    </>
  );
}
