import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { fitsAPhone, isAccessible, phone, tabTo } from "./looks.ts";

// Words, statuses and access are tested in apps/web/test (the pages and the routes), and the
// rules in apps/backend/test/hold-tickets.test.ts.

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
  await page.getByRole("link", { name: /Held, not paid yet/ }).click();
  await page.getByRole("button", { name: "Let these tickets go" }).click();
  await expect(page.getByText("You let these tickets go.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Let these tickets go" }),
  ).toHaveCount(0);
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
  await expect(page.getByRole("link", { name: /Held/ })).toHaveCount(1);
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

const seats = (page: Page, ticketType: string) =>
  page.getByRole("textbox", { name: `Number of tickets: ${ticketType}` });

/** The ID in an address, as the database writes it. */
const idIn = (address: string) => address.split("_").at(-1)!;

const letGo = (page: Page) =>
  page.getByRole("button", { name: "Let these tickets go" });

test("a guest holds two types together, 10 tickets and no more, and sees the total of both", async ({
  page,
}) => {
  await openConcert(page, "The Buttonwood Band");
  await seats(page, "Adult").fill("25");
  await seats(page, "Adult").blur();
  await expect(seats(page, "Adult")).toHaveValue("10");
  for (const button of await page
    .getByRole("button", { name: /increase/i })
    .all())
    await expect(button).toBeDisabled();
  await seats(page, "Adult").fill("6");
  await seats(page, "Adult").blur();
  await seats(page, "Child").fill("9");
  await seats(page, "Child").blur();
  await expect(seats(page, "Child")).toHaveValue("4");
  await hold(page).click();
  await expect(page).toHaveURL(/\/orders\/ord_/);
  const main = page.getByRole("main");
  await expect(main).toContainText("6 × Adult€270.00");
  await expect(main).toContainText("4 × Child€60.00");
  await expect(main).toContainText("Total€330.00");
});

test("one press holds the number that was just typed", async ({ page }) => {
  await openConcert(page);
  await seats(page, "Balcony seat").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("3");
  // Where the button is, as a mouse does it: no waiting until it can be pressed.
  const box = (await hold(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/\/orders\/ord_/);
  await expect(page.getByText("3 × Balcony seat")).toBeVisible();
});

test("a double click holds once", async ({ page }) => {
  await openConcert(page);
  await add(page, "Balcony seat").click();
  await hold(page).dblclick();
  await expect(page).toHaveURL(/\/orders\/ord_/);
  await page.goto("/orders");
  await expect(page.getByRole("link", { name: /Held/ })).toHaveCount(1);
  await expect(page.getByText("1 ticket", { exact: true })).toBeVisible();
});

test.describe("on a device in Japan", () => {
  test.use({ timezoneId: "Asia/Tokyo" });
  test("says until when the tickets are held in the time of Japan", async ({
    page,
  }) => {
    await holdOne(page);
    const [held] = await sql<{ expires: Date }>(
      `select expires from "Reservation" where "orderId" = $1::uuid`,
      [idIn(page.url())],
    );
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Tokyo",
      hour: "2-digit",
      minute: "2-digit",
    }).format(held!.expires);
    await expect(
      page.getByText(`Your tickets are held until ${time}.`),
    ).toBeVisible();
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: phone });
  test("holding works with only a keyboard, axe finds no mistakes, and everything is large enough to press", async ({
    page,
  }) => {
    const isFine = async () => {
      await isAccessible(page);
      await fitsAPhone(page);
      for (const one of await page
        .getByRole("button")
        .or(page.getByRole("link"))
        .or(page.getByRole("textbox"))
        .all()) {
        const box = (await one.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
    };
    await openConcert(page);
    const balcony = seats(page, "Balcony seat");
    await tabTo(page, balcony);
    await page.keyboard.press("ArrowUp");
    await expect(page.getByText("1 × Balcony seat")).toBeVisible();
    await expect(balcony).toHaveCSS("outline-width", "3px");
    await expect(balcony).toHaveCSS("outline-style", "solid");
    await isFine();
    await tabTo(page, hold(page));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/orders\/ord_/);
    await isFine();
    await page.goto("/orders");
    await expect(page.getByRole("link", { name: /Held/ })).toBeVisible();
    await isFine();
  });
});

test("letting go twice, in two tabs, says that the tickets are let go", async ({
  page,
  context,
}) => {
  await holdOne(page);
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(letGo(second)).toBeVisible();
  await letGo(page).click();
  await expect(page.getByText("You let these tickets go.")).toBeVisible();
  await letGo(second).click();
  await expect(second.getByText("You let these tickets go.")).toBeVisible();
});

test("shows that the tickets are let go, also when the answer is lost", async ({
  page,
}) => {
  await holdOne(page);
  await page.route("**/cancel", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await letGo(page).click();
  await expect(page.getByText("You let these tickets go.")).toBeVisible();
});

test.describe("on a German device", () => {
  test.use({ locale: "de-DE" });
  test("names the buttons in English, as the rest of the page", async ({
    page,
  }) => {
    await openConcert(page);
    await expect(add(page, "Balcony seat")).toBeVisible();
  });
});
