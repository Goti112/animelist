import { expect, test } from "@playwright/test";
import { openAccountMenu } from "./sign-up";

test("sign up, pick a username, see the list, sign out", async ({ page, context }) => {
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
  await expect(page.getByRole("banner").getByRole("button", { name: `user${id}` })).toBeVisible();

  // A failed sign-out must say so and leave the button usable.
  await page.route("**/api/auth/sign-out", (route) => route.abort());
  await openAccountMenu(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't sign out" })).toBeVisible();
  await expect(page).toHaveURL(/\/list/);
  await page.unroute("**/api/auth/sign-out");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.goto("/list");
  await expect(page).toHaveURL(/\/sign-in/);
  // The session is gone on the server too, not just hidden in this browser.
  expect((await context.request.get("/api/auth/get-session")).ok()).toBe(true);
  expect(await (await context.request.get("/api/auth/get-session")).json()).toBeNull();
});
