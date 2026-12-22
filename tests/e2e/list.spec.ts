import { expect, type Page, test } from "@playwright/test";
import { signUp } from "./sign-up";

async function openFromSearch(page: Page, query: string, title: RegExp) {
  await page.goto("/search");
  await page.getByRole("main").getByRole("searchbox").fill(query);
  await page.getByRole("main").getByRole("searchbox").press("Enter");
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
  await page.getByRole("button", { name: "Add to list", exact: true }).click();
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
  await saved(page, () => page.getByRole("button", { name: "Add to list", exact: true }).click());
  const plusOne = page.getByRole("button", { name: "+1" });
  // Taps are sent one after another, and a full page load drops those still waiting.
  let answered = 0;
  page.on("response", (r) => {
    if (r.request().method() === "POST" && r.ok()) answered++;
  });
  await plusOne.click();
  await plusOne.click();
  await plusOne.click();
  await expect(page.getByText("3 / ?")).toBeVisible();
  await expect.poll(() => answered).toBe(3);

  await expect(async () => {
    await page.goto("/list");
    await expect(page.getByRole("listitem")).toContainText("3 / ?", { timeout: 1000 });
  }).toPass();
});

test("a failed save goes back and says so", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "frieren", /Frieren/);
  await page.getByRole("button", { name: "Add to list", exact: true }).click();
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
  await expect(page.getByRole("button", { name: "Add to list", exact: true })).toHaveCount(0);
  await page.goto("/anime/999999999");
  await expect(page.getByText("This page could not be found")).toBeVisible();
});

test("jump to an episode, go back, and rate each part", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "frieren", /Frieren/);
  await page.getByRole("button", { name: "Add to list", exact: true }).click();
  await page.getByRole("button", { name: "0 / 28" }).click();
  await saved(page, async () => {
    await page.getByLabel("Episodes watched").fill("28");
    await page.keyboard.press("Enter");
  });
  await expect(page.getByLabel("Status")).toHaveValue("completed");
  await expect(page.getByRole("button", { name: "28 / 28" })).toBeFocused();
  await page.getByRole("button", { name: "28 / 28" }).click();
  await saved(page, async () => {
    await page.getByLabel("Episodes watched").fill("12");
    await page.keyboard.press("Enter");
  });
  await expect(page.getByLabel("Status")).toHaveValue("watching");

  await page.getByRole("button", { name: "More scores" }).click();
  await saved(page, () => page.getByLabel("Music").selectOption("10"));
  await page.reload();
  await expect(page.getByRole("button", { name: "12 / 28" })).toBeVisible();
  await page.getByRole("button", { name: /More scores\s*1\/4/ }).click();
  await expect(page.getByLabel("Music")).toHaveValue("10");

  await page.getByRole("button", { name: "Remove from my list" }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add to list", exact: true })).toBeVisible();
});

test("the search box keeps what was typed and follows the address", async ({ page }) => {
  await page.goto("/search", { waitUntil: "commit" });
  const box = page.getByRole("searchbox", { name: "Search anime" });
  await box.fill("frieren");
  await page.waitForLoadState("networkidle");
  await expect(box).toHaveValue("frieren");
  await box.press("Enter");
  await expect(page.getByRole("main").getByRole("listitem")).toContainText(["Frieren"]);

  const header = page.getByRole("searchbox", { name: "Find an anime" });
  await header.fill("one piece");
  await header.press("Enter");
  await expect(page.getByRole("main").getByRole("listitem")).toContainText(["ONE PIECE"]);
  await expect(box).toHaveValue("one piece");
  await page.goBack();
  await expect(box).toHaveValue("frieren");
});

test("choosing with the keyboard saves only the final option", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "frieren", /Frieren/);
  await saved(page, () => page.getByRole("button", { name: "Add to list", exact: true }).click());
  await saved(page, () => page.getByRole("button", { name: "+1" }).click());
  const status = page.getByLabel("Status");
  await expect(status).toHaveValue("watching");

  let sent = 0;
  page.on("request", (r) => {
    if (r.method() === "POST") sent++;
  });
  await status.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  await expect(status).toHaveValue("paused");
  await page.keyboard.press("Escape");
  await expect(status).toHaveValue("watching");
  expect(sent).toBe(0);

  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  await saved(page, () => page.keyboard.press("Enter"));
  expect(sent).toBe(1);
  await page.reload();
  await expect(status).toHaveValue("paused");
  await expect(page.getByRole("button", { name: "1 / 28" })).toBeVisible();

  await page.goto("/list?status=paused", { waitUntil: "networkidle" });
  const sort = page.getByLabel("Sort by");
  await sort.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/sort=score/);
  await expect(sort).toBeFocused();
});

test("correct the dates of a show, and browse its genre", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "frieren", /Frieren/);
  await page.getByRole("button", { name: "Add to list", exact: true }).click();
  await page.getByLabel("Finished").fill("2026-02-01");
  await saved(page, () => page.getByLabel("Finished").blur());
  await page.getByLabel("Started").fill("2026-01-05");
  await saved(page, () => page.getByLabel("Started").blur());
  await page.reload();
  await expect(page.getByLabel("Started")).toHaveValue("2026-01-05");
  await expect(page.getByLabel("Finished")).toHaveValue("2026-02-01");

  // A wrong date says so, saves nothing and lets go of the keyboard.
  await expect(async () => {
    // Left before the page is ready after the reload, it goes back to the saved one.
    await page.getByLabel("Finished").fill("2025-01-01");
    await page.getByLabel("Finished").press("Shift+Tab");
    await page.getByLabel("Finished").blur();
    await expect(page.getByText("That is before the start.")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(page.getByLabel("Finished")).not.toBeFocused();
  await page.getByLabel("Finished").fill("2026-02-01");
  await page.getByLabel("Finished").blur();
  await expect(page.getByText("That is before the start.")).toBeHidden();

  await page.getByRole("link", { name: "Fantasy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Fantasy" })).toBeVisible();
  const show = page.getByRole("listitem").filter({ hasText: "Frieren" });
  await expect(show.getByText("On your list")).toBeVisible();
  const response = await page.goto("/genre/nope");
  expect(response?.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  await expect(page.getByText("This page could not be found")).toBeVisible();
});

test("a slow save holds nothing up: more taps count and other pages open", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "one piece", /ONE PIECE/);
  await saved(page, () => page.getByRole("button", { name: "Add to list", exact: true }).click());
  await page.route("**/anime/**", async (route) => {
    if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 4000));
    await route.continue().catch(() => {});
  });
  const plusOne = page.getByRole("button", { name: "+1" });
  await plusOne.click();
  await plusOne.click();
  await expect(page.getByText("2 / ?")).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Season" }).click();
  await expect(page).toHaveURL(/\/season/, { timeout: 3000 });

  // Still on their way: closing now would lose them.
  const dialog = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  await (await dialog).dismiss();
  await expect(async () => {
    const other = await page.context().newPage();
    await other.goto("/list");
    const row = await other
      .getByRole("listitem")
      .innerText({ timeout: 1000 })
      .catch(() => "");
    await other.close();
    expect(row).toContain("2 / ?");
  }).toPass({ timeout: 20_000 });
});

test("changes arrive in the order they were made, even after moving on", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "one piece", /ONE PIECE/);
  await saved(page, () => page.getByRole("button", { name: "Add to list", exact: true }).click());
  let posts = 0;
  await page.route("**/*", async (route) => {
    // The first is by far the slowest.
    if (route.request().method() === "POST" && ++posts === 1) {
      await new Promise((r) => setTimeout(r, 4000));
    }
    await route.continue().catch(() => {});
  });
  await page.getByLabel("Score", { exact: true }).selectOption("8");
  await page.getByLabel("Score", { exact: true }).selectOption("9");
  await page.getByRole("banner").getByRole("link", { name: "Season" }).click();
  await expect(page).toHaveURL(/\/season/, { timeout: 3000 });
  await expect.poll(() => posts, { timeout: 15_000 }).toBe(2);
  await page.waitForLoadState("networkidle");
  await page.goto("/list?status=planning");
  await expect(page.getByLabel("Score", { exact: true })).toHaveValue("9");
});

test("a show added in passing and then removed can be added again on going back", async ({ page }) => {
  await signUp(page);
  await page.goto("/search?q=frieren");
  await page.route("**/search**", async (route) => {
    if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1500));
    await route.continue().catch(() => {});
  });
  const found = page.getByRole("listitem").filter({ hasText: "Frieren" }).first();
  await found.getByRole("button", { name: "Add to list" }).click();
  await found.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/anime\//);
  // It learns of the save by itself, once that ends.
  await page.getByRole("button", { name: "Remove from my list" }).click();
  await saved(page, () => page.getByRole("button", { name: "Remove", exact: true }).click());
  await page.goBack();
  await expect(found.getByRole("button", { name: "Add to list" })).toBeVisible();
});

test.describe("on a Mac", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  });

  // There, arrows open the menu, and only the final choice is reported.
  test("a choice reached with the arrows is saved at once", async ({ page }) => {
    await signUp(page);
    await openFromSearch(page, "frieren", /Frieren/);
    await saved(page, () =>
      page.getByRole("button", { name: "Add to list", exact: true }).click(),
    );
    const status = page.getByLabel("Status");
    await status.focus();
    await saved(page, () => page.keyboard.press("ArrowDown"));
    await expect(status).toBeFocused();
  });
});

test("a choice made before the scripts load does not stay as if it were saved", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "frieren", /Frieren/);
  await saved(page, () => page.getByRole("button", { name: "Add to list", exact: true }).click());
  await expect(page.getByLabel("Status")).toBeVisible();
  const before = await page.getByLabel("Status").inputValue();

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*.js*", async (route) => {
    await held;
    await route.continue().catch(() => {});
  });
  await page.reload({ waitUntil: "commit" });
  await page.getByLabel("Status").selectOption("dropped");
  await page.getByLabel("Started").fill("2020-01-02");
  await page.getByLabel("Finished").fill("2020-03-04");
  release();
  await expect(page.getByLabel("Status")).toHaveValue(before);
  await expect(page.getByLabel("Started")).not.toHaveValue("2020-01-02");
  // Still being typed: kept, and saved on leaving it.
  await expect(page.getByLabel("Finished")).toHaveValue("2020-03-04");
  await saved(page, () => page.getByLabel("Finished").blur());
  await page.reload();
  await expect(page.getByLabel("Finished")).toHaveValue("2020-03-04");
});

test("someone who cannot choose gets one of the shows they plan to watch", async ({ page }) => {
  await signUp(page);
  const titles = [/Frieren/, /ONE PIECE/];
  for (const [i, query] of ["frieren", "one piece"].entries()) {
    await openFromSearch(page, query, titles[i]);
    await saved(page, () =>
      page.getByRole("button", { name: "Add to list", exact: true }).click(),
    );
  }
  await page.goto("/list?status=planning");
  await page.route("**/list?*", async (route) => {
    if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1000));
    await route.continue().catch(() => {});
  });
  const pick = page.getByRole("button", { name: "Pick one for me" });
  await page.context().setOffline(true);
  await pick.click();
  await expect(page.getByText("Couldn't pick one.")).toBeVisible();
  await page.context().setOffline(false);
  await pick.click();
  await expect(pick).toBeDisabled();
  await expect(page).toHaveURL(/\/anime\/\d+$/);
  await expect(
    page.locator("main:visible").getByRole("heading", { level: 1, name: /Frieren|ONE PIECE/ }),
  ).toBeVisible();
});

test("signed out in another tab, saving says so and the picker leads to signing in", async ({
  page,
}) => {
  await signUp(page);
  const titles = [/Frieren/, /ONE PIECE/];
  for (const [i, query] of ["frieren", "one piece"].entries()) {
    await openFromSearch(page, query, titles[i]);
    await saved(page, () =>
      page.getByRole("button", { name: "Add to list", exact: true }).click(),
    );
  }
  await page.goto("/list?status=planning");
  await page.context().clearCookies();
  const row = page.getByRole("listitem").filter({ hasText: "Frieren" });
  await row.getByRole("button", { name: "+1" }).click();
  await expect(row.getByText(/session has ended/)).toBeVisible();
  await page.getByRole("button", { name: "Pick one for me" }).click();
  await expect(page).toHaveURL("/sign-in?next=%2Flist%3Fstatus%3Dplanning");
});

test("a date being typed survives the answer to an earlier change", async ({ page }) => {
  await signUp(page);
  await openFromSearch(page, "frieren", /Frieren/);
  await saved(page, () =>
    page.getByRole("button", { name: "Add to list", exact: true }).click(),
  );
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/anime/*", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  const finished = page.getByLabel("Finished");
  // Completing it puts today there.
  const completed = page.waitForResponse((r) => r.request().method() === "POST");
  await page.getByLabel("Status").selectOption("completed");
  await finished.fill("2026-02-01");
  answer();
  await (await completed).finished();
  await page.waitForTimeout(1000);
  await expect(finished).toHaveValue("2026-02-01");
  await saved(page, () => finished.blur());
  await page.reload();
  await expect(finished).toHaveValue("2026-02-01");
});
