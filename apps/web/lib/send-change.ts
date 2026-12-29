/** What our own server answered. "noAnswer" means that the change may have been made. */
export interface ChangeAnswer {
  code?: string;
  /** The field with a mistake, such as "passphrase". */
  field?: string;
  orderId?: string | null;
  musicEventId?: string;
  hasEnded?: boolean;
  organizerId?: string;
  /** The code of a new link, which we show once, and the ID of that link. */
  linkCode?: string;
  linkId?: string;
  /** What each ticket type costs with a discount code, by its ID. */
  prices?: Record<string, number>;
  /** What support or admin searched for. Null when there is none. */
  account?: import("./admin.ts").FoundAccount | null;
  order?: import("./admin.ts").FoundOrder | null;
}

/** Sends a change from the browser to our own server. Never throws. */
export async function sendChange(
  address: string,
  body: object = {},
): Promise<ChangeAnswer> {
  try {
    const response = await fetch(address, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    return (await response.json()) as ChangeAnswer;
  } catch {
    return { code: "noAnswer" };
  }
}
