import { expect, type Page } from "@playwright/test";
import { signUp, test, usernameOf } from "./sign-up";

/** The address of the picture shown when a profile's link is shared. */
async function imageOf(page: Page, username: string) {
  await page.goto(`/u/${username}`);
  const url = await page.locator('meta[property="og:image"]').first().getAttribute("content");
  return new URL(url!).pathname;
}

test("share a profile, then make it private", async ({ page, newVisitor }) => {
  await signUp(page);
  await page.goto("/import");
  await page.getByRole("tab", { name: "AniList" }).click();
  await page.getByLabel("AniList username").fill("fixture_user");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByRole("status")).toContainText("2 added", { timeout: 20_000 });

  await page.getByRole("banner").getByRole("link", { name: "My list" }).click();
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

  const visitor = await newVisitor();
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
  // Firefox gives up on an address opened while the last one is still arriving.
  await visitor.waitForLoadState("networkidle");
  await visitor.goto(`${url}?status=nope&page=abc&page=2`);
  await expect(visitorList.getByRole("listitem")).toHaveCount(2);

  const picture = await visitor.request.get(await imageOf(visitor, url.split("/u/")[1]));
  expect(picture.headers()).toMatchObject({
    "content-type": "image/png",
    "cache-control": "no-store",
  });
  expect((await picture.body()).length).toBeGreaterThan(5_000);

  await page.getByRole("button", { name: "Make private" }).click();
  await expect(page.getByRole("button", { name: "Make public" })).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await visitor.reload();
  await expect(visitor.getByText("This profile is private")).toBeVisible();
  expect(await visitor.content()).not.toMatch(/Frieren|ONE PIECE/);
  // The preview of a private profile is the same picture for everyone.
  const preview = async (name: string) =>
    (await visitor.request.get(await imageOf(visitor, name))).body();
  const username = url.split("/u/")[1];
  const other = await newVisitor();
  const otherName = usernameOf(await signUp(other));
  await other.goto("/settings");
  await other.getByRole("button", { name: "Make private" }).click();
  await expect(other.getByRole("button", { name: "Make public" })).toBeVisible();
  const mine = await preview(username);
  expect(mine.equals(await preview(otherName))).toBe(true);
});

test("a profile that does not exist", async ({ page }) => {
  await page.goto("/u/nobody_here");
  await expect(page.getByText("This page could not be found")).toBeVisible();
});

test("the year in review counts what was finished, and visitors can see it", async ({
  page,
  newVisitor,
}) => {
  const username = usernameOf(await signUp(page));
  await page.goto("/search?q=frieren");
  await page.getByRole("link", { name: /Frieren/ }).first().click();
  const answered = () => page.waitForResponse((r) => r.request().method() === "POST" && r.ok());
  let saved = answered();
  await page.getByRole("button", { name: "Add to list", exact: true }).click();
  await saved;
  saved = answered();
  await page.getByLabel("Status").selectOption("completed");
  await saved;
  saved = answered();
  await page.getByLabel("Started").fill("2026-01-05");
  await page.getByLabel("Started").blur();
  await saved;
  saved = answered();
  await page.getByLabel("Finished").fill("2026-02-01");
  await page.getByLabel("Finished").blur();
  await saved;

  await page.goto(`/u/${username}`);
  await page.getByRole("link", { name: "Your 2026 in review" }).click();
  await expect(page.getByRole("heading", { name: "Busiest in February" })).toBeVisible();

  const visitor = await newVisitor();
  await visitor.goto(`/u/${username}/year/2026`);
  await expect(visitor.getByText("Shows finished", { exact: true })).toBeVisible();
  const image = visitor.locator('meta[property="og:image"]').first();
  const address = new URL((await image.getAttribute("content"))!).pathname;
  expect(address).toContain("/year/2026/");
  const picture = await visitor.request.get(address);
  expect(picture.headers()).toMatchObject({
    "content-type": "image/png",
    "cache-control": "no-store",
  });
  await visitor.goto(`/u/${username}/year/2025`);
  await expect(visitor.getByText("Nothing finished in 2025")).toBeVisible();
  await expect(visitor.getByRole("link", { name: "2026", exact: true })).toBeVisible();
  await visitor.goto(`/u/${username}/year/99999`);
  await expect(visitor.getByText("This page could not be found")).toBeVisible();
});
