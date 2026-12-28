// One line of JSON per event. Only IDs, never names, addresses or tokens (docs/conventions.md).
export function log(
  level: "info" | "error",
  message: string,
  fields: object = {},
): void {
  console.log(
    JSON.stringify({
      time: new Date().toISOString(),
      level,
      message,
      ...fields,
    }),
  );
}

export const errorText = (error: unknown): string =>
  error instanceof Error ? (error.stack ?? error.message) : String(error);
