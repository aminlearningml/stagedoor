"use client";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { Column, Columns } from "../../../../components/columns.tsx";
import { Message } from "../../../../components/message.tsx";
import { SeatPlan } from "../../../../components/seat-plan.tsx";
import { Select } from "../../../../components/select.tsx";
import { useWords } from "../../../../components/visitor.tsx";
import { seatWords } from "../../../../lib/order-words.ts";
import type { Seat } from "../../../../lib/seats.ts";
import { useBasket, type TicketType } from "../basket.tsx";
import { HoldButton } from "../hold-button.tsx";

/** Chooses exact seats in one part of the hall at a time. */
export function SeatChooser({
  concertId,
  ticketTypes,
  partId,
  seats,
  takenIds,
}: {
  concertId: string;
  ticketTypes: TicketType[];
  /** The ticket type whose part of the hall is shown. */
  partId: string;
  seats: Seat[];
  takenIds: string[];
}) {
  const t = useWords();
  const router = useRouter();
  const basket = useBasket(ticketTypes);
  const taken = useMemo(() => new Set(takenIds), [takenIds]);
  const parts = ticketTypes.filter((type) => type.isSeated && type.isForSale);
  const chosen = basket.seatsOf(partId);
  const all = parts
    .map((type) => ({ ...type, words: seatWords(t, basket.seatsOf(type.id)) }))
    .filter((type) => type.words);

  return (
    <Columns>
      <Column isMain>
        <Select
          label={t.seats.part}
          options={parts.map((type) => ({
            value: type.id,
            label: `${type.name}, ${t.price(basket.priceOf(type), type.priceCurrency)}`,
          }))}
          value={partId}
          onChange={(next) =>
            router.replace(`/concerts/${concertId}/seats?part=${next}`, {
              scroll: false,
            })
          }
        />
        <SeatPlan
          seats={seats}
          takenIds={taken}
          chosenIds={new Set(chosen.map((seat) => seat.id))}
          onToggle={(seat) => {
            const isChosen = chosen.some((one) => one.id === seat.id);
            if (isChosen || basket.room > 0) basket.toggleSeat(partId, seat);
          }}
        />
        <p>{t.seats.planHint}</p>
      </Column>
      <Column>
        {/* Read aloud when it changes. */}
        <div aria-live="polite">
          <Message>
            {all.length === 0 && <p>{t.seats.none}</p>}
            {all.map((type) => (
              <p key={type.id}>
                <strong>{type.name}</strong>: {type.words}
              </p>
            ))}
            <p>{t.seats.note}</p>
          </Message>
        </div>
        <HoldButton concertId={concertId} ticketTypes={ticketTypes} />
      </Column>
    </Columns>
  );
}
