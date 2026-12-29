"use client";
import { useState, useTransition } from "react";
import type { ChangeAnswer } from "../lib/send-change.ts";

/** One change at a time, with its last answer. A new press forgets the old answer. */
export function useChange() {
  const [isPending, startTransition] = useTransition();
  const [answer, setAnswer] = useState<ChangeAnswer>({});
  return {
    isPending,
    answer,
    setAnswer,
    /** What the work gives back is shown. Nothing means that there is nothing to say. */
    change: (work: () => Promise<ChangeAnswer | undefined>) => {
      if (isPending) return;
      startTransition(async () => {
        setAnswer({});
        setAnswer((await work()) ?? {});
      });
    },
  };
}
