import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";

export const phone = { width: 360, height: 640 };

/** Axe finds no mistakes on this page, in light and in dark. */
export async function isAccessible(page: Page) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations, `in ${colorScheme}`).toEqual([]);
  }
}

/** Nobody has to scroll sideways on a phone. */
export async function fitsAPhone(page: Page) {
  expect(page.viewportSize()).toEqual(phone);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(phone.width);
}

/** Presses Tab until the focus is there, so it can surely be reached without a mouse. */
export async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 40; presses++) {
    if (await target.evaluate((one) => one === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}
