"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "../../../components/button.tsx";
import { Message } from "../../../components/message.tsx";
import { sendChange } from "../../../lib/send-change.ts";

/** Puts the tickets of an order back on sale. */
export function LetGo({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [hasFailed, setHasFailed] = useState(false);

  const letGo = () =>
    startTransition(async () => {
      setHasFailed(false);
      const { code } = await sendChange(`/api/orders/${orderId}/cancel`);
      // Something else ended it first, or it is being paid. The page shows which.
      if (code && code !== "orderClosed" && code !== "paymentOpen")
        setHasFailed(true);
      router.refresh();
    });

  return (
    <>
      <p>
        <Button variant="secondary" isPending={isPending} onPress={letGo}>
          Let these tickets go
        </Button>
      </p>
      {hasFailed && (
        <Message isAlert>
          <p>We didn&apos;t get an answer. Try again.</p>
        </Message>
      )}
    </>
  );
}
