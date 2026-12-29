import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

interface Demo {
  id: string;
  startDate: Date;
  doorTime: Date;
  timeZone: string;
}

/** A demo concert, as the database has it. */
async function demo(name: string, venue?: string): Promise<Demo> {
  const client = new pg.Client({
    connectionString: process.env["DATABASE_URL"],
  });
  await client.connect();
  const { rows } = await client.query<Demo>(
    `select 'con_' || replace(e."id"::text, '-', '') as "id", e."startDate", e."doorTime", p."timeZone" from "MusicEvent" e join "Place" p on p."id" = e."placeId" where e."name" = $1 and p."name" = coalesce($2, p."name") order by e."startDate" limit 1`,
    [name, venue ?? null],
  );
  await client.end();
  return rows[0]!;
}

/** The address of a demo concert. Read from the database, so a concert needs no search. */
async function addressOf(name: string): Promise<string> {
  return `/concerts/${(await demo(name)).id}`;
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

const timeAt = (moment: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(moment);

const row = (page: Page, label: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByText(label, { exact: true }) });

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

test("says who plays, where, and when in the time of the venue", async ({
  page,
}) => {
  const concert = await demo("The Paper Lanterns");
  const { startDate, doorTime, timeZone } = concert;
  await page.goto(`/concerts/${concert.id}`);
  await expect(row(page, "Who plays")).toContainText(
    "The Paper Lanterns, Ivy Calder, Night Ferry",
  );
  await expect(row(page, "Venue")).toContainText("AFAS Live");
  await expect(row(page, "Address")).toContainText("Amsterdam");
  await expect(row(page, "Date")).toContainText(dayAt(startDate, timeZone));
  await expect(row(page, "Doors open")).toContainText(
    timeAt(doorTime, timeZone),
  );
  await expect(row(page, "Starts")).toContainText(timeAt(startDate, timeZone));
});

test("shows the date of the venue for a late concert far away", async ({
  page,
}) => {
  // 22:30 in New York is the next day in UTC.
  const concert = await demo("Vantablack Disco");
  await page.goto(`/concerts/${concert.id}`);
  await expect(row(page, "Date")).toContainText(
    dayAt(concert.startDate, concert.timeZone),
  );
  await expect(row(page, "Starts")).toContainText("22:30");
  await expect(row(page, "Ends")).toContainText("00:45");
});

test("shows no end for a concert when nobody knows it", async ({ page }) => {
  await page.goto(await addressOf("Old Harbour Ensemble"));
  await expect(row(page, "Starts")).toBeVisible();
  await expect(row(page, "Ends")).toHaveCount(0);
});

for (const [name, ticket, label] of [
  ["Néon Sauvage", "Standing", "Sold out"],
  ["Saltmarsh Radio", "General admission", "Few left"],
  ["Kestrel Avenue", "Floor standing", "Sold out"],
  ["Delphine Roux", "Standing", "Sale paused"],
] as const) {
  test(`says "${label}" for a ticket type of ${name}`, async ({ page }) => {
    await page.goto(await addressOf(name));
    await expect(row(page, ticket)).toContainText(label);
  });
}

test("says from which day a ticket type is on sale", async ({ page }) => {
  // Atlas Monroe also plays a stadium that sells already.
  const { id } = await demo("Atlas Monroe", "Wembley Stadium");
  await page.goto(`/concerts/${id}`);
  await expect(row(page, "Stands")).toContainText(
    /On sale from \w+ \d+ \w+ \d{4}/,
  );
});

test("says that a cancelled concert is cancelled, and sells nothing", async ({
  page,
}) => {
  await page.goto(await addressOf("Gravel Choir"));
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(row(page, "Floor")).toContainText("Sale ended");
  await expect(row(page, "Arena seating")).toContainText("Sale ended");
});

test("still says when a cancelled concert was to be", async ({ page }) => {
  const concert = await demo("Gravel Choir");
  await page.goto(`/concerts/${concert.id}`);
  await expect(row(page, "Date")).toContainText(
    dayAt(concert.startDate, concert.timeZone),
  );
});

test("doesn't show the old date of a postponed concert", async ({ page }) => {
  const concert = await demo("Sunder Lane");
  await page.goto(`/concerts/${concert.id}`);
  await expect(
    page.getByText("Postponed. The new date isn't known yet."),
  ).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(
    dayAt(concert.startDate, concert.timeZone),
  );
});

test("shows the new date of a concert that was moved", async ({ page }) => {
  const concert = await demo("Océane Marais");
  await page.goto(`/concerts/${concert.id}`);
  await expect(page.getByText("New date", { exact: true })).toBeVisible();
  await expect(row(page, "Date")).toContainText(
    dayAt(concert.startDate, concert.timeZone),
  );
});

test("hides a concert that isn't published like a wrong address", async ({
  page,
}) => {
  for (const address of [
    await addressOf("Secret Season"),
    "/concerts/con_01890000000070008000000000000000",
  ]) {
    const response = await page.goto(address);
    expect(response?.status()).toBe(404);
    await expect(page.getByText("We can't find this concert.")).toBeVisible();
    await expect(page).toHaveTitle(/demo/);
    expect(await response?.text()).not.toContain("Secret Season");
  }
});

test("is accessible when it can't find a concert", async ({ page }) => {
  await page.goto("/concerts/nothing-here");
  await expect(page.getByText("We can't find this concert.")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("has the demo band on every page, and no way to close it", async ({
  page,
}) => {
  for (const address of [
    await addressOf("Juniper & the Tides"),
    "/concerts/nothing-here",
    "/",
  ]) {
    await page.goto(address);
    const band = page.getByRole("complementary", {
      name: "About this website",
    });
    await expect(band).toHaveText(
      "This is a demo website for learning. The concerts are made up, and no tickets are really sold.",
    );
    await expect(band.getByRole("button")).toHaveCount(0);
  }
});

test("asks search engines not to list a concert", async ({ page }) => {
  await page.goto(await addressOf("Juniper & the Tides"));
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
});

test("has nothing to press while a concert is postponed", async ({ page }) => {
  await page.goto(await addressOf("Secret Season"));
  await expect(page.getByText("Sale paused").first()).toBeVisible();
  await expect(page.getByRole("button")).toHaveCount(0);
});

test("lets a screen reader skip the drawing", async ({ page }) => {
  await page.goto(await addressOf("Juniper & the Tides"));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("main").getByRole("img")).toHaveCount(0);
});

for (const [timezoneId, notes] of [
  ["Pacific/Auckland", 3],
  ["Europe/Amsterdam", 0],
] as const) {
  test(`names the zone of the venue ${notes} times on a device in ${timezoneId}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ timezoneId });
    const page = await context.newPage();
    await page.goto(await addressOf("Juniper & the Tides"));
    await expect(row(page, "Starts")).toBeVisible();
    await expect(page.getByText("Amsterdam time")).toHaveCount(notes);
    await context.close();
  });
}

test("shows the times without scripts", async ({ browser }) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    timezoneId: "Pacific/Auckland",
  });
  const page = await context.newPage();
  const concert = await demo("Juniper & the Tides");
  await page.goto(`/concerts/${concert.id}`);
  await expect(row(page, "Starts")).toContainText(
    timeAt(concert.startDate, concert.timeZone),
  );
  await expect(page.getByText("Amsterdam time")).toHaveCount(0);
  await context.close();
});

test("fits a very long name on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(
    await addressOf(
      "The Extraordinary Travelling Orchestra of Lost and Found Songs: An Evening of Music for Everyone Who Ever Missed the Last Train Home",
    ),
  );
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});

test("leads back to all concerts with only a keyboard", async ({ page }) => {
  await page.goto(await addressOf("Juniper & the Tides"));
  const link = page.getByRole("link", { name: "All concerts" });
  await expect(link).toBeVisible();
  for (let presses = 0; presses < 10; presses++) {
    await page.keyboard.press("Tab");
    if (await link.evaluate((one) => one === document.activeElement)) break;
  }
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
});
