"use client";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/button.tsx";
import { Message } from "../../../components/message.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { sendChange } from "../../../lib/send-change.ts";
import { useChange } from "../../use-change.ts";

/** Puts the tickets of an order back on sale. */
export function LetGo({
  orderId,
  isChecking,
}: {
  orderId: string;
  /** While we don't know what happened to a payment, the tickets stay held. */
  isChecking: boolean;
}) {
  const { common, order, pay } = useWords();
  const router = useRouter();
  const { isPending, answer, change } = useChange();

  const letGo = () =>
    change(async () => {
      const next = await sendChange(`/api/orders/${orderId}/cancel`);
      router.refresh();
      // orderClosed: something else ended it first, and the page shows what.
      return next.code === "orderClosed" ? undefined : next;
    });

  return (
    <>
      {!isChecking && (
        <Button
          variant="secondary"
          isWide
          isPending={isPending}
          onPress={letGo}
        >
          {pay.letGo}
        </Button>
      )}
      {answer.code === "paymentOpen" && isChecking && (
        <Message isAlert>
          <p>{order.stillChecking}</p>
        </Message>
      )}
      {answer.code && answer.code !== "paymentOpen" && !isChecking && (
        <Message isAlert>
          <p>{common.noAnswer}</p>
        </Message>
      )}
    </>
  );
}
