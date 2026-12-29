import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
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

// checks/apps.sh runs everything twice: first with every part working, and then without the
// payment simulator. Then nobody can pay, and payment-simulator-stopped.spec.ts takes over.
test.skip(
  Boolean(process.env["STOPPED_PART"]),
  "these need the payment simulator, and ran when it worked",
);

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

test("nobody can pay for the order of another guest, or from another site", async ({
  page,
  browser,
}) => {
  await holdSeats(page);
  const { origin, pathname } = new URL(page.url());
  const data = { email: "ana@example.com", outcome: "succeed" };
  const payFrom = (request: APIRequestContext, from: string) =>
    request.post(`${origin}/api${pathname}/pay`, {
      headers: { origin: from },
      data,
    });
  const other = await browser.newContext();
  await other.request.post(`${origin}/api/session`, {
    headers: { origin },
    data: {},
  });
  expect(await other.cookies()).toHaveLength(1);
  const refused = await payFrom(other.request, origin);
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toEqual({ code: "notFound" });
  // With the guest's own cookie.
  const elsewhere = await payFrom(page.request, "https://elsewhere.example");
  expect(elsewhere.status()).toBe(403);
  await page.reload();
  await expect(pay(page)).toBeVisible();
  expect(await paymentsOf(page)).toEqual([]);
});

test("says what is wrong with an address", async ({ page }) => {
  await holdSeats(page);
  const field = page.getByRole("textbox", { name: /Made-up email address/ });
  await field.fill("ana@gmail.com");
  await pay(page).click();
  await expect(field).toHaveAccessibleDescription(/Use 1 to 64 letters/);
  await field.fill("ana");
  await field.press("Enter");
  await expect(tickets(page)).toBeVisible();
});

test("my orders keeps the orders for one concert together", async ({
  page,
}) => {
  await holdSeats(page, 2);
  await pay(page).click();
  await expect(tickets(page)).toBeVisible();
  await holdSeats(page);
  await page.goto("/orders");
  const concert = page.getByRole("main").getByRole("article");
  await expect(concert).toHaveCount(1);
  await expect(concert.getByRole("heading")).toHaveText(concertName);
  await expect(concert).toContainText("2 tickets paid, 1 ticket held");
  await expect(concert.getByRole("listitem")).toHaveCount(2);
  await concert.getByRole("link", { name: /2 tickets Paid €110.00/ }).click();
  await expect(tickets(page)).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a phone, in ${colorScheme}`, () => {
    test.use({ colorScheme, viewport: { width: 360, height: 640 } });
    test("paying works with only a keyboard, and axe finds no mistakes", async ({
      page,
    }) => {
      const isFine = async () => {
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations).toEqual([]);
        const width = await page.evaluate(
          () => document.documentElement.scrollWidth,
        );
        expect(width).toBeLessThanOrEqual(360);
      };
      await holdSeats(page);
      await isFine();
      await page.getByRole("textbox", { name: /Made-up/ }).focus();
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
}
