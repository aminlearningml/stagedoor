import { GraphQLError, GraphQLScalarType } from "graphql";

/** A moment, always in UTC (conventions, time). */
export const dateTime = new GraphQLScalarType<Date, string>({
  name: "DateTime",
  coerceOutputValue: (value) => (value as Date).toISOString(),
  coerceInputValue(value) {
    const moment = typeof value === "string" ? readMoment(value) : undefined;
    if (!moment) throw new GraphQLError("Not a moment in UTC");
    return moment;
  },
});

/** Undefined for anything but a moment in UTC that exists, such as 2027-07-10T18:00:00Z. */
export function readMoment(text: string): Date | undefined {
  // No year 0: PostgreSQL can't read it.
  if (!/^(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,9})?Z$/.test(text))
    return undefined;
  const moment = new Date(text);
  // JavaScript turns 30 February into 2 March. Then the text comes back different.
  if (
    Number.isNaN(moment.getTime()) ||
    moment.toISOString().slice(0, 19) !== text.slice(0, 19)
  )
    return undefined;
  return moment;
}
