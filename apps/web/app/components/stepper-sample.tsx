"use client";
import { useState } from "react";
import { TicketStepper } from "../../components/ticket-stepper.tsx";

/** A stepper needs someone to remember its number. */
export function StepperSample() {
  const [value, setValue] = useState(2);
  return (
    <TicketStepper
      ticketType="Standing"
      value={value}
      max={10}
      onChange={setValue}
    />
  );
}
