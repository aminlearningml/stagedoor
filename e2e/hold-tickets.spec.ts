import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

async function sql<Row extends pg.QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<Row[]> {
  const client = new pg.Client({
    connectionString: process.env["DATABASE_URL"],
  });
  await client.connect();
  const { rows } = await client.query<Row>(text, values);
  await client.end();
  return rows;
}

const concertName = "Juniper & the Tides";

/** Opens a demo concert as a visitor would, through the front page. */
async function openConcert(page: Page, name = concertName) {
  await page.goto(`/?search=${encodeURIComponent(name)}`);
  await page
    .getByRole("link", { name: new RegExp(name) })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
}

const add = (page: Page, ticketType: string) =>
  page
    .getByRole("listitem")
    .filter({ hasText: ticketType })
    .getByRole("button", { name: /increase/i });

const hold = (page: Page) => page.getByRole("button", { name: "Hold tickets" });

async function holdOne(page: Page) {
  await openConcert(page);
  await add(page, "Balcony seat").click();
  await hold(page).click();
  await expect(page).toHaveURL(/\/orders\/ord_/);
}

test("a guest holds tickets, finds the order again and lets it go", async ({
  page,
}) => {
  await openConcert(page);
  await expect(hold(page)).toBeDisabled();
  await add(page, "Balcony seat").click();
  await add(page, "Balcony seat").click();
  await expect(page.getByText("2 × Balcony seat")).toBeVisible();
  await expect(page.getByText("Total")).toContainText("Total");
  await expect(page.getByText("€110.00").first()).toBeVisible();
  await hold(page).click();

  await expect(page).toHaveURL(/\/orders\/ord_/);
  await expect(page.getByText(/held until \d\d:\d\d\./)).toBeVisible();
  await expect(page.getByText("2 × Balcony seat")).toBeVisible();
  await expect(page.getByText("€110.00").first()).toBeVisible();

  await page.getByRole("link", { name: "My orders" }).click();
  await expect(page).toHaveURL("/orders");
  await page.getByRole("link", { name: concertName }).click();
  await page.getByRole("button", { name: "Let these tickets go" }).click();
  await expect(page.getByText("You let these tickets go.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Let these tickets go" }),
  ).toHaveCount(0);
});

test("a guest can choose 10 tickets together, and no more", async ({
  page,
}) => {
  await openConcert(page);
  const seats = page.getByRole("textbox", {
    name: "Number of tickets: Balcony seat",
  });
  await seats.fill("25");
  await seats.blur();
  await expect(seats).toHaveValue("10");
  for (const button of await page
    .getByRole("button", { name: /increase/i })
    .all())
    await expect(button).toBeDisabled();
});

test("a guest who already holds tickets is sent to that order", async ({
  page,
}) => {
  await holdOne(page);
  const order = page.url();
  await openConcert(page);
  await add(page, "Balcony seat").click();
  await hold(page).click();
  await expect(
    page.getByText("You already hold tickets for this concert."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Go to your order" }).click();
  await expect(page).toHaveURL(order);
});

test("a lost answer and a refresh don't hold twice", async ({ page }) => {
  await openConcert(page);
  await page.route("**/api/orders", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await add(page, "Balcony seat").click();
  await hold(page).click();
  await expect(page.getByText(/We didn't get an answer/)).toBeVisible();
  await page.unroute("**/api/orders");
  await page.reload();
  await add(page, "Balcony seat").click();
  await hold(page).click();
  await expect(page).toHaveURL(/\/orders\/ord_/);
  await page.goto("/orders");
  await expect(page.getByRole("link", { name: concertName })).toHaveCount(1);
});

test("says when there aren't enough tickets left", async ({ page }) => {
  await openConcert(page);
  const id = page.url().split("/").at(-1)!.replace("con_", "");
  await add(page, "Balcony seat").click();
  const [before] = await sql<{ id: string; available: number }>(
    `select s.id, s.available from "Stock" s join "Offer" o on o.id = s."offerId"
     where s."musicEventId" = $1::uuid and o.name = 'Balcony seat'`,
    [id],
  );
  await sql(`update "Stock" set available = 0 where id = $1`, [before!.id]);
  try {
    await hold(page).click();
    await expect(page.getByRole("alert").first()).toContainText(
      "Not enough tickets left. Choose fewer, or another type.",
    );
  } finally {
    await sql(`update "Stock" set available = $2 where id = $1`, [
      before!.id,
      before!.available,
    ]);
  }
});

test("shows that the time is up, and then that the tickets are back on sale", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await holdOne(page);
  const id = page.url().split("/").at(-1)!.replace("ord_", "");
  await sql(
    `update "Reservation" set expires = now() where "orderId" = $1::uuid`,
    [id],
  );
  // The page asks again by itself, and the worker releases the hold within a minute.
  await expect(page.getByText(/back on sale, because/)).toBeVisible({
    timeout: 100_000,
  });
});

test("shows an order only to the guest who placed it", async ({
  page,
  browser,
}) => {
  await holdOne(page);
  const other = await (await browser.newContext()).newPage();
  const response = await other.goto(page.url());
  expect(response?.status()).toBe(404);
  await expect(other.getByText(/We can't find this order/)).toBeVisible();
  await other.goto(new URL("/orders", page.url()).href);
  await expect(other.getByText(/You have no orders/)).toBeVisible();
});

test("the cookie can't be read by a script, and looking around sets none", async ({
  page,
  context,
}) => {
  await openConcert(page);
  expect(await context.cookies()).toEqual([]);
  await holdOne(page);
  const [cookie, ...others] = await context.cookies();
  expect(others).toEqual([]);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  const days = (cookie!.expires - Date.now() / 1000) / 86_400;
  expect(days).toBeCloseTo(7, 1);
});

for (const [what, headers] of [
  ["another site", { origin: "https://elsewhere.example" }],
  ["nowhere", {}],
] as const) {
  test(`refuses a change that comes from ${what}`, async ({ request }) => {
    for (const path of [
      "/api/session",
      "/api/orders",
      "/api/orders/ord_x/cancel",
    ]) {
      const response = await request.post(path, { headers, data: {} });
      expect(response.status()).toBe(403);
      expect(response.headers()["set-cookie"]).toBeUndefined();
    }
  });
}

test("works with only a keyboard", async ({ page }) => {
  await openConcert(page);
  await page
    .getByRole("textbox", {
      name: "Number of tickets: Balcony seat",
    })
    .focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByText("1 × Balcony seat")).toBeVisible();
  while (!(await hold(page).evaluate((one) => one === document.activeElement)))
    await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/orders\/ord_/);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`holding works on a phone, in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 360, height: 640 });
    const fits = async () => {
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      const width = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(width).toBeLessThanOrEqual(360);
    };
    await openConcert(page);
    await add(page, "Balcony seat").click();
    await fits();
    await hold(page).click();
    await expect(page).toHaveURL(/\/orders\/ord_/);
    await fits();
    await page.goto("/orders");
    await expect(page.getByRole("link", { name: concertName })).toBeVisible();
    await fits();
  });
}

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });
  test("asks to turn them on", async ({ page }) => {
    await openConcert(page);
    await expect(
      page.getByText("Turn on JavaScript to hold tickets."),
    ).toBeVisible();
  });
});
