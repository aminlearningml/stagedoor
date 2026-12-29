"use client";
import { useState } from "react";
import { Button } from "../../../components/button.tsx";
import { Form } from "../../../components/form.tsx";
import { FieldWithButton } from "../../../components/field-with-button.tsx";
import { Status } from "../../../components/status.tsx";
import { TextField } from "../../../components/text-field.tsx";
import { useWords } from "../../../components/visitor.tsx";
import { sendChange } from "../../../lib/send-change.ts";
import { useChange } from "../../use-change.ts";
import { useBasket, type TicketType } from "./basket.tsx";

/** Lowers the prices with a code of the organiser. The backend checks it again with the order. */
export function DiscountCode({
  concertId,
  ticketTypes,
}: {
  concertId: string;
  ticketTypes: TicketType[];
}) {
  const { choose, common } = useWords();
  const { discount, setDiscount } = useBasket(ticketTypes);
  const { isPending, answer, change } = useChange();
  const [typed, setTyped] = useState("");

  if (discount)
    return (
      <FieldWithButton
        button={
          <Button variant="secondary" onPress={() => setDiscount(undefined)}>
            {choose.removeCode}
          </Button>
        }
      >
        <Status tone="good">{choose.codeWorks(discount.code)}</Status>
      </FieldWithButton>
    );

  const use = () =>
    change(async () => {
      const code = typed.trim().toUpperCase();
      if (!code) return undefined;
      const next = await sendChange(`/api/concerts/${concertId}/code`, {
        code,
      });
      if (next.prices) setDiscount({ code, prices: next.prices });
      return next;
    });

  return (
    <Form label={choose.code} onSubmit={use}>
      <FieldWithButton
        button={
          <Button type="submit" variant="secondary" isPending={isPending}>
            {choose.useCode}
          </Button>
        }
      >
        <TextField
          label={choose.code}
          value={typed}
          onChange={setTyped}
          error={
            answer.code &&
            (answer.code === "noAnswer" ? common.noAnswer : choose.codeNotValid)
          }
        />
      </FieldWithButton>
    </Form>
  );
}
