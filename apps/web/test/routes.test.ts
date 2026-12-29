import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as letGo } from "../app/api/orders/[id]/cancel/route.ts";
import { POST as sendAgain } from "../app/api/orders/[id]/confirmation/route.ts";
import { POST as pay } from "../app/api/orders/[id]/pay/route.ts";
import { POST as hold } from "../app/api/orders/route.ts";
import { POST as startSession } from "../app/api/session/route.ts";
import { POST as askRefund } from "../app/api/orders/[id]/refund/route.ts";
import { POST as takeBack } from "../app/api/refund-requests/[id]/withdraw/route.ts";
import { POST as useCode } from "../app/api/concerts/[id]/code/route.ts";
import { GET as openLink } from "../app/orders/[id]/open/route.ts";
import { backendAnswers } from "./visit.ts";

/** The cookies that came with the request, and those that the answer sets. */
const cookies = new Map<string, string>();
const setCookies: { name: string; value: string; options: object }[] = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookies.has(name) ? { value: cookies.get(name) } : undefined,
    set: (name: string, value: string, options: object) =>
      void setCookies.push({ name, value, options }),
  }),
}));

beforeEach(() => {
  cookies.clear();
  setCookies.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const props = { params: Promise.resolve({ id: "ord_1" }) };
const change = (origin?: string, body: object = {}) =>
  new Request("http://inside:3000/api", {
    method: "POST",
    headers: { host: "stagedoor.example", ...(origin && { origin }) },
    body: JSON.stringify(body),
  });
const ourSite = "https://stagedoor.example";

/** Every change that a browser can ask for, with the name that the backend knows it by. */
const changes = [
  ["StartGuestSession", (request: Request) => startSession(request)],
  ["PlaceOrder", (request: Request) => hold(request)],
  ["CancelOrder", (request: Request) => letGo(request, props)],
  ["PayOrder", (request: Request) => pay(request, props)],
  ["ResendConfirmation", (request: Request) => sendAgain(request, props)],
  ["RequestRefund", (request: Request) => askRefund(request, props)],
  ["WithdrawRefundRequest", (request: Request) => takeBack(request, props)],
] as const;

describe.each(changes.slice(1))(
  "%s of someone who is signed in",
  (name, send) => {
    const tokenFor = async (currentUser: object | string | null) => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      cookies.set("session", "my-guest");
      cookies.set("dashboardSession", "my-account");
      const asked = backendAnswers({
        CurrentUser:
          typeof currentUser === "string" ? currentUser : { currentUser },
        [name]: "notFound",
      });
      await send(change(ourSite));
      return asked
        .filter((one) => one.name === name)
        .map((one) => one.headers.get("authorization"));
    };

    it("is for their own account, but for the guest with a demo account", async () => {
      expect(await tokenFor({ isShared: false })).toEqual([
        "Bearer my-account",
      ]);
      expect(await tokenFor({ isShared: true })).toEqual(["Bearer my-guest"]);
      // Their session is over.
      expect(await tokenFor(null)).toEqual(["Bearer my-guest"]);
    });

    it("isn't sent as the guest when we can't tell who they are", async () => {
      expect(await tokenFor("internal")).toEqual([]);
    });
  },
);

it("asks for the money of these tickets, for this reason", async () => {
  const asked = backendAnswers({
    RequestRefund: { requestRefund: { id: "r" } },
  });
  const input = { ticketIds: ["tkt_1"], reason: "ill" };
  await askRefund(change(ourSite, input), props);
  expect(asked[0]!.variables).toEqual({
    input: { orderId: "ord_1", ...input },
  });
});

it("takes no code from another site", async () => {
  const asked = backendAnswers({});
  const answer = await useCode(change("https://elsewhere.example"), props);
  expect(answer.status).toBe(403);
  expect(asked).toEqual([]);
});

describe.each(changes)("%s", (name, send) => {
  it.each([["https://elsewhere.example"], [undefined]])(
    "is refused from %s, also for a guest, and never reaches the backend",
    async (origin) => {
      cookies.set("session", "my-token");
      const asked = backendAnswers({});
      expect((await send(change(origin))).status).toBe(403);
      expect(asked).toEqual([]);
      expect(setCookies).toEqual([]);
    },
  );

  it("is asked for as the guest whose cookie came along, and as nobody else", async () => {
    // The backend knows whose order it is, and says no.
    const asked = backendAnswers({ [name]: "notFound" });
    cookies.set("session", "my-token");
    const refused = await send(change(ourSite, { token: "of-another" }));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ code: "notFound" });
    cookies.clear();
    await send(change(ourSite));
    expect(asked.map((one) => [one.name, one.headers.get("authorization")]))
      // Without a cookie, also not with the link of an email.
      .toEqual([
        [name, "Bearer my-token"],
        [name, null],
      ]);
  });
});

it("doesn't take the link of an email for a guest", async () => {
  cookies.set("link", "a-code");
  const asked = backendAnswers({ ResendConfirmation: "unauthenticated" });
  const answer = await sendAgain(change(ourSite), props);
  expect(await answer.json()).toEqual({ code: "unauthenticated" });
  expect(asked[0]!.headers.get("x-link-code")).toBeNull();
  expect(asked[0]!.headers.get("authorization")).toBeNull();
});

it.each([
  ["a new visitor", ourSite, undefined, true],
  ["a visitor without HTTPS", "http://stagedoor.example", undefined, false],
  // Whose 7 days start again, or whose session is over and gets a new token.
  ["a guest who comes back", ourSite, "old", true],
])("keeps the session of %s in a cookie", async (_who, site, token, secure) => {
  if (token) cookies.set("session", token);
  const expires = "2027-07-17T18:00:00.000Z";
  const asked = backendAnswers({
    StartGuestSession: { startGuestSession: { token: "new", expires } },
  });
  expect((await startSession(change(site))).status).toBe(200);
  expect(asked[0]!.headers.get("authorization")).toBe(
    token ? `Bearer ${token}` : null,
  );
  expect(setCookies).toEqual([
    {
      name: "session",
      value: "new",
      options: {
        expires: new Date(expires),
        httpOnly: true,
        sameSite: "lax",
        secure,
        path: "/",
      },
    },
  ]);
});

describe("holding tickets", () => {
  it.each([
    ["paymentDue", false],
    ["paid", false],
    ["expired", true],
    ["cancelled", true],
  ])(
    "answers with an order that is %s, ended: %s",
    async (status, hasEnded) => {
      backendAnswers({
        PlaceOrder: { placeOrder: { id: "ord_1", orderStatus: status } },
      });
      const answer = await hold(change(ourSite));
      expect(await answer.json()).toEqual({ orderId: "ord_1", hasEnded });
    },
  );

  it("names the order of a guest who already holds tickets", async () => {
    cookies.set("session", "my-token");
    const asked = backendAnswers({
      PlaceOrder: "alreadyHolding",
      OpenOrder: { openOrder: { id: "ord_9" } },
    });
    const answer = await hold(change(ourSite, { musicEventId: "con_1" }));
    expect(await answer.json()).toEqual({
      code: "alreadyHolding",
      orderId: "ord_9",
    });
    expect(asked[1]!.variables).toEqual({ musicEventId: "con_1" });
  });
});

describe("the link in an email", () => {
  it.each([
    ["?code=Abc_1-2", "Abc_1-2"],
    ["", "none"],
    ["?code=", "none"],
    ["?code=%0d%0aa=b", "none"],
    [`?code=${"a".repeat(101)}`, "none"],
  ])(
    "with %j goes on without its code, which is kept as %s",
    async (search, kept) => {
      const asked = backendAnswers({});
      const answer = await openLink(
        new Request(`http://inside:3000/orders/ord_1/open${search}`),
        props,
      );
      expect(answer.status).toBe(303);
      expect(answer.headers.get("location")).toBe("/orders/ord_1");
      expect(answer.headers.get("referrer-policy")).toBe("no-referrer");
      expect(setCookies).toEqual([
        {
          name: "link",
          value: kept,
          options: {
            httpOnly: true,
            sameSite: "lax",
            secure: false,
            path: "/orders/ord_1",
          },
        },
      ]);
      // So a program that checks links in emails changes nothing.
      expect(asked).toEqual([]);
    },
  );
});

describe("a discount code", () => {
  it("gives the lower price of each ticket type", async () => {
    const offers = [{ offerId: "off_1", priceInCents: 4311 }];
    const asked = backendAnswers({
      DiscountedOffers: { discountedOffers: offers },
    });
    const answer = await useCode(change(ourSite, { code: "SPRING10" }), props);
    expect(await answer.json()).toEqual({ prices: { off_1: 4311 } });
    expect(asked[0]!.variables).toEqual({
      musicEventId: "ord_1",
      code: "SPRING10",
    });
  });

  it("that doesn't work says so", async () => {
    backendAnswers({ DiscountedOffers: { discountedOffers: null } });
    const answer = await useCode(change(ourSite, { code: "NOPE" }), props);
    expect(await answer.json()).toEqual({ code: "codeNotValid" });
  });
});
