import { expect, test } from "@playwright/test";
import { signUp, usernameOf } from "./sign-up";

test("home says what it is for and links to search", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Keep your place in every anime");
  await expect(page.getByRole("link", { name: "Search anime" })).toHaveAttribute("href", "/search");
});

test("home of someone signed in keeps what they are watching", async ({ page }) => {
  await signUp(page);
  await page.goto("/");
  await expect(page.getByText("You aren't watching anything")).toBeVisible();
  await page.goto("/search?q=frieren");
  const show = page.getByRole("listitem").filter({ hasText: "Frieren" }).first();
  await show.getByRole("button", { name: "Add to list" }).click();
  await expect(show.getByText("On your list")).toBeVisible();
  // What they only plan to watch is where they expect it, not behind an empty section.
  await page.goto("/list");
  await expect(page.locator("main:visible").getByRole("link", { name: /Frieren/ }).first()).toBeVisible();
  await page.goto("/");
  const waiting = page.locator("main:visible").getByRole("region", { name: "Keep watching" });
  await expect(waiting).toContainText("Frieren");
  await waiting.getByRole("button", { name: "+1" }).click();
  await expect(page.getByLabel("Status")).toHaveValue("watching");
  await page.getByRole("link", { name: "Animelist" }).click();
  await expect(page.getByRole("region", { name: "Keep watching" })).toContainText("Frieren");
});

test("the season pages", async ({ page }) => {
  await page.goto("/season");
  await expect(page.getByRole("heading", { level: 1, name: "This week" })).toBeVisible();
  const seasons = page.getByRole("navigation", { name: "Seasons" });
  await seasons.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/season\/\d{4}\/(winter|spring|summer|fall)$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^(Winter|Spring|Summer|Fall) \d{4}$/);
  await page.goto("/season/2026/monsoon");
  await expect(page.getByText("This page could not be found")).toBeVisible();
});

test("the site can be installed as an app", async ({ page }) => {
  await page.goto("/");
  const address = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await page.request.get(address!)).json();
  expect(manifest).toMatchObject({ start_url: "/", display: "standalone" });
  for (const { src } of manifest.icons) {
    const icon = await page.request.get(src);
    expect(icon.headers()["content-type"], src).toBe("image/png");
  }
  const session = await page.context().newCDPSession(page);
  expect((await session.send("Page.getInstallabilityErrors")).installabilityErrors).toEqual([]);
});

test("a new profile says how to begin, not a page of zeros", async ({ page }) => {
  const username = usernameOf(await signUp(page));
  await page.goto(`/u/${username}`);
  await expect(page.getByRole("link", { name: "Import your list" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Stats" })).toHaveCount(0);
});

test("beginning one plan at home leaves the others there, and a failed save says so", async ({
  page,
}) => {
  await signUp(page);
  for (const [query, title] of [["frieren", /Frieren/], ["one piece", /ONE PIECE/]] as const) {
    await page.goto(`/search?q=${query}`);
    const show = page.getByRole("listitem").filter({ hasText: title }).first();
    await show.getByRole("button", { name: "Add to list" }).click();
    await expect(show.getByText("On your list")).toBeVisible();
  }
  await page.goto("/");
  const row = (title: RegExp) =>
    page.locator("main:visible").getByRole("region", { name: "Keep watching" })
      .getByRole("listitem").filter({ hasText: title });
  let posts = 0;
  await page.route("http://localhost:3000/", (route) =>
    route.request().method() === "POST" && ++posts === 2 ? route.abort() : route.continue(),
  );
  await row(/Frieren/).getByRole("button", { name: "+1" }).click();
  await row(/ONE PIECE/).getByRole("button", { name: "+1" }).click();
  await expect(row(/ONE PIECE/).getByText("Couldn't save.")).toBeVisible();
  await expect(row(/Frieren/).getByLabel("Status")).toHaveValue("watching");
  await expect(row(/ONE PIECE/).getByLabel("Status")).toHaveValue("planning");
});
