// The one place where the web app turns a moment or an amount into words (conventions, time).

/** Such as "Saturday 10 July 2027", in the time zone of the venue. */
export const formatDay = (moment: string, timeZone: string): string =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(new Date(moment))
    .replace(",", "");

/** Such as "20:30", in the time zone of the venue. */
export const formatTime = (moment: string, timeZone: string): string =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(moment));

/** Such as "Saturday 10 July 2027, 20:30". */
export const formatMoment = (moment: string, timeZone: string): string =>
  `${formatDay(moment, timeZone)}, ${formatTime(moment, timeZone)}`;

export const formatPrice = (cents: number, currency: string): string =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(
    cents / 100,
  );
