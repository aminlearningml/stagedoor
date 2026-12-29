import { expect, test, type Page } from "@playwright/test";
import { fitsAPhone, isAccessible, phone, tabTo } from "./looks.ts";

// What the list shows in each situation is tested in apps/web/test/concert-pages.test.ts, and
// its pages and search in apps/backend/test/find-a-concert.test.ts.

const rows = (page: Page) => page.getByRole("main").getByRole("listitem");
const box = (page: Page) =>
  page.getByRole("searchbox", { name: "Name, artist, venue or city" });

test("searches with Enter, opens a concert and goes back", async ({ page }) => {
  await page.goto("/");
  await box(page).focus();
  await page.keyboard.type("neon paradiso");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\?search=neon\+paradiso/);
  await expect(rows(page)).toHaveCount(1);

  await page.getByRole("link", { name: "Néon Sauvage" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Néon Sauvage",
  );

  await page.goBack();
  await expect(box(page)).toHaveValue("neon paradiso");
  await expect(rows(page)).toHaveCount(1);
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });
  test("searches", async ({ page }) => {
    await page.goto("/");
    await box(page).fill("wembley");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(rows(page).first()).toContainText("Wembley Stadium, London");
  });
});

test("keeps a search as it was typed, and empties the box on the way back to all concerts", async ({
  page,
}) => {
  // Signs that mean something in an address, in HTML and in a search.
  const search = `100% "live_' <b> & #1`;
  await page.goto("/");
  await box(page).fill(search);
  await box(page).press("Enter");
  await expect(
    page.getByText(
      `No concerts found for '${search}'. Check the spelling, or search for a city.`,
    ),
  ).toBeVisible();
  await expect(box(page)).toHaveValue(search);
  await page.goBack();
  await expect(box(page)).toHaveValue("");
  await expect(rows(page)).toHaveCount(20);

  await page.goForward();
  await expect(box(page)).toHaveValue(search);
  await page.getByRole("link", { name: "All concerts" }).click();
  await expect(box(page)).toHaveValue("");
  await expect(rows(page)).toHaveCount(20);
});

test.describe("on a phone", () => {
  test.use({ viewport: phone });

  test("the list works", async ({ page }) => {
    for (const path of ["/", "/?search=the", "/?search=xyzzy"]) {
      await page.goto(path);
      await isAccessible(page);
      await fitsAPhone(page);
    }
  });

  test("the whole journey works with only a keyboard", async ({ page }) => {
    await page.goto("/");
    const firstPage = await rows(page).allInnerTexts();
    await tabTo(page, page.getByRole("link", { name: "Later concerts" }));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/after=/);
    await expect(rows(page).first()).not.toHaveText(firstPage[0]!);
    const laterPage = page.url();

    await tabTo(page, rows(page).first().getByRole("link"));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/concerts\//);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(laterPage);
    await page.goForward();
    await expect(page).toHaveURL(/\/concerts\//);

    await tabTo(page, page.getByRole("link", { name: "All concerts" }));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/");
    await tabTo(page, box(page));
    await page.keyboard.type("neon paradiso");
    await tabTo(page, page.getByRole("button", { name: "Search" }));
    await page.keyboard.press("Enter");
    await expect(rows(page)).toHaveCount(1);
    await tabTo(page, page.getByRole("link", { name: "All concerts" }));
    await page.keyboard.press("Enter");
    await expect(rows(page)).toHaveCount(20);
  });
});
