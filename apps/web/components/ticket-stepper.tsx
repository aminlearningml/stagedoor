"use client";
import { Button, Group, Input, NumberField } from "react-aria-components";
import styles from "./ticket-stepper.module.css";

/** Chooses how many tickets of one type. */
export function TicketStepper({
  ticketType,
  value,
  max,
  onChange,
}: {
  ticketType: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <NumberField
      aria-label={`Number of tickets: ${ticketType}`}
      value={value}
      minValue={0}
      maxValue={max}
      // An empty field is no number, and means no tickets.
      onChange={(next) => onChange(Number.isNaN(next) ? 0 : next)}
    >
      <Group className={styles.group}>
        <Button slot="decrement" className={styles.step}>
          −
        </Button>
        <Input
          className={styles.input}
          // React Aria waits until you leave the field. The total and the button can't.
          onInput={(event) => {
            const typed = event.currentTarget.value.trim();
            if (/^\d+$/.test(typed)) onChange(Math.min(Number(typed), max));
          }}
        />
        <Button slot="increment" className={styles.step}>
          +
        </Button>
      </Group>
    </NumberField>
  );
}
