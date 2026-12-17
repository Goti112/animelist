import { expect, test } from "@playwright/test";

test("sign up, pick a username, see the list, sign-out protection", async ({ page, context }) => {
  const id = Date.now();
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`user${id}@test.dev`);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();

  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("Username").fill(`user${id}`);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page).toHaveURL(/\/list/);
  await expect(page.getByText("Your list is empty")).toBeVisible();

  await context.clearCookies();
  await page.goto("/list");
  await expect(page).toHaveURL(/\/sign-in/);
});
