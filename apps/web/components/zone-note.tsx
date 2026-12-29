"use client";
import { useSyncExternalStore } from "react";
import { useWords } from "./visitor.tsx";

const subscribe = () => () => {};
const zoneOfDevice = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Says whose time is shown, such as "Amsterdam time", when the device is in another zone.
 * Only the browser knows that, so without scripts only this is missing.
 */
export function ZoneNote({ timeZone }: { timeZone: string }) {
  const { common } = useWords();
  const own = useSyncExternalStore(subscribe, zoneOfDevice, () => timeZone);
  if (own === timeZone) return null;
  const city = timeZone.split("/").at(-1)?.replaceAll("_", " ");
  return <span>{common.localTime(city ?? timeZone)}</span>;
}
