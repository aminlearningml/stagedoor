import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const labels = [
  "Web app",
  "Backend",
  "Database",
  "Worker",
  "Payment simulator",
  "Email simulator",
];

// checks/apps.sh stops one part and runs this again, to see that the page tells the truth.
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
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${path} has no mistakes that axe finds, in ${colorScheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    });
  }

  test(`${path} fits a phone of 360 pixels without scrolling sideways`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto(path);
    const width = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(width).toBeLessThanOrEqual(360);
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
