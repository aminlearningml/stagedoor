import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enter } from "../lib/enter.ts";
import { holdTickets } from "../lib/hold.ts";

const two = [{ offerId: "a", orderQuantity: 2 }];
const three = [{ offerId: "a", orderQuantity: 3 }];

/** What a tab remembers. */
function tab() {
  const kept = new Map<string, string>();
  return {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, value: string) => void kept.set(name, value),
    removeItem: (name: string) => void kept.delete(name),
  };
}

let sent: { address: string; key: string | undefined }[];
let answerOrder: () => Response;

beforeEach(() => {
  sent = [];
  answerOrder = () => Response.json({ orderId: "one" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (address: string, init: { body: string }) => {
      const { idempotencyKey } = JSON.parse(init.body) as {
        idempotencyKey?: string;
      };
      sent.push({ address, key: idempotencyKey });
      return address === "/api/orders" ? answerOrder() : Response.json({});
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const keys = () =>
  sent.filter((one) => one.address === "/api/orders").map((one) => one.key);

it("starts a session before it sends the order", async () => {
  expect(await holdTickets("c", two, tab())).toEqual({ orderId: "one" });
  expect(sent.map((one) => one.address)).toEqual([
    "/api/session",
    "/api/orders",
  ]);
});

it("keeps the key until there is an answer", async () => {
  const store = tab();
  answerOrder = () => {
    throw new Error("connection lost");
  };
  expect(await holdTickets("c", two, store)).toEqual({ code: "noAnswer" });
  answerOrder = () => Response.json({ orderId: "one" });
  await holdTickets("c", two, store);
  await holdTickets("c", two, store);
  const [first, retry, next] = keys();
  expect(retry).toBe(first);
  expect(next).not.toBe(first);
});

it("makes a new key for other tickets or another concert", async () => {
  const store = tab();
  answerOrder = () => new Response("broken", { status: 502 });
  await holdTickets("c", two, store);
  await holdTickets("c", three, store);
  await holdTickets("d", three, store);
  expect(new Set(keys()).size).toBe(3);
});

it("starts a new checkout when a retry finds an order that has ended", async () => {
  const store = tab();
  answerOrder = () => {
    throw new Error("connection lost");
  };
  await holdTickets("c", two, store);
  answerOrder = () =>
    keys().length === 2
      ? Response.json({ orderId: "old", hasEnded: true })
      : Response.json({ orderId: "new", hasEnded: false });
  expect(await holdTickets("c", two, store)).toMatchObject({ orderId: "new" });
  const [first, retry, next] = keys();
  expect(retry).toBe(first);
  expect(next).not.toBe(first);
});

it("sends the seats and the code, and keeps the key for them also with spaces", async () => {
  const seats = [{ offerId: "a", orderQuantity: 1, seatIds: ["sea_1"] }];
  const store = tab();
  answerOrder = () => new Response("broken", { status: 502 });
  await holdTickets("c", seats, store, "TWO WORDS");
  await holdTickets("c", seats, store, "TWO WORDS");
  await holdTickets("c", seats, store);
  const [first, retry, withoutCode] = keys();
  expect(retry).toBe(first);
  expect(withoutCode).not.toBe(first);
  const body = JSON.parse(
    vi.mocked(fetch).mock.calls[1]![1]!.body as string,
  ) as object;
  expect(body).toMatchObject({ orderedItem: seats, discountCode: "TWO WORDS" });
});

describe("signing in and up", () => {
  it.each(["sign-in", "sign-up"] as const)(
    "gives a new browser a guest before %s, so the account knows it",
    async (way) => {
      expect(await enter(way, {})).toEqual({});
      expect(sent.map((one) => one.address)).toEqual([
        "/api/session",
        `/api/account/${way}`,
      ]);
    },
  );

  it("goes no further without a guest", async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ code: "noAnswer" }));
    expect(await enter("sign-in", {})).toEqual({ code: "noAnswer" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
