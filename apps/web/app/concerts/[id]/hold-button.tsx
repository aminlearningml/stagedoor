"use client";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/button.tsx";
import { Message } from "../../../components/message.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { holdTickets } from "../../../lib/hold.ts";
import type { ChangeAnswer } from "../../../lib/send-change.ts";
import type { Words } from "../../../lib/texts/index.ts";
import { useChange } from "../../use-change.ts";
import { mostTickets, useBasket, type TicketType } from "./basket.tsx";

/** Holds everything that someone chose for this concert, and says what it costs. */
export function HoldButton({
  concertId,
  ticketTypes,
}: {
  concertId: string;
  ticketTypes: TicketType[];
}) {
  const t = useWords();
  const router = useRouter();
  const basket = useBasket(ticketTypes);
  const { isPending, answer, change } = useChange();
  const { count, totalInCents, choices, discount } = basket;
  const currency = ticketTypes[0]?.priceCurrency;
  if (!currency) return null;

  const hold = () =>
    change(async () => {
      const next = await holdTickets(
        concertId,
        choices,
        tabStorage(),
        discount?.code,
      );
      if (!next.code && next.orderId) {
        router.push(`/orders/${next.orderId}`);
        return undefined;
      }
      if (next.code === "seatTaken") basket.forgetSeats();
      // Shows what is left. The web app keeps a concert for 10 seconds, so this can lag a little.
      if (next.code !== "noAnswer") router.refresh();
      return next;
    });

  return (
    <>
      <Button
        isWide
        isDisabled={count === 0}
        isPending={isPending}
        onPress={hold}
      >
        {count === 0
          ? t.choose.hold
          : t.choose.holdThese(count, t.price(totalInCents, currency))}
      </Button>
      {count === 0 && <p>{t.choose.upTo(mostTickets)}</p>}
      {answer.code && <Refusal answer={answer} />}
    </>
  );
}

/** Why these tickets could not be held. Exported for its test. */
export function Refusal({
  answer: { code, orderId },
}: {
  answer: ChangeAnswer;
}) {
  const { choose } = useWords();
  const refused: Words["choose"]["refused"] & Record<string, string> =
    choose.refused;
  return (
    <Message isAlert>
      <p>{refused[code ?? "other"] ?? refused.other}</p>
      {code === "alreadyHolding" && (
        <TextLink href={orderId ? `/orders/${orderId}` : "/orders"}>
          {choose.toOrder}
        </TextLink>
      )}
    </Message>
  );
}

/** What this tab remembers. Some browsers refuse that, and then a refresh forgets it. */
function tabStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  try {
    return window.sessionStorage;
  } catch {
    return forgetful;
  }
}

const kept = new Map<string, string>();
const forgetful = {
  getItem: (name: string) => kept.get(name) ?? null,
  setItem: (name: string, value: string) => void kept.set(name, value),
  removeItem: (name: string) => void kept.delete(name),
};
