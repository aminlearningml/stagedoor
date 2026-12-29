"use client";
import { useState } from "react";
import { SeatPlan } from "../../components/seat-plan.tsx";

const seats = ["A", "B"].flatMap((rowName, y) =>
  Array.from({ length: 6 }, (_, x) => ({
    id: `${rowName}${x}`,
    rowName,
    seatNumber: x + 1,
    x,
    y,
    isAccessible: y === 0 && x === 0,
  })),
);

/** A plan needs someone to remember which seats are chosen. */
export function SeatSample() {
  const [chosenIds, setChosenIds] = useState(new Set(["B1"]));
  return (
    <SeatPlan
      seats={seats}
      takenIds={new Set(["A2", "A3"])}
      chosenIds={chosenIds}
      onToggle={({ id }) =>
        setChosenIds(
          (now) =>
            new Set(
              now.has(id) ? [...now].filter((one) => one !== id) : [...now, id],
            ),
        )
      }
    />
  );
}
