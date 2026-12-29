import { GraphQLScalarType } from "graphql";

/** Only ever given to the caller, so it needs no way to read one. */
export const dateTime = new GraphQLScalarType<never, string>({
  name: "DateTime",
  coerceOutputValue: (value) => (value as Date).toISOString(),
});
