import { expect, test } from "@playwright/test";

// The second run of checks/apps.sh, in which the payment simulator doesn't work.
test.skip(
  process.env["STOPPED_PART"] !== "Payment simulator",
  "this needs a payment simulator that doesn't work",
);

test("without the payment simulator, the tickets stay held and nothing says that it failed", async ({
  page,
}) => {
  await page.goto("/?search=Juniper");
  await page
    .getByRole("link", { name: /Juniper & the Tides/ })
    .first()
    .click();
  await page
    .getByRole("listitem")
    .filter({ hasText: "Balcony seat" })
    .getByRole("button", { name: /increase/i })
    .click();
  await page.getByRole("button", { name: "Hold tickets" }).click();
  await page.getByRole("button", { name: /^Pay/ }).click();
  await expect(page.getByText(/We're checking your payment/)).toBeVisible();
  await expect(page.getByText(/didn't go through/)).toHaveCount(0);
  await page.getByRole("link", { name: "My orders" }).click();
  await expect(
    page.getByRole("link", { name: /1 ticket Checking your payment/ }),
  ).toBeVisible();
});
