import { expect, type Page } from "@playwright/test";
import { signUp, test } from "./sign-up";

test.use({ viewport: { width: 320, height: 640 } });

async function addShow(page: Page) {
  await page.goto("/search?q=frieren");
  await page.locator("main:visible").getByRole("link", { name: /Frieren/ }).first().click();
  await page.getByRole("button", { name: "Add to list", exact: true }).click();
  await expect(page.getByLabel("Status")).toBeVisible();
}

test("nothing is cut off on a narrow phone, nor with text twice as big", async ({ page }) => {
  await signUp(page);
  await addShow(page);
  const browser = await page.context().newCDPSession(page);
  for (const path of ["/list", "/settings"]) {
    await page.goto(path);
    await expect(page.locator("main:visible").getByRole("combobox").or(page.getByLabel("Username")).first()).toBeVisible();
    const tooWide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect.soft(await tooWide(), path).toBe(0);
    // As somebody who sets it so in their browser: the breakpoints follow it too.
    await browser.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
    await expect.soft.poll(tooWide, `${path}, big text`).toBe(0);
    await browser.send("Page.setFontSizes", { fontSizes: { standard: 16 } });
  }
});

test("the bar at the bottom never covers what the keyboard is on", async ({ page }) => {
  await signUp(page);
  await addShow(page);
  await page.goto("/settings");
  await expect(page.getByLabel("Username")).toBeVisible();
  const covered = () =>
    page.evaluate(() => {
      const bar = [...document.querySelectorAll("nav")].find((nav) => getComputedStyle(nav).position === "fixed")!;
      const on = document.activeElement!;
      return !bar.contains(on) && on !== document.body && on.getBoundingClientRect().bottom > bar.getBoundingClientRect().top
        ? on.outerHTML.slice(0, 90)
        : null;
    });
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    expect(await covered()).toBeNull();
  }
});
