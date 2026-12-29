import { expect, test, type Page } from "@playwright/test";
import { fitsAPhone, isAccessible, phone } from "./looks.ts";

// What a concert shows in each situation is tested in apps/web/test/concert-pages.test.ts.

const longName =
  "The Extraordinary Travelling Orchestra of Lost and Found Songs: An Evening of Music for Everyone Who Ever Missed the Last Train Home";

/** Opens a demo concert through the search. */
async function openConcert(page: Page, name: string, search = name) {
  await page.goto(`/?search=${encodeURIComponent(search)}`);
  const link = page.getByRole("main").getByRole("link", { name }).first();
  await page.goto((await link.getAttribute("href"))!);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
}

const row = (page: Page, label: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByText(label, { exact: true }) });

test.describe("on a phone", () => {
  test.use({ viewport: phone });

  test("a concert works", async ({ page }) => {
    await openConcert(page, "Juniper & the Tides");
    await expect(page).toHaveTitle("Juniper & the Tides · Stagedoor demo");
    await isAccessible(page);
    await fitsAPhone(page);
  });

  test("a very long name fits", async ({ page }) => {
    await openConcert(page, longName, "Extraordinary Travelling Orchestra");
    await fitsAPhone(page);
  });

  test("a concert that isn't there is accessible", async ({ page }) => {
    const response = await page.goto("/concerts/nothing-here");
    expect(response?.status()).toBe(404);
    await expect(page.getByText("We can't find this concert.")).toBeVisible();
    await isAccessible(page);
    await fitsAPhone(page);
  });
});

for (const [timezoneId, notes] of [
  ["Pacific/Auckland", 3],
  ["Europe/Amsterdam", 0],
] as const) {
  test.describe(`on a device in ${timezoneId}`, () => {
    test.use({ timezoneId });
    test(`names the zone of the venue ${notes} times`, async ({ page }) => {
      await openConcert(page, "Juniper & the Tides");
      await expect(row(page, "Starts")).toContainText(/\d\d:\d\d/);
      await expect(page.getByText("Amsterdam time")).toHaveCount(notes);
    });
  });
}

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false, timezoneId: "Pacific/Auckland" });
  test("a concert shows its times and prices, and nothing to press that can't work", async ({
    page,
  }) => {
    await openConcert(page, "Juniper & the Tides");
    await expect(row(page, "Starts")).toContainText(/\d\d:\d\d/);
    await expect(page.getByText("Amsterdam time")).toHaveCount(0);
    await expect(page.getByText("€55.00")).toBeVisible();
    await expect(
      page.getByText("Turn on JavaScript to hold tickets."),
    ).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
  });
});
