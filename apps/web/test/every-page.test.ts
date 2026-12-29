import { createElement } from "react";
import { expect, it, vi } from "vitest";
import RootLayout, { metadata } from "../app/layout.tsx";
import NotFound from "../app/not-found.tsx";
import { shown } from "./visit.ts";

// Next.js makes the font and the picture when it builds the web app.
vi.mock("geist/font/sans", () => ({ GeistSans: { variable: "geist" } }));
vi.mock("../components/logo.tsx", () => ({ Logo: () => null }));

it("says on every page that it is a demo, and leads to your orders and emails", () => {
  const { html, words, buttons, link } = shown(
    RootLayout({ children: createElement(NotFound) }),
  );
  expect(html).toContain('<aside aria-label="About this website">');
  expect(words).toMatch(
    /^This is a demo website for learning\. The concerts are made up, and no tickets are really sold\./,
  );
  // There is no way to close it.
  expect(buttons).toEqual([]);
  expect(words).toContain("We can't find this page.");
  expect(link("My orders")).toBe("/orders");
  expect(link("Demo inbox")).toBe("/inbox");
});

it("says demo in every title, and asks search engines to list no page", () => {
  expect(metadata.title).toEqual({
    default: "Stagedoor demo",
    template: "%s · Stagedoor demo",
  });
  expect(metadata.robots).toEqual({ index: false, follow: false });
});
