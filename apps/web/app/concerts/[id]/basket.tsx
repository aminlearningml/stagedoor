"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { PlannedSeat } from "../../../components/seat-plan.tsx";
import type { Choice } from "../../../lib/hold.ts";

/** At most this many in one order (RFC-002). The backend decides. */
export const mostTickets = 10;

export interface TicketType {
  id: string;
  name: string;
  priceInCents: number;
  feeInCents: number;
  priceCurrency: string;
  isForSale: boolean;
  isSeated: boolean;
  /** Its label, if there is something to say. */
  label: ReactNode;
}

interface Discount {
  code: string;
  /** What each ticket type costs with it, by its ID. */
  prices: Record<string, number>;
}

interface Chosen {
  counts: Record<string, number>;
  seats: Record<string, PlannedSeat[]>;
  discount?: Discount | undefined;
}

const nothing: Chosen = { counts: {}, seats: {} };

const BasketContext = createContext<{
  chosen: Chosen;
  setChosen: (change: (now: Chosen) => Chosen) => void;
}>({ chosen: nothing, setChosen: () => {} });

/**
 * Remembers what someone chose for one concert, on its page and on the page with the seats. So
 * one order can have both, and one code counts for all of it.
 */
export function Basket({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState(nothing);
  return (
    <BasketContext value={{ chosen, setChosen }}>{children}</BasketContext>
  );
}

export function useBasket(ticketTypes: TicketType[]) {
  const { chosen, setChosen } = useContext(BasketContext);
  const { counts, seats, discount } = chosen;
  const priceOf = (type: TicketType) =>
    discount?.prices[type.id] ?? type.priceInCents;
  const picked = ticketTypes
    .filter((type) => type.isForSale)
    .map((type) => ({
      ...type,
      seats: seats[type.id] ?? [],
      quantity: type.isSeated
        ? (seats[type.id]?.length ?? 0)
        : (counts[type.id] ?? 0),
    }))
    .filter((type) => type.quantity > 0);
  const count = picked.reduce((total, type) => total + type.quantity, 0);
  return {
    discount,
    priceOf,
    count,
    room: mostTickets - count,
    totalInCents: picked.reduce(
      (total, type) => total + type.quantity * priceOf(type),
      0,
    ),
    choices: picked.map((type): Choice => ({
      offerId: type.id,
      orderQuantity: type.quantity,
      ...(type.isSeated && { seatIds: type.seats.map((seat) => seat.id) }),
    })),
    countOf: (typeId: string) => counts[typeId] ?? 0,
    seatsOf: (typeId: string) => seats[typeId] ?? [],
    setCount: (typeId: string, quantity: number) =>
      setChosen((now) => ({
        ...now,
        counts: { ...now.counts, [typeId]: quantity },
      })),
    setDiscount: (next: Discount | undefined) =>
      setChosen((now) => ({ ...now, discount: next })),
    /** Two ticket types can share an area, so a seat leaves the other one. */
    toggleSeat: (typeId: string, seat: PlannedSeat) =>
      setChosen((now) => {
        const isChosen = now.seats[typeId]?.some((one) => one.id === seat.id);
        const without = Object.fromEntries(
          Object.entries(now.seats).map(([id, list]) => [
            id,
            list.filter((one) => one.id !== seat.id),
          ]),
        );
        return {
          ...now,
          seats: isChosen
            ? without
            : { ...without, [typeId]: [...(without[typeId] ?? []), seat] },
        };
      }),
    forgetSeats: () => setChosen((now) => ({ ...now, seats: {} })),
  };
}
