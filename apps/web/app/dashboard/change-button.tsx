"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "../../components/button.tsx";
import { LinkRow } from "../../components/link-row.tsx";
import { Message } from "../../components/message.tsx";
import { useWords } from "../../components/visitor.tsx";
import { sendChange, type ChangeAnswer } from "../../lib/send-change.ts";
import { useChange } from "../use-change.ts";

/** The organiser pages and those of Stagedoor have their own changes and words. */
type Area = "organizer" | "admin";

/** Why a change didn't work. */
export function Refusal({
  answer: { code, field },
  area = "organizer",
}: {
  answer: ChangeAnswer;
  area?: Area;
}) {
  const t = useWords();
  if (!code) return null;
  const known = field && t[area].fields[fieldKey(field)];
  return (
    <Message isAlert>
      <p>{known || (t[area].refused[code] ?? t.common.failed)}</p>
    </Message>
  );
}

/** "offers.0.capacity" is "offerCapacity", and "performerIds.1" is "performerIds". */
export const fieldKey = (field: string): string => {
  const [first, , inOffer] = field.split(".");
  return first === "offers" && inOffer
    ? `offer${inOffer[0]!.toUpperCase()}${inOffer.slice(1)}`
    : first!;
};

/** One change of the organiser pages or of those of Stagedoor, by its name. */
export function ChangeButton({
  change: name,
  body,
  children,
  label,
  variant = "secondary",
  sure,
  then,
  isDisabled = false,
  area = "organizer",
}: {
  area?: Area;
  change: string;
  body: object;
  children: string;
  label?: string;
  variant?: "primary" | "secondary" | "danger";
  /** Asks first. */
  sure?: { question: string; yes: string };
  /** Where to go after it worked. Without it, the page shows what is new. */
  then?: string;
  isDisabled?: boolean;
}) {
  const { organizer } = useWords();
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [isAsking, setAsking] = useState(false);

  const send = () =>
    change(async () => {
      const result = await sendChange(`/api/${area}/${name}`, body);
      setAsking(false);
      if (result.code) router.refresh();
      else if (then) router.push(then);
      else router.refresh();
      return result;
    });

  if (sure && isAsking)
    return (
      <Message isAlert>
        <p>{sure.question}</p>
        <LinkRow>
          <Button variant={variant} isPending={isPending} onPress={send}>
            {sure.yes}
          </Button>
          <Button variant="secondary" onPress={() => setAsking(false)}>
            {organizer.notYet}
          </Button>
        </LinkRow>
      </Message>
    );

  return (
    <>
      <Button
        variant={variant}
        {...(label && { label })}
        isPending={isPending}
        isDisabled={isDisabled}
        onPress={sure ? () => setAsking(true) : send}
      >
        {children}
      </Button>
      <Refusal answer={answer} area={area} />
    </>
  );
}
