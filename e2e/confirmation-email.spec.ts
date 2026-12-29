import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

// checks/apps.sh runs everything twice, the second time without the payment simulator.
test.skip(
  Boolean(process.env["STOPPED_PART"]),
  "these need the payment simulator, and ran when it worked",
);

const concertName = "Juniper & the Tides";
const subject = `Your tickets for ${concertName}`;

async function sql(text: string, values: unknown[] = []): Promise<void> {
  const client = new pg.Client({
    connectionString: process.env["DATABASE_URL"],
  });
  await client.connect();
  await client.query(text, values);
  await client.end();
}

/** Buys a ticket as a visitor would, and stays on the page of the order. */
async function buy(page: Page, name?: string) {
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

test("a guest corrects an address that bounced, and the old link stops working", async ({
  page,
}) => {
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

for (const address of ["/", "/orders", "/inbox", "/nothing-here"]) {
  test(`${address} links to the demo inbox`, async ({ page }) => {
    await page.goto(address);
    await expect(
      page.getByRole("link", { name: "Demo inbox" }),
    ).toHaveAttribute("href", "/inbox");
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a phone, in ${colorScheme}`, () => {
    test.use({ colorScheme, viewport: { width: 360, height: 640 } });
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
      await page.getByRole("link", { name: "Open the demo inbox" }).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("link", { name: subject })).toBeVisible();
      await isFine();
      await page.getByRole("link", { name: subject }).focus();
      await page.keyboard.press("Enter");
      const plain = page.getByRole("button", { name: "Show as plain text" });
      await expect(plain).toBeVisible();
      await isFine();
      await plain.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByText(/Open your order: http/)).toBeVisible();
      await isFine();
    });
  });
}
