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
  await page.goto("/");
  for (const label of labels) {
    const words = label === stopped ? "Doesn't work" : "Works";
    await expect(
      page.getByRole("listitem").filter({ hasText: label }),
    ).toHaveText(label + words);
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`has no accessibility mistakes that axe finds, in ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
