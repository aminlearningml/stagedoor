// The one place where the web app turns a moment or an amount into words (conventions, time).

/** The formats of one language, such as "en-GB". */
export function formatsIn(locale: string) {
  const day = (moment: string, timeZone: string): string =>
    new Intl.DateTimeFormat(locale, {
      timeZone,
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    })
      .format(new Date(moment))
      .replace(",", "");

  const time = (moment: string, timeZone: string): string =>
    new Intl.DateTimeFormat(locale, {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(moment));

  return {
    /** Such as "Saturday 10 July 2027", in the time zone of the venue. */
    day,
    /** Such as "20:30", in the time zone of the venue. */
    time,
    /** Such as "Saturday 10 July 2027, 20:30". */
    moment: (moment: string, timeZone: string): string =>
      `${day(moment, timeZone)}, ${time(moment, timeZone)}`,
    price: (cents: number, currency: string): string =>
      new Intl.NumberFormat(locale, { style: "currency", currency }).format(
        cents / 100,
      ),
  };
}
