import { expect, test } from "@playwright/test";
import { fitsAPhone, isAccessible, phone } from "./looks.ts";

const labels = [
  "Web app",
  "Backend",
  "Database",
  "Worker",
  "Payment simulator",
  "Email simulator",
];

// checks/apps.sh stops one part and runs this file again, to see that the page tells the truth.
const stopped = process.env["STOPPED_PART"];

test("says for each part whether it works", async ({ page }) => {
  await page.goto("/status");
  await expect(
    page.getByText("This is a demo website for learning."),
  ).toBeVisible();
  for (const label of labels) {
    const words = label === stopped ? "Doesn't work" : "Works";
    await expect(
      page.getByRole("listitem").filter({ hasText: label }),
    ).toHaveText(label + words);
  }
});

for (const path of ["/status", "/components"]) {
  test(`${path} has no mistakes that axe finds, and fits a phone`, async ({
    page,
  }) => {
    await page.goto(path);
    await isAccessible(page);
    await page.setViewportSize(phone);
    await fitsAPhone(page);
  });
}

test("shows the components in light and in dark, on any device", async ({
  page,
}) => {
  await page.goto("/components");
  const background = (theme: string) =>
    page
      .locator(`[data-theme="${theme}"]`)
      .evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(await background("light")).toBe("rgb(255, 255, 255)");
  expect(await background("dark")).toBe("rgb(11, 20, 27)");
});

test.describe("on a device in New Zealand", () => {
  test.use({ timezoneId: "Pacific/Auckland" });
  test("shows a moment in the visitor's own time, with its day where that is asked", async ({
    page,
  }) => {
    await page.goto("/components");
    // 18:14 on 10 July in UTC.
    await expect(page.getByText(/^Held until/).first()).toHaveText(
      "Held until 06:14",
    );
    await expect(page.getByText(/^Received/).first()).toHaveText(
      "Received Sunday 11 July 2027, 06:14",
    );
  });
});
