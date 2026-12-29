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
  await page.getByRole("link", { name: /Held, not paid yet/ }).click();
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
  await expect(page.getByRole("link", { name: /Held/ })).toHaveCount(1);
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
    await expect(page.getByRole("link", { name: /Held/ })).toBeVisible();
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

const seats = (page: Page, ticketType: string) =>
  page.getByRole("textbox", { name: `Number of tickets: ${ticketType}` });

/** The ID in an address, as the database writes it. */
const idIn = (address: string) => address.split("_").at(-1)!;

const letGo = (page: Page) =>
  page.getByRole("button", { name: "Let these tickets go" });

test("a guest holds two types together, and sees the total of both", async ({
  page,
}) => {
  await openConcert(page, "The Buttonwood Band");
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

for (const [timezoneId, zone] of [
  ["Asia/Tokyo", "Japan"],
  ["America/New_York", "New York"],
] as const) {
  test.describe(`on a device in ${zone}`, () => {
    test.use({ timezoneId });
    test(`says until when the tickets are held in the time of ${zone}`, async ({
      page,
    }) => {
      await holdOne(page);
      const [held] = await sql<{ expires: Date }>(
        `select expires from "Reservation" where "orderId" = $1::uuid`,
        [idIn(page.url())],
      );
      const time = new Intl.DateTimeFormat("en-GB", {
        timeZone: timezoneId,
        hour: "2-digit",
        minute: "2-digit",
      }).format(held!.expires);
      await expect(
        page.getByText(`Your tickets are held until ${time}.`),
      ).toBeVisible();
    });
  });
}

test("says that the time is up while the tickets are still held, and can let them go", async ({
  page,
}) => {
  await holdOne(page);
  const id = idIn(page.url());
  // The job leaves an order alone while something else works on it.
  const other = new pg.Client({
    connectionString: process.env["DATABASE_URL"],
  });
  await other.connect();
  try {
    await sql(
      `update "Reservation" set expires = now() + interval '2 seconds' where "orderId" = $1::uuid`,
      [id],
    );
    await other.query("begin");
    await other.query(`select id from "Order" where id = $1::uuid for update`, [
      id,
    ]);
    await expect(async () => {
      await page.reload();
      await expect(
        page.getByText(
          "Your time is up. These tickets can go back on sale at any moment.",
        ),
      ).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await expect(letGo(page)).toBeVisible();
  } finally {
    await other.end();
  }
  await letGo(page).click();
  await expect(page.getByText("You let these tickets go.")).toBeVisible();
});

test("tickets that a guest lets go can be held by someone else at once", async ({
  page,
  browser,
}) => {
  const name = "Kestrel Avenue";
  await openConcert(page, name);
  const [stock] = await sql<{ id: string; available: number }>(
    `select s.id, s.available from "Stock" s join "Offer" o on o.id = s."offerId"
     where s."musicEventId" = $1::uuid and o.name = 'Seated'`,
    [idIn(page.url())],
  );
  const other = await (await browser.newContext()).newPage();
  await other.goto(page.url());
  await add(other, "Seated").click();
  await add(page, "Seated").click();
  await sql(`update "Stock" set available = 1 where id = $1`, [stock!.id]);
  try {
    await hold(page).click();
    await expect(page).toHaveURL(/\/orders\/ord_/);
    await letGo(page).click();
    await expect(page.getByText("You let these tickets go.")).toBeVisible();
    await hold(other).click();
    await expect(other).toHaveURL(/\/orders\/ord_/);
  } finally {
    // Adds what was taken away, so that a hold still counts.
    await sql(`update "Stock" set available = available + $2 where id = $1`, [
      stock!.id,
      stock!.available - 1,
    ]);
  }
});

for (const [what, name, change, back] of [
  [
    "was paused",
    "Björk-Anders Lykke",
    `update "Offer" set "offerStatus" = 'paused' where "musicEventId" = $1::uuid`,
    `update "Offer" set "offerStatus" = 'active' where "musicEventId" = $1::uuid`,
  ],
  [
    "stopped because the concert is postponed",
    "Mateo Peñaranda",
    `update "MusicEvent" set "eventStatus" = 'postponed' where id = $1::uuid`,
    `update "MusicEvent" set "eventStatus" = 'scheduled' where id = $1::uuid`,
  ],
] as const) {
  test(`says so when the sale ${what} meanwhile, and holds nothing`, async ({
    page,
  }) => {
    await openConcert(page, name);
    const id = idIn(page.url());
    await add(page, "Standing").click();
    await sql(change, [id]);
    try {
      await hold(page).click();
      await expect(
        page.getByText("These tickets aren't on sale any more."),
      ).toBeVisible();
    } finally {
      await sql(back, [id]);
    }
    await page.goto("/orders");
    await expect(page.getByText(/You have no orders/)).toBeVisible();
  });
}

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

test("nobody can let go of the tickets of another guest", async ({
  page,
  browser,
}) => {
  await holdOne(page);
  const { origin, pathname } = new URL(page.url());
  const other = await browser.newContext();
  const cancel = () =>
    other.request.post(`${origin}/api${pathname}/cancel`, {
      headers: { origin },
      data: {},
    });
  expect((await cancel()).ok()).toBe(false);
  await other.request.post(`${origin}/api/session`, {
    headers: { origin },
    data: {},
  });
  expect(await other.cookies()).toHaveLength(1);
  expect((await cancel()).ok()).toBe(false);
  await page.reload();
  await expect(page.getByText(/held until \d\d:\d\d\./)).toBeVisible();
});

test("can't find an address that is no order, also for a guest with orders", async ({
  page,
}) => {
  await holdOne(page);
  for (const address of [
    "/orders/nothing-here",
    "/orders/ord_01890000000070008000000000000000",
    new URL(page.url()).pathname.replace("ord_", "con_"),
  ]) {
    const response = await page.goto(address);
    expect(response?.status()).toBe(404);
    await expect(page.getByText(/We can't find this order/)).toBeVisible();
  }
});

test("each new hold keeps the same guest for 7 days again", async ({
  page,
  context,
}) => {
  await holdOne(page);
  const [before] = await context.cookies();
  await context.addCookies([
    { ...before!, expires: Date.now() / 1000 + 86_400 },
  ]);
  await openConcert(page, "The Buttonwood Band");
  await add(page, "Child").click();
  await hold(page).click();
  await expect(page).toHaveURL(/\/orders\/ord_/);
  const [after] = await context.cookies();
  expect((after!.expires - Date.now() / 1000) / 86_400).toBeCloseTo(7, 1);
  await page.goto("/orders");
  const names = page.getByRole("main").getByRole("article");
  await expect(names).toHaveCount(2);
  await expect(names.first()).toContainText("The Buttonwood Band");
  await expect(names.last()).toContainText(concertName);
});

test("a guest whose session is over has no orders, and can hold again", async ({
  page,
  context,
}) => {
  await holdOne(page);
  const order = page.url();
  await sql(
    `update "Session" set expires = now() where "userId" = (select "customerId" from "Order" where id = $1::uuid)`,
    [idIn(order)],
  );
  await page.goto("/orders");
  await expect(page.getByText(/You have no orders/)).toBeVisible();
  expect((await page.goto(order))?.status()).toBe(404);
  await holdOne(page);
  expect(page.url()).not.toBe(order);
  expect(await context.cookies()).toHaveLength(1);
});

test("my orders shows what became of each, and leads to older ones", async ({
  page,
}) => {
  await holdOne(page);
  // 21 older orders of the same guest, the oldest one with 9 tickets.
  await sql(
    `with older as (
       insert into "Order" (id, "dateCreated", "customerId", "organizerId", "musicEventId", "idempotencyKey", "requestHash", "orderStatus", "ticketCount", "totalInCents", "priceCurrency", "dateClosed")
       select uuidv7(n * interval '-1 minute'), now() - n * interval '1 minute', "customerId", "organizerId", "musicEventId", 'older ' || n, 'x',
         case n when 1 then 'expired' when 2 then 'paid' else 'cancelled' end, case when n = 21 then 9 else 2 end, 11000, 'EUR', case when n <> 2 then now() end
       from "Order", generate_series(1, 21) n where id = $1::uuid
       returning id
     )
     insert into "Reservation" ("orderId", "reservationStatus", expires, "dateEnded")
     select id, 'released', now(), now() from older`,
    [idIn(page.url())],
  );
  await page.goto("/orders");
  const rows = page.getByRole("main").getByRole("listitem");
  await expect(rows).toHaveCount(20);
  await expect(rows.nth(0)).toContainText("Held, not paid yet");
  await expect(rows.nth(1)).toContainText("Paid");
  await expect(rows.nth(2)).toContainText("Expired");
  await expect(rows.nth(3)).toContainText("Let go");
  // With more pages, a total could miss an order.
  await expect(page.getByText(/tickets paid/)).toHaveCount(0);
  await page.getByRole("link", { name: "Older orders" }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toContainText("9 tickets");
  await expect(page.getByRole("link", { name: "Older orders" })).toHaveCount(0);
});

for (const address of [
  "/",
  "/orders",
  "/orders/nothing-here",
  "/concerts/nothing-here",
  "/status",
  "/nothing-here",
]) {
  test(`${address} links to my orders, and says that it is a demo`, async ({
    page,
  }) => {
    await page.goto(address);
    await expect(
      page.getByRole("complementary", { name: "About this website" }),
    ).toContainText("This is a demo website");
    await expect(page.getByRole("link", { name: "My orders" })).toHaveAttribute(
      "href",
      "/orders",
    );
  });
}

test("everything to press while holding is large enough, and shows its focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openConcert(page);
  await add(page, "Balcony seat").click();
  const large = async () => {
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
  await large();
  await seats(page, "Balcony seat").focus();
  await page.keyboard.press("ArrowUp");
  await expect(seats(page, "Balcony seat")).toHaveCSS("outline-width", "3px");
  await expect(seats(page, "Balcony seat")).toHaveCSS("outline-style", "solid");
  await hold(page).click();
  await expect(page).toHaveURL(/\/orders\/ord_/);
  await large();
});

test.describe("without scripts, on the page of a concert", () => {
  test.use({ javaScriptEnabled: false });
  test("still shows the prices, with nothing to press that can't work", async ({
    page,
  }) => {
    await openConcert(page);
    await expect(page.getByText("€55.00")).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
  });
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

test("a retry after the order was let go holds the tickets again", async ({
  page,
}) => {
  await openConcert(page);
  await page.route("**/api/orders", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await add(page, "Balcony seat").click();
  await hold(page).click();
  await expect(page.getByText(/We didn't get an answer/)).toBeVisible();
  await page.unroute("**/api/orders");
  await page.getByRole("link", { name: "My orders" }).click();
  await page.getByRole("link", { name: /Held, not paid yet/ }).click();
  await page.getByRole("button", { name: "Let these tickets go" }).click();
  await expect(page.getByText("You let these tickets go.")).toBeVisible();
  await openConcert(page);
  await add(page, "Balcony seat").click();
  await hold(page).click();
  await expect(page.getByText(/held until/)).toBeVisible();
});
