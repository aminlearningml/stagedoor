import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createOrganizer } from "../app/api/account/organizer/route.ts";
import { POST as askLink } from "../app/api/account/password-link/route.ts";
import { POST as changePassword } from "../app/api/account/password/route.ts";
import { POST as signIn } from "../app/api/account/sign-in/route.ts";
import { POST as signOut } from "../app/api/account/sign-out/route.ts";
import { POST as signUp } from "../app/api/account/sign-up/route.ts";
import { GET as openLink } from "../app/reset-password/route.ts";
import { POST as savePassword } from "../app/reset-password/save/route.ts";
import { nextPath } from "../lib/next-path.ts";
import { backendAnswers } from "./visit.ts";

/** The cookies that came with the request, and what the answer does with them. */
const cookies = new Map<string, string>();
const kept: { name: string; value: string; options: object }[] = [];
const deleted: unknown[] = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookies.has(name) ? { value: cookies.get(name) } : undefined,
    set: (name: string, value: string, options: object) =>
      void kept.push({ name, value, options }),
    delete: (what: unknown) => void deleted.push(what),
  }),
}));

beforeEach(() => {
  cookies.clear();
  kept.length = 0;
  deleted.length = 0;
  cookies.set("session", "my-guest");
  cookies.set("dashboardSession", "my-account");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const ourSite = "https://stagedoor.example";
const change = (body: object = {}, origin?: string) =>
  new Request("http://inside:3000/api", {
    method: "POST",
    headers: { host: "stagedoor.example", ...(origin && { origin }) },
    body: JSON.stringify(body),
  });

const expires = "2027-07-17T18:00:00.000Z";
const session = { token: "new", expires };

/** Every change, with whose token goes along: the guest, the account or nobody. */
const changes = [
  ["SignIn", signIn, "Bearer my-guest"],
  ["SignUp", signUp, "Bearer my-guest"],
  ["ChangePassword", changePassword, "Bearer my-account"],
  ["CreateOrganizer", createOrganizer, "Bearer my-account"],
  ["RequestPasswordReset", askLink, null],
  ["ResetPassword", savePassword, null],
] as const;

/** A sign-up says yes or no about the orders of the guest. */
const noOrders = { addsGuestOrders: false };

describe.each(changes)("%s", (name, send, token) => {
  it.each([["https://elsewhere.example"], [undefined]])(
    "is refused from %s, and never reaches the backend",
    async (origin) => {
      const asked = backendAnswers({});
      expect((await send(change({}, origin))).status).toBe(403);
      expect(asked).toEqual([]);
      expect(kept).toEqual([]);
    },
  );

  it("sends the right session, and keeps nothing after a no", async () => {
    const asked = backendAnswers({ [name]: "tooManyAttempts" });
    vi.spyOn(console, "log").mockImplementation(() => {});
    const answer = await send(change(noOrders, ourSite));
    expect(await answer.json()).toEqual({ code: "tooManyAttempts" });
    expect(asked).toHaveLength(1);
    expect(asked[0]!.headers.get("authorization")).toBe(token);
    expect(kept).toEqual([]);
    expect(deleted).toEqual([]);
  });
});

it("is refused to sign out from another site", async () => {
  const asked = backendAnswers({});
  expect((await signOut(change({}, "https://a.example"))).status).toBe(403);
  expect(asked).toEqual([]);
  expect(deleted).toEqual([]);
});

const accountCookie = {
  name: "dashboardSession",
  value: "new",
  options: {
    expires: new Date(expires),
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    path: "/",
  },
};

it("keeps the session of who signs in where scripts can't read it, next to the guest", async () => {
  backendAnswers({ SignIn: { signIn: session } });
  const answer = await signIn(change({ email: "ben@example.com" }, ourSite));
  expect(await answer.text()).toBe("{}");
  expect(kept).toEqual([accountCookie]);
  expect(deleted).toEqual([]);
});

it("keeps the guest for the longer time that signing up gives it", async () => {
  backendAnswers({
    SignUp: { signUp: session },
    StartGuestSession: {
      startGuestSession: { token: "my-guest", expires: "2027-10-01T00:00:00Z" },
    },
  });
  expect(
    await (await signUp(change({ addsGuestOrders: true }, ourSite))).text(),
  ).toBe("{}");
  expect(kept).toEqual([
    accountCookie,
    expect.objectContaining({
      name: "session",
      value: "my-guest",
      options: expect.objectContaining({
        expires: new Date("2027-10-01T00:00:00Z"),
      }) as object,
    }),
  ]);
});

it("has an account also when the guest gets no longer time", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  backendAnswers({
    SignUp: { signUp: session },
    StartGuestSession: "internal",
  });
  expect(
    (await signUp(change({ addsGuestOrders: true }, ourSite))).status,
  ).toBe(200);
  expect(kept).toEqual([accountCookie]);
});

it("names the field with a mistake", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      errors: [{ extensions: { code: "invalidInput", field: "passphrase" } }],
    }),
  );
  vi.stubEnv("BACKEND_URL", "http://backend");
  const answer = await signUp(change({ addsGuestOrders: true }, ourSite));
  expect(await answer.json()).toEqual({
    code: "invalidInput",
    field: "passphrase",
  });
});

it.each([
  ["an answer", { signOut: true }],
  ["no answer", "internal"],
])("signs out in this browser after %s", async (_what, answer) => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  const asked = backendAnswers({ SignOut: answer });
  expect((await signOut(change({}, ourSite))).status).toBe(200);
  expect(asked[0]!.headers.get("authorization")).toBe("Bearer my-account");
  // The guest stays.
  expect(deleted).toEqual(["dashboardSession"]);
});

describe("the link for a new password", () => {
  it("goes on without its code, which only pages below it get", async () => {
    const asked = backendAnswers({});
    const answer = await openLink(
      new Request("http://inside:3000/reset-password?code=Abc_1-2"),
    );
    expect(answer.status).toBe(303);
    expect(answer.headers.get("location")).toBe("/reset-password/new");
    expect(answer.headers.get("referrer-policy")).toBe("no-referrer");
    expect(kept).toEqual([
      {
        name: "resetCode",
        value: "Abc_1-2",
        options: {
          httpOnly: true,
          sameSite: "lax",
          secure: false,
          path: "/reset-password",
        },
      },
    ]);
    // So a program that checks links in emails uses nothing up.
    expect(asked).toEqual([]);
  });

  it("keeps its code only for HTTPS when the browser came over HTTPS", async () => {
    await openLink(
      new Request("http://inside:3000/reset-password?code=Abc_1-2", {
        headers: { "x-forwarded-proto": "https" },
      }),
    );
    expect(kept[0]!.options).toMatchObject({ secure: true });
  });

  it("uses the code of the cookie, never one of the browser, and forgets it", async () => {
    cookies.set("resetCode", "Abc_1-2");
    const asked = backendAnswers({ ResetPassword: { resetPassword: true } });
    const body = { newPassphrase: "a new one", code: "of-another" };
    expect((await savePassword(change(body, ourSite))).status).toBe(200);
    expect(asked[0]!.variables).toEqual({
      input: { code: "Abc_1-2", newPassphrase: "a new one" },
    });
    expect(deleted).toEqual([{ name: "resetCode", path: "/reset-password" }]);
  });
});

it.each([
  ["/orders", "/orders"],
  ["/join/team", "/join/team"],
  ["/tickets-for-you/ticket", "/tickets-for-you/ticket"],
  ["/orders/ord_12ab", "/orders/ord_12ab"],
  ["/dashboard/concerts/con_1", "/dashboard/concerts/con_1"],
  ["https://elsewhere.example", "/account"],
  ["//elsewhere.example", "/account"],
  ["/\\elsewhere.example", "/account"],
  ["/orders//elsewhere.example", "/account"],
  ["/orders/../api/session", "/account"],
  ["/api/session", "/account"],
  ["/orders\n", "/account"],
  ["javascript:alert(1)", "/account"],
  [["/orders", "/orders"], "/account"],
  [undefined, "/account"],
])("after signing in, %j leads to %s", (wanted, path) => {
  expect(nextPath(wanted)).toBe(path);
});

const signUpAfter = (count: number) =>
  backendAnswers({
    Orders: {
      orders: { orders: Array.from({ length: count }), nextCursor: null },
    },
    SignUp: { signUp: session },
    StartGuestSession: { startGuestSession: session },
  });

describe("signing up without an answer about the orders of the guest", () => {
  const input = { name: "Ana", email: "ana@example.com", passphrase: "long" };
  it("asks when there are orders now, because a no is for ever", async () => {
    const asked = signUpAfter(1);
    const answer = await signUp(change(input, ourSite));
    expect(await answer.json()).toEqual({ code: "ordersNotAsked" });
    expect(asked.map((one) => one.name)).toEqual(["Orders"]);
    expect(kept).toEqual([]);
  });

  it("goes on when there are none", async () => {
    const asked = signUpAfter(0);
    expect((await signUp(change(input, ourSite))).status).toBe(200);
    expect(asked[1]!.variables).toEqual({
      input: { ...input, addsGuestOrders: false },
    });
  });

  it("does nothing when it can't know", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const asked = backendAnswers({ Orders: "internal" });
    expect((await signUp(change(input, ourSite))).status).toBe(502);
    expect(asked).toHaveLength(1);
  });
});

it("changes the password with both passwords, and nothing else that came along", async () => {
  const input = { currentPassphrase: "old", newPassphrase: "new" };
  const asked = backendAnswers({ ChangePassword: { changePassword: true } });
  await changePassword(change({ ...input, userId: "usr_2" }, ourSite));
  expect(asked[0]!.variables).toEqual({ input });
});
