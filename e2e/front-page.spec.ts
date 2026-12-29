import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const rows = (page: Page) => page.getByRole("main").getByRole("listitem");
const box = (page: Page) =>
  page.getByRole("searchbox", { name: "Name, artist, venue or city" });

test("shows 20 upcoming concerts, and leads to later ones", async ({
  page,
}) => {
  await page.goto("/");
  await expect(rows(page)).toHaveCount(20);
  const firstPage = await rows(page).allInnerTexts();
  await page.getByRole("link", { name: "Later concerts" }).click();
  await expect(page).toHaveURL(/after=/);
  await expect(rows(page).first()).not.toHaveText(firstPage[0] as string);
  await expect(rows(page)).toHaveCount(20);
});

test("searches, opens a concert and goes back, with only a keyboard", async ({
  page,
}) => {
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

test("says what to try when a search finds nothing", async ({ page }) => {
  await page.goto("/?search=xyzzy");
  await expect(
    page.getByText(
      "No concerts found for 'xyzzy'. Check the spelling, or search for a city.",
    ),
  ).toBeVisible();
  await page.getByRole("link", { name: "All concerts" }).click();
  await expect(rows(page)).toHaveCount(20);
});

test("searches without scripts", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    ...(baseURL && { baseURL }),
  });
  const page = await context.newPage();
  await page.goto("/");
  await box(page).fill("wembley");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(rows(page).first()).toContainText("Wembley Stadium, London");
  await context.close();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the list works on a phone, in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 360, height: 640 });
    for (const path of ["/", "/?search=the", "/?search=xyzzy"]) {
      await page.goto(path);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      const width = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(width).toBeLessThanOrEqual(360);
    }
  });
}
