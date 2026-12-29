"use client";
import { useSyncExternalStore } from "react";
import { formatMoment, formatTime } from "../lib/format.ts";

const never = () => () => {};

/** A time in the visitor's own zone, such as "20:14". Only their device knows that zone. */
export function LocalTime({
  moment,
  hasDay = false,
}: {
  moment: string;
  /** Also the day, for something that wasn't just now. */
  hasDay?: boolean;
}) {
  const format = hasDay ? formatMoment : formatTime;
  const words = useSyncExternalStore(
    never,
    () => format(moment, Intl.DateTimeFormat().resolvedOptions().timeZone),
    () => `${format(moment, "UTC")} UTC`,
  );
  return <time dateTime={moment}>{words}</time>;
}
