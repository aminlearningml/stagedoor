import { afterEach, expect, it, vi } from "vitest";
import RootLayout, { metadata } from "../app/layout.tsx";
import NotFound from "../app/not-found.tsx";
import { backendAnswers, shown } from "./visit.ts";

// Next.js makes the font and the picture when it builds the web app.
vi.mock("geist/font/sans", () => ({ GeistSans: { variable: "geist" } }));
/** The session of someone who is signed in, when there is one. */
let account: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "dashboardSession" && account ? { value: account } : undefined,
  }),
}));
afterEach(() => {
  account = undefined;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
vi.mock("../components/logo.tsx", () => ({ Logo: () => null }));

it("says on every page that it is a demo, and leads to your orders and emails", async () => {
  const { html, words, buttons, link } = shown(
    await RootLayout({ children: await NotFound() }),
  );
  expect(html).toContain('<aside aria-label="About this website">');
  expect(words).toMatch(
    /^This is a demo website for learning\. The concerts are made up, and no tickets are really sold\./,
  );
  // There is no way to close it.
  expect(buttons).toEqual([]);
  expect(words).toContain("We can't find this page.");
  expect(link("Sign in")).toBe("/sign-in");
  expect(link("My tickets")).toBe("/orders");
  expect(link("Demo inbox")).toBe("/inbox");
});

it("says demo in every title, and asks search engines to list no page", () => {
  expect(metadata.title).toEqual({
    default: "Stagedoor demo",
    template: "%s · Stagedoor demo",
  });
  expect(metadata.robots).toEqual({ index: false, follow: false });
});

const visit = async () =>
  shown(await RootLayout({ children: await NotFound() }));

it("leads someone who is signed in to their account, and still works without an answer", async () => {
  account = "my-account";
  backendAnswers({ CurrentUser: { currentUser: { isShared: false } } });
  expect((await visit()).link("My account")).toBe("/account");
  backendAnswers({ CurrentUser: { currentUser: null } });
  expect((await visit()).link("Sign in")).toBe("/sign-in");
  vi.spyOn(console, "log").mockImplementation(() => {});
  backendAnswers({ CurrentUser: "internal" });
  expect((await visit()).link("Sign in")).toBe("/sign-in");
});
