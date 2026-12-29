import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AccountPage from "../app/account/page.tsx";
import SignInPage from "../app/sign-in/page.tsx";
import SignUpPage from "../app/sign-up/page.tsx";
import type { Account } from "../lib/session.ts";
import { backendAnswers, shown } from "./visit.ts";

const cookies = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookies.has(name) ? { value: cookies.get(name) } : undefined,
  }),
}));
// Next.js gives these only to a page that it shows itself.
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
}));
vi.mock("../components/logo.tsx", () => ({ Logo: () => null }));

beforeEach(() => {
  cookies.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function visitAccount(more: Partial<Account> = {}) {
  cookies.set("dashboardSession", "my-account");
  const currentUser: Account = {
    id: "usr_1",
    name: "Ben Jansen",
    email: "ben@example.com",
    language: "en",
    isShared: false,
    organizationRole: [],
    platformRole: null,
    ...more,
  };
  backendAnswers({ CurrentUser: { currentUser } });
  return shown(await AccountPage());
}

const roleAt = (name: string, roleName: string) => ({
  roleName,
  permissions: [] as string[],
  organizer: { id: "org_1", name },
});

it("lets an own account start an organiser and change its password", async () => {
  const { words, buttons } = await visitAccount();
  expect(words).toContain("Ben Jansen ben@example.com");
  expect(buttons).toEqual(["Sign out", "Start selling", "Change password"]);
});

it("starts no second organiser, but someone who works for another still can", async () => {
  const owner = await visitAccount({
    organizationRole: [roleAt("Olga Presents", "owner")],
  });
  expect(owner.rows).toEqual(["Olga Presents Owner"]);
  expect(owner.buttons).not.toContain("Start selling");
  const manager = await visitAccount({
    organizationRole: [roleAt("Olga Presents", "eventManager")],
  });
  expect(manager.buttons).toContain("Start selling");
});

it("explains what a demo account can't do", async () => {
  const { words, buttons, link } = await visitAccount({
    isShared: true,
    platformRole: { roleName: "admin", permissions: [] },
  });
  expect(words).toContain("This is a demo account");
  expect(words).toContain("Stagedoor Admin");
  expect(buttons).toEqual(["Sign out"]);
  expect(link("Create an account")).toBe("/sign-up");
});

it("asks someone without a session to sign in, and leads back", async () => {
  await expect(AccountPage()).rejects.toMatchObject({
    digest: expect.stringContaining("/sign-in?next=%2Faccount") as string,
  });
});

const demoAccount = {
  name: "Femke de Wit",
  email: "owner@example.com",
  passphrase: "public",
  roleName: "owner",
  organizer: { name: "Lantaarn Live" },
};

it("offers the demo accounts next to signing in", async () => {
  backendAnswers({ DemoAccounts: { demoAccounts: [demoAccount] } });
  const { rows, html, link } = shown(
    await SignInPage({ searchParams: Promise.resolve({ next: "/orders" }) }),
  );
  expect(rows).toEqual(["Femke de Wit Owner, Lantaarn Live Use"]);
  expect(html).toContain('type="password"');
  // Without scripts, no password can end up in an address.
  expect(html).toContain('method="post"');
  expect(html).not.toMatch(/<input[^>]* name=/);
  expect(link("Create an account")).toBe("/sign-up?next=%2Forders");
});

it("never leads to another site", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  // Also without the demo accounts, someone can sign in.
  backendAnswers({ DemoAccounts: "internal" });
  const { link, buttons } = shown(
    await SignInPage({
      searchParams: Promise.resolve({ next: "//elsewhere.example" }),
    }),
  );
  expect(link("Create an account")).toBe("/sign-up?next=%2Faccount");
  expect(buttons).toEqual(["Sign in"]);
});

it("asks about the orders without a number when it can't count them", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  cookies.set("session", "my-guest");
  backendAnswers({ Orders: "internal" });
  const page = await SignUpPage({ searchParams: Promise.resolve({}) });
  expect(shown(page).words).toContain(
    "Put all my orders from this browser in my account",
  );
});

it.each([
  [0, null, undefined],
  [1, null, "Put my order from this browser in my account"],
  [2, null, "Put my 2 orders from this browser in my account"],
  [20, "more", "Put all my orders from this browser in my account"],
])(
  "asks about %i orders of the guest, with later page %j",
  async (count, nextCursor, question) => {
    cookies.set("session", "my-guest");
    const orders = Array.from({ length: count }, () => ({}));
    backendAnswers({ Orders: { orders: { orders, nextCursor } } });
    const { html, words } = shown(
      await SignUpPage({ searchParams: Promise.resolve({}) }),
    );
    expect(html.includes('type="checkbox"')).toBe(question !== undefined);
    if (question) expect(words).toContain(question);
  },
);
