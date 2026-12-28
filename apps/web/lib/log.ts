// One line of JSON per event, with the cause of an error. Never what a visitor sent.
export function logError(message: string, fields: object): void {
  console.log(
    JSON.stringify({
      time: new Date().toISOString(),
      level: "error",
      message,
      ...fields,
    }),
  );
}
