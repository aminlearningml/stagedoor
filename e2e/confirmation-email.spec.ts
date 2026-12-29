import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";
import pg from "pg";

// checks/apps.sh runs everything twice, the second time without the payment simulator.
test.skip(
  Boolean(process.env["STOPPED_PART"]),
  "these need the payment simulator, and ran when it worked",
);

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

/** Presses Tab until this has the focus, so it can surely be reached without a mouse. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 40; presses++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((one) => one === document.activeElement)) break;
  }
  await expect(target).toBeFocused();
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

const orderId = (page: Page) => page.url().split("_").at(-1)!;

/** As if the email of this order ended in another way. */
const setStatus = (page: Page, status: "bounced" | "failed") =>
  sql(
    `update "Message" set "messageStatus" = $2, "nextAttemptDate" = null,
       "dateSent" = case when $2 = 'failed' then null else now() end
     where "notificationId" in
       (select id from "Notification" where "subjectId" = $1::uuid)`,
    [orderId(page), status],
  );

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
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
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

test("the link opens the normal page for the guest who bought the tickets", async ({
  page,
}) => {
  await buy(page);
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
  const order = page.url();
  await page.goto(await openEmail(page));
  await expect(page).toHaveURL(order);
  await expect(confirmation(page)).toBeVisible();
});

test("a guest corrects an address that bounced", async ({ page }) => {
  await buy(page, "bounce@example.com");
  await expect(confirmation(page)).toContainText(
    "We couldn't deliver your confirmation to bounce@example.com.",
    { timeout: 15_000 },
  );
  await address(page).fill("two words");
  await sendAgain(page).click();
  await expect(address(page)).toHaveAccessibleDescription(
    /Use 1 to 64 letters/,
  );
  await address(page).fill("ana");
  await address(page).press("Enter");
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
  await page.getByRole("link", { name: "Open the demo inbox" }).click();
  await page.getByRole("link", { name: subject }).click();
  await expect(page.getByText(/To ana@example\.com/)).toBeVisible();
});

test("a guest can send it again 3 times, and always keeps the tickets", async ({
  page,
}) => {
  await buy(page, "bounce");
  for (let again = 0; again < 3; again++) {
    await expect(sendAgain(page)).toBeVisible({ timeout: 15_000 });
    await sendAgain(page).click();
    await expect(sendAgain(page)).toHaveCount(0);
  }
  await expect(confirmation(page)).toContainText(
    "We couldn't deliver your confirmation. You can always find your tickets here.",
    { timeout: 15_000 },
  );
  await expect(tickets(page)).toBeVisible();
  await expect(sendAgain(page)).toHaveCount(0);
});

test("says that a slow email is on its way", async ({ page }) => {
  await buy(page, "slow");
  await expect(confirmation(page)).toContainText(
    "We're sending your confirmation to slow@example.com.",
  );
  await page.goto("/inbox");
  await expect(page.getByRole("main")).toContainText(
    "No emails yet. You get one after you pay for tickets.",
  );
});

test("says the same about an old, a wrong and an empty link", async ({
  page,
  browser,
}) => {
  await buy(page);
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
  const link = await openEmail(page);
  const [path] = link.split("?") as [string];
  const id = path.split("/")[2]!;
  const other = await (await browser.newContext()).newPage();
  const isDead = () =>
    expect(other.getByRole("main")).toContainText(
      "This link doesn't work any more. Open your order in the browser you ordered with, or use the newest email.",
    );
  for (const wrong of [path, `${path}?code=wrong`, `${path}?code=%0d%0aa=b`]) {
    await other.goto(wrong);
    await isDead();
  }
  await sql(
    `update "GuestAccessToken" set expires = now() where "orderId" = $1::uuid`,
    [id.slice(4)],
  );
  await other.goto(link);
  await isDead();
});

test("nobody else can open an email, or see it in their inbox", async ({
  page,
  browser,
}) => {
  await buy(page);
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
  await openEmail(page);
  const other = await (await browser.newContext()).newPage();
  await other.goto(page.url());
  await expect(other.getByText(/We can't find this email/)).toBeVisible();
  await other.goto("/inbox");
  await expect(other.getByText(/No emails yet/)).toBeVisible();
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

test("the payment form names the two addresses to try", async ({ page }) => {
  await hold(page);
  await expect(page.getByRole("form", { name: "Pay" })).toContainText(
    "Try bounce@example.com for an email that can't be delivered, or slow@example.com for one that takes a minute.",
  );
});

test("an empty inbox says what it is, and gives the tip about a private window", async ({
  page,
}) => {
  await page.goto("/inbox");
  const main = page.getByRole("main");
  await expect(main).toContainText(
    "This is a demo inbox. Nothing is sent to a real address.",
  );
  await expect(main).toContainText(/copy the link .* open it in a private/);
  await expect(main).toContainText(
    "No emails yet. You get one after you pay for tickets.",
  );
  await expect(
    page.getByRole("complementary", { name: "About this website" }),
  ).toBeVisible();
});

test("the link in an email opens in a new tab", async ({ page, context }) => {
  await buy(page);
  const order = page.url();
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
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

test("a guest sends it again after we couldn't send it", async ({ page }) => {
  await buy(page);
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
  await setStatus(page, "failed");
  await page.reload();
  await expect(confirmation(page)).toContainText(
    "We couldn't send your confirmation. Send it again.",
  );
  await expect(tickets(page)).toBeVisible();
  await address(page).fill("ana");
  await sendAgain(page).click();
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
});

test("a link that someone opened stops working after the guest sends it to another address", async ({
  page,
  browser,
}) => {
  await buy(page);
  const order = page.url();
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
  const old = await openEmail(page);
  const other = await (await browser.newContext()).newPage();
  await other.goto(old);
  await expect(tickets(other)).toBeVisible();

  await page.goto(order);
  await setStatus(page, "bounced");
  await page.reload();
  await address(page).fill("ana");
  await sendAgain(page).click();
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });

  const words = /This link doesn't work any more\./;
  await other.reload();
  await expect(other.getByText(words)).toBeVisible();
  await expect(tickets(other)).toHaveCount(0);
  await other.goto(old);
  await expect(other.getByText(words)).toBeVisible();
  // The newest email helps, as the page says.
  await other.goto(await openEmail(page));
  await expect(tickets(other)).toBeVisible();
});

test("a double click sends it again once", async ({ page }) => {
  await buy(page, "bounce");
  await expect(sendAgain(page)).toBeVisible({ timeout: 15_000 });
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
  await expect(sendAgain(page)).toBeVisible({ timeout: 15_000 });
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
  await expect(sendAgain(page)).toBeVisible({ timeout: 15_000 });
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

test("nobody can send it again for another guest, with only the link, or from another site", async ({
  page,
  browser,
}) => {
  await buy(page);
  const { origin, pathname } = new URL(page.url());
  await expect(confirmation(page)).toContainText(isInTheInbox, {
    timeout: 15_000,
  });
  const link = await openEmail(page);
  await page.goto(pathname);
  await setStatus(page, "bounced");
  const sendFrom = (request: APIRequestContext, from: string) =>
    request.post(`${origin}/api${pathname}/confirmation`, {
      headers: { origin: from },
      data: { email: "eve@example.com" },
    });

  const guest = await browser.newContext();
  await guest.request.post(`${origin}/api/session`, {
    headers: { origin },
    data: {},
  });
  const refused = await sendFrom(guest.request, origin);
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toEqual({ code: "notFound" });

  const reader = await browser.newContext();
  const opened = await reader.newPage();
  await opened.goto(link);
  await expect(tickets(opened)).toBeVisible();
  const looking = await sendFrom(reader.request, origin);
  expect(looking.status()).toBe(409);
  expect(await looking.json()).toEqual({ code: "unauthenticated" });

  // With the guest's own cookie.
  const elsewhere = await sendFrom(page.request, "https://elsewhere.example");
  expect(elsewhere.status()).toBe(403);
  expect(await sendsOf(page)).toEqual([{ sendNumber: 1 }]);
});

test.describe("on a device in New Zealand", () => {
  test.use({ timezoneId: "Pacific/Auckland" });
  test("the inbox and the email say when it came in the guest's own time", async ({
    page,
  }) => {
    await buy(page);
    await expect(confirmation(page)).toContainText(isInTheInbox, {
      timeout: 15_000,
    });
    const isLocal = async () => {
      const time = page.getByRole("main").locator("time");
      const moment = new Date((await time.getAttribute("datetime"))!);
      const at = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Pacific/Auckland",
        hour: "2-digit",
        minute: "2-digit",
      }).format(moment);
      const day = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Pacific/Auckland",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(moment);
      await expect(time).toHaveText(new RegExp(`${day}, ${at}$`));
    };
    await page.goto("/inbox");
    await isLocal();
    await page.getByRole("link", { name: subject }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(subject);
    await isLocal();
  });
});

for (const path of [
  "/",
  "/orders",
  "/inbox",
  "/status",
  "/concerts/nothing-here",
  "/orders/nothing-here",
  "/nothing-here",
]) {
  test(`${path} links to the demo inbox`, async ({ page }) => {
    await page.goto(path);
    await expect(
      page.getByRole("link", { name: "Demo inbox" }),
    ).toHaveAttribute("href", "/inbox");
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a phone, in ${colorScheme}`, () => {
    test.use({ colorScheme, viewport: { width: 360, height: 640 } });
    test("the link shows the order and its refund without a session, and axe finds no mistakes", async ({
      page,
      browser,
    }) => {
      await buy(page);
      const id = orderId(page);
      await expect(confirmation(page)).toContainText(isInTheInbox, {
        timeout: 15_000,
      });
      const link = await openEmail(page);
      await sql(
        `insert into "Refund" ("paymentId", "amountInCents", "refundStatus", "dateCompleted")
         select id, "amountInCents", 'complete', now() from "Payment"
         where "orderId" = $1::uuid`,
        [id],
      );
      const other = await (
        await browser.newContext({
          colorScheme,
          viewport: { width: 360, height: 640 },
        })
      ).newPage();
      const isFine = async () => {
        const { violations } = await new AxeBuilder({ page: other }).analyze();
        expect(violations).toEqual([]);
        const width = await other.evaluate(
          () => document.documentElement.scrollWidth,
        );
        expect(width).toBeLessThanOrEqual(360);
      };
      await other.goto(link);
      await expect(tickets(other)).toContainText("Balcony seat1 of 1");
      await expect(other.getByRole("main")).toContainText("Refund of €55.00");
      await isFine();
      await other.goto(`${link}x`);
      await expect(
        other.getByText(/This link doesn't work any more/),
      ).toBeVisible();
      await isFine();
    });

    test("the email works with only a keyboard, and axe finds no mistakes", async ({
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
      await buy(page, "bounce");
      await expect(sendAgain(page)).toBeVisible({ timeout: 15_000 });
      await isFine();
      await address(page).fill("ana");
      await address(page).press("Tab");
      await expect(sendAgain(page)).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(confirmation(page)).toContainText(isInTheInbox, {
        timeout: 15_000,
      });
      await isFine();
      await tabTo(
        page,
        page.getByRole("link", { name: "Open the demo inbox" }),
      );
      await page.keyboard.press("Enter");
      await expect(page.getByRole("link", { name: subject })).toBeVisible();
      await isFine();
      await tabTo(page, page.getByRole("link", { name: subject }));
      await page.keyboard.press("Enter");
      const plain = page.getByRole("button", { name: "Show as plain text" });
      await expect(plain).toBeVisible();
      await isFine();
      await tabTo(page, page.frameLocator("iframe").getByRole("link"));
      await tabTo(page, plain);
      await page.keyboard.press("Enter");
      await expect(page.getByText(/Open your order: http/)).toBeVisible();
      await isFine();
    });
  });
}
