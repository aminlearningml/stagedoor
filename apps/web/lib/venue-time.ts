// An organiser types times on the clock of the venue, and the backend wants a moment in UTC.

const clock = (moment: number, timeZone: string): string => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(moment));
  const part = (type: string) => parts.find((one) => one.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
};

/** What the clock of the venue says at a moment, as a date and time field has it. */
export const venueClock = (moment: string, timeZone: string): string =>
  clock(Date.parse(moment), timeZone);

/**
 * The moment at which the clock of the venue says this, such as "2027-07-10T20:30". Null when
 * that is no time, also one that the clock skips. A time that happens twice is the first one.
 */
export function venueMoment(local: string, timeZone: string): string | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local)) return null;
  const asUtc = Date.parse(`${local}Z`);
  if (Number.isNaN(asUtc)) return null;
  const day = 86_400_000;
  // The difference with UTC before and after a change of the clock.
  const found = [asUtc - day, asUtc + day]
    .map((near) => asUtc - (Date.parse(`${clock(near, timeZone)}Z`) - near))
    .filter((moment) => clock(moment, timeZone) === local);
  return found.length ? new Date(Math.min(...found)).toISOString() : null;
}

/** The day before or after, as a date field has it. */
export const shiftDay = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
