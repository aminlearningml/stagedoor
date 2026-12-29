"use client";
import { useState } from "react";
import { Button } from "../../../components/button.tsx";
import { LinkRow } from "../../../components/link-row.tsx";
import { TextField } from "../../../components/text-field.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { ChangeButton } from "../change-button.tsx";

/** The organiser's yes, or no with a reason. */
export function Answer({
  refundRequestId,
  name,
}: {
  refundRequestId: string;
  /** What the request is for, for a screen reader. */
  name: string;
}) {
  const t = useWords().organizer.requests;
  const [isDeclining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  if (isDeclining)
    return (
      <>
        <TextField label={t.why} value={reason} onChange={setReason} />
        <LinkRow>
          <ChangeButton
            change="decline"
            body={{ refundRequestId, reason }}
            variant="danger"
          >
            {t.send}
          </ChangeButton>
          <Button variant="secondary" onPress={() => setDeclining(false)}>
            {t.back}
          </Button>
        </LinkRow>
      </>
    );
  return (
    <LinkRow>
      <ChangeButton
        change="accept"
        body={{ refundRequestId }}
        label={t.acceptOf(name)}
      >
        {t.accept}
      </ChangeButton>
      <Button
        variant="secondary"
        label={t.declineOf(name)}
        onPress={() => setDeclining(true)}
      >
        {t.decline}
      </Button>
    </LinkRow>
  );
}
