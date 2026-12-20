import { expect, type Page, test } from "@playwright/test";

async function signUp(page: Page) {
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  // Better Auth allows 3 sign-ups per IP every 10 seconds; each test acts as its own visitor.
  const ip = Array.from({ length: 4 }, () => Math.floor(Math.random() * 254) + 1).join(".");
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`list${id}@test.dev`);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("Username").fill(`l${id}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/list/);
}

async function openFromSearch(page: Page, query: string, title: RegExp) {
  await page.goto("/search");
  await page.getByRole("searchbox").fill(query);
  await page.getByRole("searchbox").press("Enter");
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

/** Runs `act` and waits until the server has answered the action it triggers. */
async function saved(page: Page, act: () => Promise<unknown>) {
  const response = page.waitForResponse((r) => r.request().method() === "POST" && r.ok());
  await act();
  await (await response).finished();
}

test("search, add, track and rate a show", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "frieren", /Frieren/);
  await page.getByRole("button", { name: "Add to list" }).click();
  await expect(page.getByLabel("Status")).toHaveValue("planning");

  await page.goto("/list");
  await page.getByRole("link", { name: /Plan to watch/ }).click();
  const row = page.getByRole("listitem").filter({ hasText: "Frieren" });
  await expect(row).toContainText("0 / 28");
  await row.getByRole("button", { name: "+1" }).click();
  await expect(row).toBeHidden();

  await page.getByRole("link", { name: /Watching/ }).click();
  await expect(row).toContainText("1 / 28");
  await saved(page, () => row.getByLabel("Score").selectOption("9.5"));

  await page.reload();
  await expect(row).toContainText("1 / 28");
  await expect(row.getByLabel("Score")).toHaveValue("9.5");
});

test("quick taps on +1 all count", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "one piece", /ONE PIECE/);
  await page.getByRole("button", { name: "Add to list" }).click();
  const plusOne = page.getByRole("button", { name: "+1" });
  await plusOne.click();
  await plusOne.click();
  await plusOne.click();
  await expect(page.getByText("3 / ?")).toBeVisible();

  await expect(async () => {
    await page.goto("/list");
    await expect(page.getByRole("listitem")).toContainText("3 / ?", { timeout: 1000 });
  }).toPass();
});

test("a failed save goes back and says so", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "frieren", /Frieren/);
  await page.getByRole("button", { name: "Add to list" }).click();
  await expect(page.getByText("0 / 28")).toBeVisible();

  await page.route("**/*", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await page.getByRole("button", { name: "+1" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't save" })).toBeVisible();
  await expect(page.getByText("0 / 28")).toBeVisible();
});

test("visitors can look but not add", async ({ page }) => {
  await openFromSearch(page, "frieren", /Frieren/);
  await expect(page.getByText("MADHOUSE")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add to list" })).toHaveCount(0);
  await page.goto("/anime/999999999");
  await expect(page.getByText("This page could not be found")).toBeVisible();
});
