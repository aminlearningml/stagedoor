import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { fitsAPhone, isAccessible, phone } from "./looks.ts";

// Words, statuses and access are tested in apps/web/test (the pages and the routes), and the
// rules in apps/backend/test/pay-for-tickets.test.ts.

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

/** Holds seats as a visitor would, and stays on the page of the order. */
async function holdSeats(page: Page, count = 1) {
  await page.goto(`/?search=${encodeURIComponent(concertName)}`);
  await page
    .getByRole("link", { name: new RegExp(concertName) })
    .first()
    .click();
  for (let seat = 0; seat < count; seat++)
    await page
      .getByRole("listitem")
      .filter({ hasText: "Balcony seat" })
      .getByRole("button", { name: /increase/i })
      .click();
  await page.getByRole("button", { name: "Hold tickets" }).click();
  await expect(page).toHaveURL(/\/orders\/ord_/);
}

const pay = (page: Page) => page.getByRole("button", { name: /^Pay/ });
const choose = (page: Page, outcome: string) =>
  page.getByText(outcome, { exact: true }).click();
const tickets = (page: Page) =>
  page.getByRole("region", { name: "Your tickets" });
const orderId = (page: Page) => page.url().split("_").at(-1)!;

const paymentsOf = (page: Page) =>
  sql<{ paymentStatus: string }>(
    `select "paymentStatus" from "Payment" where "orderId" = $1::uuid`,
    [orderId(page)],
  );

/** Lets the job of every minute run now, for a payment that has been open for a while. */
async function runJob(page: Page) {
  await sql(
    `update "Payment" set "dateCreated" = now() - interval '2 minutes' where "orderId" = $1::uuid`,
    [orderId(page)],
  );
  await sql(`insert into pgboss.job (name) values ('finishOrders')`);
}

test("a guest pays and gets the tickets", async ({ page }) => {
  await holdSeats(page, 2);
  await expect(page.getByText(/Pay to keep them/)).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: /Made-up email address/ }),
  ).toHaveValue(/^guest-[0-9a-f]{4}$/);
  await expect(
    page.getByRole("textbox", { name: /Made-up email address/ }),
  ).toHaveAccessibleDescription("@example.com");
  await pay(page).click();
  await expect(tickets(page)).toContainText("Balcony seat1 of 2");
  await expect(tickets(page)).toContainText("Balcony seat2 of 2");
  await expect(page.getByText("Paid", { exact: true })).toBeVisible();
  await expect(pay(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /go$/ })).toHaveCount(0);
});

test("a guest tries again after a declined payment", async ({ page }) => {
  await holdSeats(page);
  await choose(page, "It is declined");
  await pay(page).click();
  await expect(
    page.getByText(
      "Your payment didn't go through. You haven't been charged. Try again.",
    ),
  ).toBeVisible();
  await expect(page.getByText(/held until/)).toBeVisible();
  await choose(page, "It succeeds");
  await pay(page).click();
  await expect(tickets(page)).toContainText("1 of 1");
});

test("a payment whose answer is lost still gives the tickets", async ({
  page,
}) => {
  await holdSeats(page);
  await choose(page, "It succeeds, but its answer gets lost");
  await pay(page).click();
  await expect(page.getByText(/We're checking your payment/)).toBeVisible();
  await expect(pay(page)).toHaveCount(0);
  const order = page.url();
  await page.getByRole("link", { name: "My orders" }).click();
  await page.getByRole("link", { name: /Checking your payment/ }).click();
  await expect(page).toHaveURL(order);
  await runJob(page);
  // The page updates itself.
  await expect(tickets(page)).toContainText("1 of 1", { timeout: 20_000 });
});

test("a guest who paid too late sees the refund", async ({ page }) => {
  await holdSeats(page);
  await choose(page, "It succeeds, but its answer gets lost");
  await pay(page).click();
  await expect(page.getByText(/We're checking your payment/)).toBeVisible();
  // As if nobody could ask what happened until the tickets were back on sale.
  await sql(
    `with released as (
       update "Reservation" set "reservationStatus" = 'released', "dateEnded" = now()
       where "orderId" = $1::uuid returning id, "orderId"),
     back as (
       update "Stock" s set available = available + i.quantity
       from "ReservationItem" i join released r on r.id = i."reservationId"
       where s.id = i."stockId" returning s."stockPoolId", i.quantity),
     pool as (
       update "StockPool" p set available = available + b.quantity
       from back b where p.id = b."stockPoolId" returning p.id)
     update "Order" set "orderStatus" = 'expired', "dateClosed" = now()
     where id in (select "orderId" from released)`,
    [orderId(page)],
  );
  await expect(page.getByText(/still checking your payment/)).toBeVisible({
    timeout: 10_000,
  });
  await runJob(page);
  await expect(
    page.getByText("Your payment came too late. You get the full amount back."),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("main")).toContainText("Refund of €55.00");
});

test("a double click pays once", async ({ page }) => {
  await holdSeats(page);
  let sent = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/pay")) sent += 1;
  });
  await pay(page).dblclick();
  await expect(tickets(page)).toContainText("1 of 1");
  expect(sent).toBe(1);
});

test("paying in two tabs pays once, and both show the tickets", async ({
  page,
  context,
}) => {
  await holdSeats(page);
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(pay(second)).toBeVisible();
  await pay(page).click();
  await expect(tickets(page)).toContainText("1 of 1");
  await pay(second).click();
  await expect(tickets(second)).toContainText("1 of 1");
  expect(await paymentsOf(page)).toEqual([{ paymentStatus: "complete" }]);
});

test("shows the tickets, and pays once, when our own answer gets lost", async ({
  page,
}) => {
  await holdSeats(page);
  await page.route("**/pay", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await pay(page).click();
  await expect(tickets(page)).toContainText("1 of 1");
  expect(await paymentsOf(page)).toEqual([{ paymentStatus: "complete" }]);
});

test("a guest can try again when the payment never reached us", async ({
  page,
}) => {
  await holdSeats(page);
  await page.route("**/pay", (route) => route.abort(), { times: 1 });
  await pay(page).click();
  await expect(page.getByText(/We didn't get an answer/)).toBeVisible();
  await pay(page).click();
  await expect(tickets(page)).toContainText("1 of 1");
  expect(await paymentsOf(page)).toEqual([{ paymentStatus: "complete" }]);
});

test("letting go while the payment is being checked says so, and keeps the tickets held", async ({
  page,
  context,
}) => {
  await holdSeats(page);
  const second = await context.newPage();
  await second.goto(page.url());
  const letGo = second.getByRole("button", { name: "Let these tickets go" });
  await expect(letGo).toBeVisible();
  await choose(page, "It succeeds, but its answer gets lost");
  await pay(page).click();
  await expect(page.getByText(/We're checking your payment/)).toBeVisible();
  await letGo.click();
  // The page may update itself, so this waits for the answer to the press.
  await expect(letGo).toHaveCount(0);
  expect(
    await sql(
      `select "reservationStatus" from "Reservation" where "orderId" = $1::uuid`,
      [orderId(page)],
    ),
  ).toEqual([{ reservationStatus: "hold" }]);
  await expect(
    second.getByText(/We're still checking your payment\./),
  ).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: phone });
  test("paying works with only a keyboard, and axe finds no mistakes", async ({
    page,
  }) => {
    const isFine = async () => {
      await isAccessible(page);
      await fitsAPhone(page);
    };
    await holdSeats(page);
    await isFine();
    const field = page.getByRole("textbox", { name: /Made-up/ });
    await field.fill("ana@gmail.com");
    await field.press("Enter");
    await expect(field).toHaveAccessibleDescription(/Use 1 to 64 letters/);
    await field.fill("ana");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowDown");
    await expect(
      page.getByRole("radio", { name: "It is declined" }),
    ).toBeChecked();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Tab");
    await expect(pay(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(tickets(page)).toBeVisible();
    await isFine();
    await page.goto("/orders");
    await expect(page.getByRole("link", { name: /Paid/ })).toBeVisible();
    await isFine();
  });
});
