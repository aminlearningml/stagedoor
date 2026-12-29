"use client";
import { ButtonLink } from "../../../components/button.tsx";
import { Message } from "../../../components/message.tsx";
import { NeedsScript } from "../../../components/needs-script.tsx";
import { TicketStepper } from "../../../components/ticket-stepper.tsx";
import {
  TicketTypes,
  TicketTypeRow,
} from "../../../components/ticket-type.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { seatWords } from "../../../lib/order-words.ts";
import { useBasket, type TicketType } from "./basket.tsx";
import { DiscountCode } from "./discount-code.tsx";
import { HoldButton } from "./hold-button.tsx";

/** The ticket types of a concert, where someone chooses how many they want and holds them. */
export function HoldForm({
  concertId,
  ticketTypes,
}: {
  concertId: string;
  ticketTypes: TicketType[];
}) {
  const t = useWords();
  const basket = useBasket(ticketTypes);
  const { choose } = t;

  return (
    <>
      <TicketTypes>
        {ticketTypes.map((type) => {
          const price = basket.priceOf(type);
          const seats = basket.seatsOf(type.id);
          return (
            <TicketTypeRow
              key={type.id}
              name={type.name}
              price={t.price(price, type.priceCurrency)}
              {...(price < type.priceInCents && {
                oldPrice: t.price(type.priceInCents, type.priceCurrency),
              })}
              detail={
                price === type.priceInCents && type.feeInCents > 0
                  ? choose.withFee(t.price(type.feeInCents, type.priceCurrency))
                  : undefined
              }
              seats={
                seatWords(t, seats) ??
                (type.isSeated ? choose.numberedSeats : undefined)
              }
              label={type.label}
            >
              {type.isForSale && (
                <NeedsScript>
                  {type.isSeated ? (
                    <ButtonLink
                      variant="secondary"
                      href={`/concerts/${concertId}/seats?part=${type.id}`}
                    >
                      {seats.length > 0
                        ? choose.changeSeats
                        : choose.chooseSeats}
                    </ButtonLink>
                  ) : (
                    <TicketStepper
                      ticketType={type.name}
                      value={basket.countOf(type.id)}
                      max={basket.room + basket.countOf(type.id)}
                      onChange={(quantity) =>
                        basket.setCount(type.id, quantity)
                      }
                    />
                  )}
                </NeedsScript>
              )}
            </TicketTypeRow>
          );
        })}
      </TicketTypes>
      {ticketTypes.some((type) => type.isForSale) && (
        <NeedsScript
          otherwise={
            <Message>
              <p>{choose.needsScript}</p>
            </Message>
          }
        >
          <DiscountCode concertId={concertId} ticketTypes={ticketTypes} />
          <HoldButton concertId={concertId} ticketTypes={ticketTypes} />
        </NeedsScript>
      )}
    </>
  );
}
