"use client";
import type { ReactNode } from "react";
import { Message } from "../components/message.tsx";
import { useWords } from "../components/visitor.tsx";
import type { ChangeAnswer } from "../lib/send-change.ts";

/** Why something about an account didn't work, unless a field says it already. */
export function AccountRefusal({
  answer: { code, field },
  children,
}: {
  answer: ChangeAnswer;
  /** What to do next, such as a link. */
  children?: ReactNode;
}) {
  const { account, common } = useWords();
  if (!code || field) return null;
  return (
    <Message isAlert>
      <p>
        {account.refused[code] ??
          (code === "noAnswer" ? common.noAnswer : common.failed)}
      </p>
      {children}
    </Message>
  );
}
