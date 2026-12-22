import { expect, type Page, test } from "@playwright/test";
import { openAccountMenu, signUp } from "./sign-up";

const summary = (page: Page) => page.getByRole("status");
// An import takes a few seconds: the page polls every two.
const slowly = { timeout: 20_000 };

test("import from AniList, then again", async ({ page }) => {
  await signUp(page);
  await page.getByRole("link", { name: /Import your list/ }).click();
  await expect(page.getByRole("heading", { name: "Import your list" })).toBeVisible();
  await page.getByRole("tab", { name: "AniList" }).click();
  await page.getByLabel("AniList username").fill("fixture_user");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(summary(page)).toContainText("2 added", slowly);

  await page.goto("/list?status=completed");
  await expect(page.getByRole("listitem")).toContainText(["Frieren"]);
  await page.goto("/list?status=watching");
  await expect(page.getByRole("listitem")).toContainText(["ONE PIECE"]);

  await page.goto("/import");
  await page.getByRole("tab", { name: "AniList" }).click();
  await page.getByLabel("AniList username").fill("fixture_user");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(summary(page)).toContainText("2 unchanged", slowly);
});

test("import a MyAnimeList export file", async ({ page }) => {
  await signUp(page);
  await page.goto("/import");
  await page.getByRole("tab", { name: "MAL export file" }).click();
  await page.getByLabel("Export file").setInputFiles("tests/import/fixtures/mal-export.xml");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(summary(page)).toContainText("2 skipped", slowly);
  await page.getByText("Show skipped").click();
  await expect(page.getByText("Samurai Champloo")).toBeVisible();

  await page.getByLabel("Export file").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a list"),
  });
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText("That isn't a MyAnimeList anime export.")).toBeVisible();

  await page.getByLabel("Export file").setInputFiles({
    name: "huge.xml",
    mimeType: "text/xml",
    buffer: Buffer.alloc(5 * 1024 * 1024),
  });
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText("That file is too big (max 4 MB).")).toBeVisible();
});

test("a user that does not exist", async ({ page }) => {
  await signUp(page);
  await page.goto("/import");
  await page.getByRole("tab", { name: "MyAnimeList" }).click();
  await page.getByLabel("MyAnimeList username").fill("nobody");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(summary(page)).toContainText("We couldn't find that user.", slowly);
});

test("the header links work right after signing in", async ({ page }) => {
  const email = await signUp(page);
  await openAccountMenu(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/list/);
  await openAccountMenu(page);
  await page.getByRole("link", { name: "Import", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Import your list" })).toBeVisible();
});
