import { sendChange, type ChangeAnswer } from "./send-change.ts";

export interface Choice {
  offerId: string;
  orderQuantity: number;
  /** Only for numbered seats: as many as orderQuantity. */
  seatIds?: string[];
}

/**
 * Holds tickets, from the browser. The key says which attempt this is, so that a retry never
 * holds twice (ADR-004). It stays in this tab until there is an answer, also after a refresh.
 */
export async function holdTickets(
  musicEventId: string,
  choices: Choice[],
  store: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  discountCode?: string,
): Promise<ChangeAnswer> {
  const place = `hold ${musicEventId}`;
  const content = JSON.stringify([choices, discountCode]);
  // Other tickets are another attempt. If the first one did succeed, the backend says so.
  // A key has no spaces, but what comes after it can have them.
  const kept = store.getItem(place) ?? "";
  const known = kept.slice(0, Math.max(0, kept.indexOf(" ")));
  const key = known && kept === `${known} ${content}` ? known : newKey();
  store.setItem(place, `${key} ${content}`);

  const session = await startGuest();
  if (session.code) return session;
  const answer = await sendChange("/api/orders", {
    idempotencyKey: key,
    musicEventId,
    orderedItem: choices,
    ...(discountCode && { discountCode }),
  });
  if (answer.code !== "noAnswer") store.removeItem(place);
  // The lost answer was about an order that has ended since. So this is a new checkout, and
  // its key is new, because we just forgot the old one (ADR-004).
  if (answer.hasEnded && key === known)
    return holdTickets(musicEventId, choices, store, discountCode);
  return answer;
}

/** Gives this browser a guest, or keeps the one it has. */
export const startGuest = (): Promise<ChangeAnswer> =>
  inTurn(() => sendChange("/api/session"));

// Not crypto.randomUUID, which a browser has only on HTTPS and on your own computer.
const newKey = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

/** One tab at a time. Otherwise two tabs could each become a guest, and one loses its order. */
const inTurn = <Answer>(work: () => Promise<Answer>): Promise<Answer> =>
  // A browser has locks only on HTTPS and on your own computer.
  "locks" in navigator
    ? navigator.locks.request("guest-session", work)
    : work();
