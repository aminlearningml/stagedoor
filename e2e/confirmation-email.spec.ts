import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { fitsAPhone, isAccessible, phone, tabTo } from "./looks.ts";

// Words, statuses and access are tested in apps/web/test (the pages and the routes), and the
// rules in apps/backend/test/confirmation-email.test.ts.

const concertName = "Juniper & the Tides";
const subject = `Your tickets for ${concertName}`;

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

/** Holds a ticket as a visitor would, and stays on the page of the order. */
async function hold(page: Page) {
  await page.goto(`/?search=${encodeURIComponent(concertName)}`);
  await page
    .getByRole("link", { name: new RegExp(concertName) })
    .first()
    .click();
  await page
    .getByRole("listitem")
    .filter({ hasText: "Balcony seat" })
    .getByRole("button", { name: /increase/i })
    .click();
  await page.getByRole("button", { name: "Hold tickets" }).click();
}

/** Buys a ticket as a visitor would, and stays on the page of the order. */
async function buy(page: Page, name?: string) {
  await hold(page);
  if (name) await address(page).fill(name);
  await page.getByRole("button", { name: /^Pay/ }).click();
  await expect(tickets(page)).toBeVisible();
}

const address = (page: Page) =>
  page.getByRole("textbox", { name: /Made-up email address/ });
const tickets = (page: Page) =>
  page.getByRole("region", { name: "Your tickets" });
const confirmation = (page: Page) =>
  page.getByRole("region", { name: "Your confirmation" });
const isInTheInbox = "Your confirmation is in the demo inbox.";
const sendAgain = (page: Page) =>
  page.getByRole("button", { name: "Send again" });

/**
 * Asks for the page until it shows this. The page also does that by itself, but only every 5
 * seconds. The journeys wait for that, and the other tests don't have to.
 */
const reloadUntil = (page: Page, isThere: () => Promise<void>) =>
  expect(async () => {
    await page.reload();
    await isThere();
  }).toPass({ timeout: 15_000, intervals: [250] });
const emailArrives = (page: Page) =>
  reloadUntil(page, () =>
    expect(confirmation(page)).toContainText(isInTheInbox, { timeout: 250 }),
  );
const emailBounces = (page: Page) =>
  reloadUntil(page, () =>
    expect(sendAgain(page)).toBeVisible({ timeout: 250 }),
  );

const orderId = (page: Page) => page.url().split("_").at(-1)!;

const sendsOf = (page: Page) =>
  sql<{ sendNumber: number }>(
    `select "sendNumber" from "Message" where "notificationId" in
       (select id from "Notification" where "subjectId" = $1::uuid)`,
    [orderId(page)],
  );

/** Opens the newest email, and gives the address of its link on the site that we test. */
async function openEmail(page: Page): Promise<string> {
  await page.goto("/inbox");
  await page.getByRole("link", { name: subject }).first().click();
  const link = page.frameLocator("iframe").getByRole("link");
  const href = (await link.getAttribute("href"))!;
  // The link names the port of your own computer, and these tests come in another way.
  const { pathname, search } = new URL(href);
  return pathname + search;
}

test("a guest gets the confirmation within seconds, and reads it", async ({
  page,
}) => {
  await buy(page);
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
  await page.getByRole("link", { name: "Open the demo inbox" }).click();
  await expect(page.getByRole("main")).toContainText(
    "This is a demo inbox. Nothing is sent to a real address.",
  );
  await page.getByRole("link", { name: subject }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(subject);
  const email = page.frameLocator("iframe").locator("body");
  await expect(email).toContainText("You paid €55.00 for 1 ticket.");
  await expect(email).toContainText("1 × Balcony seat, €55.00");
  await page.getByRole("button", { name: "Show as plain text" }).click();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.getByText(/Open your order: http/)).toBeVisible();
});

test("the link opens the order in a browser with an order of its own, only to look at", async ({
  page,
  browser,
}) => {
  await buy(page);
  const order = page.url();
  await emailArrives(page);
  const link = await openEmail(page);

  const other = await (await browser.newContext()).newPage();
  await buy(other, "someone-else");
  const own = other.url();
  await other.goto(link);
  // The code is gone from the address.
  await expect(other).toHaveURL(order);
  await expect(tickets(other)).toContainText("Balcony seat1 of 1");
  await expect(other.getByRole("main").getByRole("button")).toHaveCount(0);
  await expect(other.getByRole("main")).not.toContainText("@example.com");
  // And it works again.
  await other.goto(link);
  await expect(tickets(other)).toBeVisible();

  const cookie = (await other.context().cookies(order)).find(
    ({ name }) => name === "link",
  )!;
  expect(cookie).toMatchObject({
    httpOnly: true,
    path: new URL(order).pathname,
    expires: -1,
  });
  expect(await other.evaluate(() => document.cookie)).toBe("");

  // Their own order and inbox are still theirs, and still the only ones.
  await other.goto(own);
  await expect(confirmation(other)).toBeVisible();
  await other.goto("/orders");
  await expect(
    other.getByRole("main").getByRole("link", { name: /1 ticket/ }),
  ).toHaveCount(1);
});

test("a script in an email doesn't run", async ({ page }) => {
  await page.goto("/components");
  const frame = page.locator("iframe").first();
  await frame.evaluate((element: HTMLIFrameElement) => {
    element.srcdoc = `<p id="here">Hi</p><script>parent.document.title = "broken"; document.body.textContent = "broken";</script><img src="x" onerror="document.body.textContent = 'broken'">`;
  });
  await expect(page.frameLocator("iframe").first().locator("#here")).toHaveText(
    "Hi",
  );
  expect(await page.title()).not.toBe("broken");
});

test("the link in an email opens in a new tab", async ({ page, context }) => {
  await buy(page);
  const order = page.url();
  await emailArrives(page);
  const link = await openEmail(page);
  const email = page.url();
  // The link names the port of your own computer, so this sends it to the site that we test.
  await context.route(
    (url) =>
      url.pathname.endsWith("/open") && url.origin !== new URL(order).origin,
    (route) =>
      route.fulfill({
        status: 302,
        headers: { location: new URL(link, order).href },
      }),
  );
  const opened = context.waitForEvent("page");
  await page.frameLocator("iframe").getByRole("link").click();
  const tab = await opened;
  await expect(tab).toHaveURL(order);
  await expect(tickets(tab)).toBeVisible();
  expect(page.url()).toBe(email);
});

test("a double click sends it again once", async ({ page }) => {
  await buy(page, "bounce");
  await emailBounces(page);
  await address(page).fill("ana");
  await sendAgain(page).dblclick();
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
  expect(await sendsOf(page)).toEqual([{ sendNumber: 2 }]);
});

test("sending it again in two tabs sends it once, and both show what happened", async ({
  page,
  context,
}) => {
  await buy(page, "bounce");
  await emailBounces(page);
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(sendAgain(second)).toBeVisible();
  await address(page).fill("ana");
  await sendAgain(page).click();
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
  await sendAgain(second).click();
  await expect(confirmation(second)).toContainText(isInTheInbox);
  await expect(sendAgain(second)).toHaveCount(0);
  expect(await sendsOf(page)).toEqual([{ sendNumber: 2 }]);
});

test("a guest can try again when sending it again never reached us", async ({
  page,
}) => {
  await buy(page, "bounce");
  await emailBounces(page);
  await page.route("**/confirmation", (route) => route.abort(), { times: 1 });
  await address(page).fill("ana");
  await sendAgain(page).click();
  await expect(page.getByText(/We didn't get an answer/)).toBeVisible();
  await expect(address(page)).toHaveValue("ana");
  await sendAgain(page).click();
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: phone });

  test("the link shows the order and its refund without a session, and axe finds no mistakes", async ({
    page,
    browser,
  }) => {
    await buy(page);
    const id = orderId(page);
    await emailArrives(page);
    const link = await openEmail(page);
    await sql(
      `insert into "Refund" ("paymentId", "amountInCents", "refundStatus", "dateCompleted")
       select id, "amountInCents", 'complete', now() from "Payment"
       where "orderId" = $1::uuid`,
      [id],
    );
    const other = await (
      await browser.newContext({ viewport: phone })
    ).newPage();
    await other.goto(link);
    await expect(tickets(other)).toContainText("Balcony seat1 of 1");
    await expect(other.getByRole("main")).toContainText("Refund of €55.00");
    await isAccessible(other);
    await fitsAPhone(other);
    await other.goto(`${link}x`);
    await expect(
      other.getByText(/This link doesn't work any more/),
    ).toBeVisible();
    await isAccessible(other);
    await fitsAPhone(other);
  });

  test("a guest corrects an address that bounced and reads the email with only a keyboard, and axe finds no mistakes", async ({
    page,
  }) => {
    // Two emails, and seven screens that axe looks at twice.
    test.slow();
    const isFine = async () => {
      await isAccessible(page);
      await fitsAPhone(page);
    };
    await buy(page, "bounce@example.com");
    await expect(confirmation(page)).toContainText(
      "We couldn't deliver your confirmation to bounce@example.com.",
      { timeout: 15_000 },
    );
    await isFine();
    await address(page).fill("two words");
    await address(page).press("Enter");
    await expect(address(page)).toHaveAccessibleDescription(
      /Use 1 to 64 letters/,
    );
    await address(page).fill("ana");
    await address(page).press("Tab");
    await expect(sendAgain(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(confirmation(page)).toContainText(isInTheInbox, {
      timeout: 15_000,
    });
    await isFine();
    await tabTo(page, page.getByRole("link", { name: "Open the demo inbox" }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: subject })).toBeVisible();
    await isFine();
    await tabTo(page, page.getByRole("link", { name: subject }));
    await page.keyboard.press("Enter");
    await expect(page.getByText(/To ana@example\.com/)).toBeVisible();
    const plain = page.getByRole("button", { name: "Show as plain text" });
    await isFine();
    await tabTo(page, page.frameLocator("iframe").getByRole("link"));
    await tabTo(page, plain);
    await page.keyboard.press("Enter");
    await expect(page.getByText(/Open your order: http/)).toBeVisible();
    await isFine();
  });
});
