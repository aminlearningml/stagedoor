/** One line of JSON per event. Only IDs, never an address or what an email says. */
export function logError(
  message: string,
  error: unknown,
  fields: object = {},
): void {
  console.log(
    JSON.stringify({
      time: new Date().toISOString(),
      level: "error",
      message,
      ...fields,
      error: error instanceof Error ? error.stack : String(error),
    }),
  );
}
