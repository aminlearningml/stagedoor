import type { Email } from "./store.ts";

const slowMs = 60_000;

/** Only made-up addresses, so nobody mistakes this for a way to send real email. */
export const isAddress = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9._+-]{1,64}@example\.com$/i.test(value);

/** What happens to an email, and when. The address decides (RFC-003). */
export function deliveryOf({ to, dateAccepted }: Email) {
  const address = to.toLowerCase();
  const wait = address === "slow@example.com" ? slowMs : 0;
  return {
    outcome: address === "bounce@example.com" ? "bounced" : "delivered",
    time: Date.parse(dateAccepted) + wait,
  } as const;
}
