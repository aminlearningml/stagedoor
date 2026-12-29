"use client";
import { useState } from "react";
import { Button } from "../../components/button.tsx";
import { LinkRow } from "../../components/link-row.tsx";
import { TextField } from "../../components/text-field.tsx";
import { useWords } from "../../components/visitor.tsx";
import { ChangeButton } from "../dashboard/change-button.tsx";

/** A change that needs a reason: the first press asks for it. */
export function ReasonButton({
  change,
  body,
  children,
  label,
  question,
  send,
  variant = "secondary",
}: {
  change: string;
  body: object;
  children: string;
  /** For a screen reader, when the words on the button say too little. */
  label?: string;
  question?: string;
  send?: string;
  variant?: "secondary" | "danger";
}) {
  const t = useWords().admin;
  const [isAsking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  if (!isAsking)
    return (
      <Button
        variant={variant}
        {...(label && { label })}
        onPress={() => setAsking(true)}
      >
        {children}
      </Button>
    );
  return (
    <>
      <TextField
        label={question ?? t.why}
        value={reason}
        onChange={setReason}
      />
      <LinkRow>
        <ChangeButton
          area="admin"
          change={change}
          body={{ ...body, reason }}
          variant={variant}
        >
          {send ?? children}
        </ChangeButton>
        <Button variant="secondary" onPress={() => setAsking(false)}>
          {t.back}
        </Button>
      </LinkRow>
    </>
  );
}
