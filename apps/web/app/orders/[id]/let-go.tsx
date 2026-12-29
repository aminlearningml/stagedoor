"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "../../../components/button.tsx";
import { Message } from "../../../components/message.tsx";
import { sendChange } from "../../../lib/send-change.ts";

/** Puts the tickets of an order back on sale. */
export function LetGo({
  orderId,
  isChecking,
}: {
  orderId: string;
  /** While we don't know what happened to a payment, the tickets stay held. */
  isChecking: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [code, setCode] = useState<string>();

  const letGo = () =>
    startTransition(async () => {
      setCode(undefined);
      const answer = await sendChange(`/api/orders/${orderId}/cancel`);
      // orderClosed: something else ended it first, and the page shows what.
      if (answer.code !== "orderClosed") setCode(answer.code);
      router.refresh();
    });

  return (
    <>
      {!isChecking && (
        <p>
          <Button variant="secondary" isPending={isPending} onPress={letGo}>
            Let these tickets go
          </Button>
        </p>
      )}
      {code === "paymentOpen" && isChecking && (
        <Message isAlert>
          <p>We&apos;re still checking your payment.</p>
        </Message>
      )}
      {code && code !== "paymentOpen" && !isChecking && (
        <Message isAlert>
          <p>We didn&apos;t get an answer. Try again.</p>
        </Message>
      )}
    </>
  );
}
