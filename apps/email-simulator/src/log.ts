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
      error: errorText(error),
    }),
  );
}

/** Also its causes: a failed fetch says only there why it failed. */
function errorText(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const own = error.stack ?? error.message;
  return error.cause ? `${own}\ncaused by: ${errorText(error.cause)}` : own;
}
