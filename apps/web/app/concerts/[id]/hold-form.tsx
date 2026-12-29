"use client";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "../../../components/button.tsx";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { OrderSummary } from "../../../components/order-summary.tsx";
import { RowList } from "../../../components/row-list.tsx";
import { TextLink } from "../../../components/text-link.tsx";
import { TicketStepper } from "../../../components/ticket-stepper.tsx";
import { formatPrice } from "../../../lib/format.ts";
import { holdTickets } from "../../../lib/hold.ts";
import type { ChangeAnswer } from "../../../lib/send-change.ts";
import styles from "./hold-form.module.css";

/** At most this many in one order (RFC-002). The backend decides. */
const mostTickets = 10;

export interface TicketType {
  id: string;
  name: string;
  priceInCents: number;
  priceCurrency: string;
  isForSale: boolean;
  /** Its label, if there is something to say. */
  label: ReactNode;
}

/** The ticket types of a concert, where someone chooses how many they want and holds them. */
export function HoldForm({
  concertId,
  ticketTypes,
}: {
  concertId: string;
  ticketTypes: TicketType[];
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [isPending, setIsPending] = useState(false);
  const [answer, setAnswer] = useState<ChangeAnswer>({});

  const forSale = ticketTypes.filter((type) => type.isForSale);
  const picked = forSale
    .map((type) => ({ ...type, quantity: chosen[type.id] ?? 0 }))
    .filter((type) => type.quantity > 0);
  const count = picked.reduce((total, type) => total + type.quantity, 0);
  const totalInCents = picked.reduce(
    (total, type) => total + type.quantity * type.priceInCents,
    0,
  );
  const currency = forSale[0]?.priceCurrency;

  async function hold() {
    setIsPending(true);
    setAnswer({});
    const next = await holdTickets(
      concertId,
      picked.map((type) => ({
        offerId: type.id,
        orderQuantity: type.quantity,
      })),
      tabStorage(),
    );
    if (!next.code && next.orderId) {
      // It stays busy until the order page is there.
      router.push(`/orders/${next.orderId}`);
      return;
    }
    setAnswer(next);
    setIsPending(false);
    // Shows what is left. The web app keeps a concert for 10 seconds, so this can lag a little.
    if (next.code !== "noAnswer") router.refresh();
  }

  return (
    <>
      <RowList
        rows={ticketTypes.map((type) => ({
          label: type.name,
          value: (
            <div className={styles.value}>
              <span>
                {type.label}{" "}
                {formatPrice(type.priceInCents, type.priceCurrency)}
              </span>
              {type.isForSale && (
                <NeedsScript>
                  <TicketStepper
                    ticketType={type.name}
                    value={chosen[type.id] ?? 0}
                    max={mostTickets - count + (chosen[type.id] ?? 0)}
                    onChange={(quantity) =>
                      setChosen((now) => ({ ...now, [type.id]: quantity }))
                    }
                  />
                </NeedsScript>
              )}
            </div>
          ),
        }))}
      />
      {currency && (
        <NeedsScript
          otherwise={
            <Message>
              <p>Turn on JavaScript to hold tickets.</p>
            </Message>
          }
        >
          {/* Read aloud when it changes. */}
          <div aria-live="polite">
            {count > 0 ? (
              <OrderSummary
                lines={picked.map((type) => ({
                  ticketType: type.name,
                  quantity: type.quantity,
                  price: formatPrice(
                    type.quantity * type.priceInCents,
                    currency,
                  ),
                }))}
                total={formatPrice(totalInCents, currency)}
              />
            ) : (
              <p>Choose up to {mostTickets} tickets.</p>
            )}
          </div>
          <p>
            <Button
              isDisabled={count === 0}
              isPending={isPending}
              onPress={() => void hold()}
            >
              Hold tickets
            </Button>
          </p>
        </NeedsScript>
      )}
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
  return (
    <Message isAlert>
      <p>{words(code)}</p>
      {code === "alreadyHolding" && (
        <TextLink href={orderId ? `/orders/${orderId}` : "/orders"}>
          Go to your order
        </TextLink>
      )}
    </Message>
  );
}

function words(code: string | undefined): string {
  switch (code) {
    case "soldOut":
      return "Not enough tickets left. Choose fewer, or another type.";
    case "notForSale":
    case "notFound":
      return "These tickets aren't on sale any more.";
    case "alreadyHolding":
      return "You already hold tickets for this concert.";
    case "noAnswer":
      return "We didn't get an answer. Press \"Hold tickets\" again. You won't hold them twice.";
    default:
      return "We couldn't hold these tickets. Reload the page and try again.";
  }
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
