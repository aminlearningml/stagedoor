"use client";
import { useSyncExternalStore } from "react";
import { formatTime } from "../lib/format.ts";

const never = () => () => {};

/** A time in the visitor's own zone, such as "20:14". Only their device knows that zone. */
export function LocalTime({ moment }: { moment: string }) {
  const words = useSyncExternalStore(
    never,
    () => formatTime(moment, Intl.DateTimeFormat().resolvedOptions().timeZone),
    () => `${formatTime(moment, "UTC")} UTC`,
  );
  return <time dateTime={moment}>{words}</time>;
}
