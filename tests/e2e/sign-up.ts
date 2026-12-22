import { test as base, expect, type Page } from "@playwright/test";

/** `newVisitor` opens a page for somebody else, with a session of their own, closed at the end. */
export const test = base.extend<{ newVisitor: () => Promise<Page> }>({
  newVisitor: async ({ browser }, provide) => {
    const opened: Page[] = [];
    await provide(async () => {
      const page = await (await browser.newContext()).newPage();
      opened.push(page);
      return page;
    });
    for (const page of opened) await page.context().close();
  },
});

/** Better Auth limits tries per IP; this makes each test act as its own visitor. */
export async function asOwnVisitor(page: Page) {
  const ip = Array.from({ length: 4 }, () => Math.floor(Math.random() * 254) + 1).join(".");
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
}

/** Creates a new account and ends on its empty list; returns its email. */
export async function signUp(page: Page) {
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  await asOwnVisitor(page);
  const email = `list${id}@test.dev`;
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("Username").fill(`l${id}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/list/);
  return email;
}

/** Opens the menu with the account's links and "Sign out". */
export async function openAccountMenu(page: Page) {
  const button = page.getByRole("banner").getByRole("button", { expanded: false });
  // A click before the page is interactive does nothing.
  await expect(async () => {
    await button.click({ timeout: 1000 });
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 1000 });
  }).toPass();
}

export const usernameOf = (email: string) => email.replace("list", "l").split("@")[0];
