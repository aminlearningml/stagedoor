import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import pg from "pg";

const rows = (page: Page) => page.getByRole("main").getByRole("listitem");
const box = (page: Page) =>
  page.getByRole("searchbox", { name: "Name, artist, venue or city" });

async function ask<Row extends pg.QueryResultRow>(
  sql: string,
  values: string[] = [],
): Promise<Row[]> {
  const client = new pg.Client({
    connectionString: process.env["DATABASE_URL"],
  });
  await client.connect();
  const result = await client.query<Row>(sql, values);
  await client.end();
  return result.rows;
}

/** A demo concert with a name that only one concert has. */
async function demo(name: string) {
  const [concert] = await ask<{
    id: string;
    startDate: Date;
    timeZone: string;
  }>(
    `select 'musicEvent_' || replace(e."id"::text, '-', '') as "id", e."startDate", p."timeZone" from "MusicEvent" e join "Place" p on p."id" = e."placeId" where e."name" = $1 order by e."startDate" limit 1`,
    [name],
  );
  return concert!;
}

/** Searches for a demo concert, and gives its place in the list. */
async function found(page: Page, name: string) {
  const concert = await demo(name);
  await page.goto(`/?search=${encodeURIComponent(name)}`);
  const row = rows(page).filter({
    has: page.locator(`a[href="/concerts/${concert.id}"]`),
  });
  await expect(row).toBeVisible();
  return { ...concert, row };
}

const dayAt = (moment: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(moment)
    .replace(",", "");

/** Presses Tab until the focus is there, as a visitor without a mouse would. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 40; presses++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((one) => one === document.activeElement)) break;
  }
  await expect(target).toBeFocused();
}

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

test("lists every upcoming concert once, soonest first, up to a last page", async ({
  page,
}) => {
  const expected = await ask<{ id: string }>(
    `select 'musicEvent_' || replace(e."id"::text, '-', '') as "id" from "MusicEvent" e where "datePublished" <= now() and "startDate" > now() order by "startDate", e."id"`,
  );
  const later = page.getByRole("link", { name: "Later concerts" });
  const seen: string[] = [];
  await page.goto("/");
  for (;;) {
    await expect(rows(page).first()).toBeVisible();
    const addresses = await rows(page)
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
    expect(addresses.length).toBeLessThanOrEqual(20);
    seen.push(...addresses);
    if ((await later.count()) === 0) break;
    const before = page.url();
    await later.click();
    await expect(page).not.toHaveURL(before);
  }
  expect(seen).toEqual(expected.map(({ id }) => `/concerts/${id}`));
});

test("keeps the search on the way to later results", async ({ page }) => {
  await page.goto("/?search=a");
  await expect(rows(page)).toHaveCount(20);
  const firstResults = await rows(page).allInnerTexts();
  await page.getByRole("link", { name: "Later concerts" }).click();
  await expect(page).toHaveURL(/search=a&after=/);
  await expect(box(page)).toHaveValue("a");
  await expect(rows(page).first()).not.toHaveText(firstResults[0] as string);
});

for (const [name, venue, price] of [
  ["Vantablack Disco", "Bowery Ballroom, New York", "US$30.00"],
  ["The Paper Lanterns", "AFAS Live, Amsterdam", "€45.00"],
  ["Old Harbour Ensemble", "Paradiso, Amsterdam", "€27.50"],
] as const) {
  test(`shows the date, venue, city and lowest price of ${name} in the list`, async ({
    page,
  }) => {
    const { row, startDate, timeZone } = await found(page, name);
    await expect(row).toContainText(name);
    await expect(row).toContainText(dayAt(startDate, timeZone));
    await expect(row).toContainText(venue);
    await expect(row).toContainText(`From ${price}`);
  });
}

for (const [name, label] of [
  ["Néon Sauvage", "Sold out"],
  ["Saltmarsh Radio", "Few left"],
  ["Gravel Choir", "Cancelled"],
  ["Océane Marais", "New date"],
] as const) {
  test(`says "${label}" for ${name} in the list`, async ({ page }) => {
    const { row } = await found(page, name);
    await expect(row.getByText(label, { exact: true })).toBeVisible();
  });
}

test("doesn't call a concert sold out in the list when only one ticket type is", async ({
  page,
}) => {
  const { row } = await found(page, "Kestrel Avenue");
  await expect(row).not.toContainText("Sold out");
});

test("says that a concert is postponed in the list, without its old date", async ({
  page,
}) => {
  const { row, startDate, timeZone } = await found(page, "Sunder Lane");
  await expect(row.getByText("Postponed", { exact: true })).toBeVisible();
  await expect(row).not.toContainText(dayAt(startDate, timeZone));
});

test("shows the date of the venue in the list, on a device far away", async ({
  browser,
}) => {
  const context = await browser.newContext({ timezoneId: "Pacific/Auckland" });
  const page = await context.newPage();
  const { row, startDate, timeZone } = await found(page, "Vantablack Disco");
  await expect(row).toContainText(dayAt(startDate, timeZone));
  await context.close();
});

test("gives a concert the same drawing in the list as on its page, which a screen reader skips", async ({
  page,
}) => {
  const { row, id } = await found(page, "Old Harbour Ensemble");
  const drawing = await row.locator("svg").innerHTML();
  await expect(page.getByRole("main").getByRole("img")).toHaveCount(0);
  await page.goto(`/concerts/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.getByRole("main").locator("svg").innerHTML()).toBe(drawing);
});

test("shows a search with signs in it as it was typed", async ({ page }) => {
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
});

test("empties the box on the way back from a search to all concerts", async ({
  page,
}) => {
  await page.goto("/");
  await box(page).fill("wembley");
  await box(page).press("Enter");
  await expect(page).toHaveURL(/search=wembley/);
  await page.goBack();
  await expect(box(page)).toHaveValue("");
  await expect(rows(page)).toHaveCount(20);

  await page.goForward();
  await expect(box(page)).toHaveValue("wembley");
  await page.getByRole("link", { name: "All concerts" }).click();
  await expect(box(page)).toHaveValue("");
  await expect(rows(page)).toHaveCount(20);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the whole journey works on a phone with only a keyboard, in ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/");
    await tabTo(page, page.getByRole("link", { name: "Later concerts" }));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/after=/);
    const laterPage = page.url();

    await tabTo(page, rows(page).first().getByRole("link"));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/concerts\//);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(laterPage);

    await tabTo(page, page.getByRole("link", { name: "All concerts" }));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/");
    await tabTo(page, box(page));
    await page.keyboard.type("neon paradiso");
    await tabTo(page, page.getByRole("button", { name: "Search" }));
    await page.keyboard.press("Enter");
    await expect(rows(page)).toHaveCount(1);
  });
}

for (const address of ["/", "/?search=paradiso", "/?search=xyzzy", "/status"]) {
  test(`${address} says that it is a demo, and asks search engines not to list it`, async ({
    page,
  }) => {
    await page.goto(address);
    const band = page.getByRole("complementary", {
      name: "About this website",
    });
    await expect(band).toHaveText(
      "This is a demo website for learning. The concerts are made up, and no tickets are really sold.",
    );
    await expect(band.getByRole("button")).toHaveCount(0);
    await expect(page).toHaveTitle(/demo/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/,
    );
  });
}

for (const [what, path, words] of [
  [
    "a search of 101 characters",
    `/?search=${"a".repeat(101)}`,
    "That search is too long. Try fewer words.",
  ],
  ["a damaged link", "/?after=abc", "We can't read this address."],
] as const) {
  test(`says what is wrong with ${what}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByRole("main").getByRole("link")).toHaveText(
      "All concerts",
    );
  });
}
