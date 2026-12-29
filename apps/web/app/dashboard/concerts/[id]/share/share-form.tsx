"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "../../../../../components/button.tsx";
import { Choice } from "../../../../../components/choice.tsx";
import { Form } from "../../../../../components/form.tsx";
import {
  SeatPlan,
  type PlannedSeat,
} from "../../../../../components/seat-plan.tsx";
import { Select } from "../../../../../components/select.tsx";
import { TextField } from "../../../../../components/text-field.tsx";
import { useWords } from "../../../../../components/visitor.tsx";
import type { TicketInvitationKind } from "../../../../../generated/graphql.ts";
import { seatWords } from "../../../../../lib/order-words.ts";
import { sendChange } from "../../../../../lib/send-change.ts";
import { NewLink } from "../../../../new-link.tsx";
import { useChange } from "../../../../use-change.ts";
import { fieldKey, Refusal } from "../../../change-button.tsx";

/** Makes a link to unsold tickets, and shows it once. */
export function ShareForm({
  path,
  offers,
  offerId,
  priceCurrency,
  most,
  plan,
  closedIds,
}: {
  /** The address of this page, which gets the ticket type for its seats. */
  path: string;
  offers: { id: string; name: string; priceInCents: number }[];
  /** The chosen ticket type. Undefined when nothing can be shared now. */
  offerId: string | undefined;
  priceCurrency: string;
  /** How many tickets one link can have now. */
  most: number;
  /** Only for a ticket type with numbered seats. */
  plan: { seats: PlannedSeat[]; takenIds: string[] } | undefined;
  /** The links that don't work any more. */
  closedIds: string[];
}) {
  const t = useWords();
  const o = t.organizer.share;
  const router = useRouter();
  const { isPending, answer, change } = useChange();
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<TicketInvitationKind>("gift");
  const [typedCount, setCount] = useState("1");
  const [seats, setSeats] = useState<PlannedSeat[]>([]);
  const [made, setMade] = useState<{
    id: string;
    name: string;
    code: string;
  }>();
  const taken = useMemo(() => new Set(plan?.takenIds), [plan]);

  const count = plan ? seats.length : Math.min(Number(typedCount), most);
  const offer = offers.find((one) => one.id === offerId);
  const errorAt = (field: string) =>
    answer.field && fieldKey(answer.field) === field
      ? t.organizer.fields[field]
      : undefined;

  const make = () =>
    change(async () => {
      if (plan && count === 0)
        return { code: "invalidInput", field: "seatIds" };
      const result = await sendChange("/api/organizer/share", {
        offerId,
        kind,
        label,
        ticketCount: String(count),
        ...(plan && { seatIds: seats.map((seat) => seat.id) }),
      });
      if (result.linkCode && result.linkId) {
        setMade({
          id: result.linkId,
          name: label.trim(),
          code: result.linkCode,
        });
        setLabel("");
      }
      // Also after a no: someone else may have a seat.
      if (!result.field) setSeats([]);
      router.refresh();
      return result;
    });

  return (
    <>
      {made && !closedIds.includes(made.id) && (
        <NewLink path="/tickets-for-you" name={made.name} code={made.code} />
      )}
      {offer && (
        <Form label={o.newTitle} onSubmit={make}>
          <TextField
            label={o.forWhom}
            hint={o.forWhomHint}
            value={label}
            onChange={setLabel}
            error={errorAt("label")}
          />
          <Select
            label={o.type}
            options={offers.map(({ id, name }) => ({ value: id, label: name }))}
            value={offer.id}
            onChange={(next) => {
              setSeats([]);
              router.replace(`${path}?type=${next}`, { scroll: false });
            }}
          />
          {plan ? (
            <>
              <p>{o.seats(most)}</p>
              <SeatPlan
                seats={plan.seats}
                takenIds={taken}
                chosenIds={new Set(seats.map((seat) => seat.id))}
                onToggle={(seat) =>
                  setSeats((now) =>
                    now.some((one) => one.id === seat.id)
                      ? now.filter((one) => one.id !== seat.id)
                      : now.length < most
                        ? [...now, seat]
                        : now,
                  )
                }
              />
              <p aria-live="polite">{seatWords(t, seats) ?? t.seats.none}</p>
            </>
          ) : (
            <Select
              label={o.count}
              options={Array.from({ length: most }, (_, index) => ({
                value: String(index + 1),
                label: String(index + 1),
              }))}
              value={String(count)}
              onChange={setCount}
            />
          )}
          <Choice
            label={o.kind}
            options={[
              { value: "gift", label: o.gift },
              {
                value: "paid",
                label: o.paid(
                  t.price(
                    offer.priceInCents * Math.max(count, 1),
                    priceCurrency,
                  ),
                ),
              },
            ]}
            value={kind}
            onChange={setKind}
          />
          <Button type="submit" isPending={isPending}>
            {o.make}
          </Button>
          {answer.field !== "label" && <Refusal answer={answer} />}
        </Form>
      )}
    </>
  );
}
