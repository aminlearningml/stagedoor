import { expect, test } from "@playwright/test";

// What the layout and the header give to every page (RFC-001 to RFC-003).
test("every page says that it is a demo, stays out of search engines, and leads to your orders and emails", async ({
  page,
}) => {
  await page.goto("/?search=Juniper");
  const concert = await page
    .getByRole("main")
    .getByRole("listitem")
    .getByRole("link")
    .first()
    .getAttribute("href");
  for (const [address, status] of [
    ["/", 200],
    ["/?search=paradiso", 200],
    ["/?search=xyzzy", 200],
    [concert!, 200],
    ["/orders", 200],
    ["/inbox", 200],
    ["/status", 200],
    ["/concerts/nothing-here", 404],
    ["/orders/nothing-here", 404],
    ["/inbox/nothing-here", 404],
    ["/nothing-here", 404],
  ] as const) {
    await test.step(address, async () => {
      expect((await page.goto(address))?.status()).toBe(status);
      const band = page.getByRole("complementary", {
        name: "About this website",
      });
      await expect(band).toHaveText(
        "This is a demo website for learning. The concerts are made up, and no tickets are really sold.",
      );
      // There is no way to close it.
      await expect(band.getByRole("button")).toHaveCount(0);
      await expect(page).toHaveTitle(/demo/);
      // Next.js adds one of its own to a page that isn't there.
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
        "content",
        /noindex/,
      );
      for (const [name, href] of [
        ["My orders", "/orders"],
        ["Demo inbox", "/inbox"],
      ] as const)
        await expect(page.getByRole("link", { name })).toHaveAttribute(
          "href",
          href,
        );
    });
  }
});
