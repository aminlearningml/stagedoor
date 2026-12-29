"use client";
import { Button } from "../../../components/button.tsx";
import { Message } from "../../../components/message.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { sendChange } from "../../../lib/send-change.ts";
import { useChange } from "../../use-change.ts";

export function JoinTeam({
  mark,
  accountEmail,
}: {
  /** Which link this page shows. */
  mark: string;
  /** Who joins, as this page says. */
  accountEmail: string;
}) {
  const { common, join } = useWords();
  const { isPending, answer, change } = useChange();
  const accept = () =>
    change(async () => {
      const next = await sendChange("/join/accept", { mark, accountEmail });
      if (!next.organizerId) return next;
      window.location.assign(
        `/dashboard?${new URLSearchParams({ organizer: next.organizerId })}`,
      );
      return undefined;
    });
  return (
    <>
      <Button isWide isPending={isPending} onPress={accept}>
        {join.join}
      </Button>
      {answer.code && (
        <Message isAlert>
          <p>{join.refused[answer.code] ?? common.noAnswer}</p>
        </Message>
      )}
    </>
  );
}
