import { expect, test } from "@playwright/test";
import { signUp } from "./sign-up";

test("share a profile, then make it private", async ({ page, browser }) => {
  await signUp(page);
  await page.goto("/import");
  await page.getByRole("tab", { name: "AniList" }).click();
  await page.getByLabel("AniList username").fill("fixture_user");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByRole("status")).toContainText("2 added", { timeout: 20_000 });

  await page.goto("/list");
  await page.getByRole("link", { name: /^@/ }).click();
  await expect(page).toHaveURL(/\/u\/l\d+$/);
  const url = page.url();
  const favorites = page.getByRole("region", { name: "Favourites" });
  const list = page.getByRole("region", { name: "List" });
  await list.getByRole("button", { name: "Add ONE PIECE to favourites" }).click();
  await expect(favorites.getByRole("listitem")).toContainText(["ONE PIECE"]);
  await list.getByRole("button", { name: /Add Frieren.* to favourites/ }).click();
  await expect(favorites.getByRole("listitem")).toContainText(["ONE PIECE", "Frieren"]);
  await favorites.getByRole("button", { name: /Move Frieren.* up/ }).click();
  await expect(favorites.getByRole("listitem")).toContainText(["Frieren", "ONE PIECE"]);
  await favorites.getByRole("button", { name: "Remove ONE PIECE from favourites" }).click();
  await expect(favorites.getByRole("listitem")).toHaveCount(1);

  // In a row, without waiting for the page to catch up.
  await favorites.getByRole("button", { name: /Remove Frieren/ }).click();
  await list.getByRole("button", { name: "Add ONE PIECE to favourites" }).click();
  await list.getByRole("button", { name: /Add Frieren.* to favourites/ }).click();
  await expect(favorites.getByRole("listitem")).toContainText(["ONE PIECE", "Frieren"]);
  await page.reload();
  await expect(favorites.getByRole("listitem")).toContainText(["ONE PIECE", "Frieren"]);
  await favorites.getByRole("button", { name: "Remove ONE PIECE from favourites" }).click();
  await expect(favorites.getByRole("listitem")).toHaveCount(1);

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  await expect(visitor.getByRole("heading", { level: 1, name: /^@l\d+$/ })).toBeVisible();
  await expect(
    visitor.getByRole("region", { name: "Favourites" }).getByRole("listitem"),
  ).toContainText(["Frieren"]);
  const visitorList = visitor.getByRole("region", { name: "List" });
  await expect(visitorList.getByRole("listitem")).toHaveCount(2);
  await expect(visitor.getByRole("main").getByRole("button")).toHaveCount(0);
  await visitorList.getByRole("link", { name: /Watching/ }).click();
  await expect(visitorList.getByRole("listitem")).toContainText(["ONE PIECE"]);
  await visitor.goto(`${url}?status=nope&page=abc&page=2`);
  await expect(visitorList.getByRole("listitem")).toHaveCount(2);

  await page.getByRole("button", { name: "Make private" }).click();
  await expect(page.getByRole("button", { name: "Make public" })).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await visitor.reload();
  await expect(visitor.getByText("This profile is private")).toBeVisible();
  expect(await visitor.content()).not.toMatch(/Frieren|ONE PIECE/);
});

test("a profile that does not exist", async ({ page }) => {
  await page.goto("/u/nobody_here");
  await expect(page.getByText("This page could not be found")).toBeVisible();
});
