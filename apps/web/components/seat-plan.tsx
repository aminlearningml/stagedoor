"use client";
import { useRef, useState, type KeyboardEvent } from "react";
import { useWords } from "./visitor.tsx";
import styles from "./seat-plan.module.css";

export interface PlannedSeat {
  id: string;
  rowName: string;
  seatNumber: number;
  x: number;
  y: number;
  isAccessible: boolean;
}

const steps: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * The seats of one part of a hall, where someone presses the ones they want. The arrow keys move
 * from seat to seat, so Tab doesn't have to pass a thousand of them.
 */
export function SeatPlan({
  seats,
  takenIds,
  chosenIds,
  onToggle,
}: {
  seats: PlannedSeat[];
  takenIds: ReadonlySet<string>;
  chosenIds: ReadonlySet<string>;
  onToggle: (seat: PlannedSeat) => void;
}) {
  const { seats: t } = useWords();
  const plan = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<string>();
  const start =
    seats.find((seat) => seat.id === current) ??
    seats.find((seat) => !takenIds.has(seat.id)) ??
    seats[0];
  const rows = Map.groupBy(
    seats.toSorted((a, b) => a.y - b.y || a.x - b.x),
    (seat) => seat.y,
  );

  function move(event: KeyboardEvent) {
    const step = steps[event.key];
    if (!step || !start) return;
    event.preventDefault();
    // The nearest seat on that side, because a plan can have holes in it.
    const [right, down] = step;
    const distance = (seat: PlannedSeat) =>
      Math.abs(seat.x - start.x) + Math.abs(seat.y - start.y);
    const next = seats
      .filter((seat) =>
        right
          ? seat.y === start.y && (seat.x - start.x) * right > 0
          : (seat.y - start.y) * down > 0,
      )
      .toSorted((a, b) => distance(a) - distance(b))[0];
    if (!next) return;
    setCurrent(next.id);
    plan.current
      ?.querySelector<HTMLElement>(`[data-seat="${CSS.escape(next.id)}"]`)
      ?.focus();
  }

  return (
    <div className={styles.whole}>
      <section ref={plan} aria-label={t.plan} className={styles.scroll}>
        <div className={styles.plan}>
          <p className={styles.stage}>
            <span className={styles.stageName}>{t.stage}</span>
          </p>
          {[...rows].map(([y, row]) => (
            <div key={y} className={styles.row}>
              <span className={styles.rowName} aria-hidden="true">
                {row[0]!.rowName}
              </span>
              {row.map((seat) => {
                const isTaken = takenIds.has(seat.id);
                const isChosen = chosenIds.has(seat.id);
                return (
                  <button
                    key={seat.id}
                    type="button"
                    data-seat={seat.id}
                    // Its place on the plan. The first column has the names of the rows.
                    style={{ gridColumn: seat.x + 2 }}
                    className={styles.seat}
                    tabIndex={seat.id === start?.id ? 0 : -1}
                    aria-label={[
                      t.seat(seat.rowName, seat.seatNumber),
                      ...(isTaken ? [t.taken] : []),
                      ...(seat.isAccessible ? [t.wheelchair] : []),
                    ].join(", ")}
                    aria-pressed={isChosen}
                    // Not "disabled": the arrow keys must still be able to pass it.
                    aria-disabled={isTaken && !isChosen}
                    onKeyDown={move}
                    onClick={() => {
                      setCurrent(seat.id);
                      if (!isTaken || isChosen) onToggle(seat);
                    }}
                  >
                    {isTaken && !isChosen ? (
                      <svg
                        className={styles.cross}
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <path d="M4 4l8 8M12 4l-8 8" />
                      </svg>
                    ) : (
                      seat.seatNumber
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </section>
      <ul className={styles.legend} aria-hidden="true">
        <li>
          <span className={styles.seat} /> {t.free}
        </li>
        <li>
          <span className={styles.seat} data-look="chosen" /> {t.chosen}
        </li>
        <li>
          <span className={styles.seat} data-look="taken" /> {t.taken}
        </li>
      </ul>
    </div>
  );
}
