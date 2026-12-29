/// <reference lib="esnext.temporal" />
// The one place that turns a time at a venue into a moment, and back (conventions, time).

/** A time on the clock of a venue, such as "2027-07-10" at "20:00" in Europe/Amsterdam. */
export function momentAt(timeZone: string, day: string, time: string): Date {
  const local = Temporal.PlainDateTime.from(`${day}T${time}`);
  // "reject": a time that the clock change skips or repeats is an error, not a guess.
  const zoned = local.toZonedDateTime(timeZone, { disambiguation: "reject" });
  return new Date(zoned.epochMilliseconds);
}

/** The day that it is at this moment at the venue, moved by a number of days. */
export function dayAt(timeZone: string, moment: Date, plusDays = 0): string {
  return Temporal.Instant.fromEpochMilliseconds(moment.getTime())
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .add({ days: plusDays })
    .toString();
}

/** The next day on which the clock of this zone changes. */
export function nextClockChange(timeZone: string, moment: Date): string {
  const change = Temporal.Instant.fromEpochMilliseconds(moment.getTime())
    .toZonedDateTimeISO(timeZone)
    .getTimeZoneTransition("next");
  if (!change) throw new Error(`The clock of ${timeZone} never changes`);
  return change.toPlainDate().toString();
}

/** Such as "Saturday 10 July 2027", on the calendar of the venue, in the words of the locale. */
export const dayInWords = (
  locale: string,
  timeZone: string,
  moment: Date,
): string =>
  new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(moment)
    .replace(",", "");

/** Such as "20:00", on the clock of the venue. */
export const timeInWords = (
  locale: string,
  timeZone: string,
  moment: Date,
): string =>
  new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(moment);
