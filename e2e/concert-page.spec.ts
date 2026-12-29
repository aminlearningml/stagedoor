import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import pg from "pg";

/** The address of a demo concert. The front page that links to it comes next. */
async function addressOf(name: string): Promise<string> {
  const client = new pg.Client({
    connectionString: process.env["DATABASE_URL"],
  });
  await client.connect();
  const { rows } = await client.query<{ id: string }>(
    'select "id" from "MusicEvent" where "name" = $1 order by "startDate" limit 1',
    [name],
  );
  await client.end();
  return `/concerts/${rows[0]?.id}`;
}

test("shows a concert with its ticket types and prices", async ({ page }) => {
  await page.goto(await addressOf("Juniper & the Tides"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Juniper & the Tides",
  );
  await expect(page.getByText("This is a demo website")).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Early bird standing" }),
  ).toContainText("Sale ended");
  await expect(
    page.getByRole("listitem").filter({ hasText: "Balcony seat" }),
  ).toContainText("€55.00");
  await expect(page).toHaveTitle("Juniper & the Tides · Stagedoor demo");
});

test("says that it can't find a concert", async ({ page }) => {
  const response = await page.goto("/concerts/nothing-here");
  expect(response?.status()).toBe(404);
  await expect(page.getByText("We can't find this concert.")).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`a concert works on a phone, in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto(await addressOf("Juniper & the Tides"));
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(width).toBeLessThanOrEqual(360);
  });
}
