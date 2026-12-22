import { expect, type Page } from "@playwright/test";
import { signUp, test, usernameOf } from "./sign-up";

async function watchFrieren(page: Page) {
  await page.goto("/search?q=frieren");
  await page.getByRole("link", { name: /Frieren/ }).first().click();
  await page.getByRole("button", { name: "Add to list", exact: true }).click();
  await page.getByRole("button", { name: "+1" }).click();
  await expect(page.getByLabel("Status")).toHaveValue("watching");
}

test("find someone, follow them, see what they watch and compare", async ({ page, newVisitor }) => {
  const friend = await newVisitor();
  const name = usernameOf(await signUp(friend));
  await watchFrieren(friend);
  // Resolves only once the server has it.
  await expect(async () => {
    await friend.goto("/list");
    await expect(friend.getByRole("listitem")).toContainText("1 / 28", { timeout: 1000 });
  }).toPass();

  await signUp(page);
  await page.getByRole("banner").getByRole("link", { name: "Activity" }).click();
  await expect(page.getByText("You don't follow anyone yet")).toBeVisible();
  await page.getByRole("searchbox", { name: "Username" }).fill(name);
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByRole("button", { name: `Follow ${name}` }).click();
  await expect(page.getByRole("region", { name: "Activity" })).toContainText(/is watching Frieren/);

  await page.getByRole("region", { name: "Following" }).getByRole("link", { name }).click();
  await expect(page.getByText("1 follower ·")).toBeVisible();
  await page.getByRole("listitem").getByRole("link", { name: /Frieren/ }).click();
  await expect(page.getByRole("region", { name: "People you follow" })).toContainText(name);
  await page.goBack();
  await page.getByRole("link", { name: "Compare tastes" }).click();
  await expect(page.getByText(/you have 0/)).toBeVisible();

  await friend.goto("/feed");
  const followers = friend.getByRole("region", { name: "Followers" });
  await expect(followers.getByRole("listitem")).toHaveCount(1);

  // Going private takes them out of the feed at once.
  await friend.goto("/settings");
  await friend.getByRole("button", { name: "Make private" }).click();
  await expect(friend.getByRole("button", { name: "Make public" })).toBeVisible();
  await page.goto("/feed");
  await expect(page.getByText("Nothing new yet")).toBeVisible();
  expect(await page.getByRole("main").textContent()).not.toContain("Frieren");
  await page.goto(`/u/${name}/compare`);
  await expect(page.getByText("This profile is private")).toBeVisible();

  // And whoever already followed can be sent away.
  await friend.goto("/feed");
  await followers.getByRole("button", { name: /Remove/ }).click();
  await expect(followers).toHaveCount(0);
  await page.goto("/feed");
  await expect(page.getByText("You don't follow anyone yet")).toBeVisible();
});

test("open the followers and following of a profile", async ({ page, newVisitor }) => {
  const friend = await newVisitor();
  const friendName = usernameOf(await signUp(friend));
  const name = usernameOf(await signUp(page));
  await page.goto(`/u/${friendName}`);
  await page.getByRole("button", { name: `Follow ${friendName}` }).click();
  await page.getByRole("link", { name: "1 follower", exact: true }).click();
  await expect(page).toHaveURL(`/u/${friendName}/followers`);
  await expect(page.getByRole("listitem")).toHaveText(`${name} · You`);

  // Follow back from one's own followers; the other tab has it at once.
  await friend.goto(`/u/${friendName}/followers`);
  await friend.getByRole("button", { name: `Follow ${name}` }).click();
  const tabs = friend.getByRole("navigation", { name: "People" });
  await expect(tabs).toContainText("Following 1");
  await tabs.getByRole("link", { name: /Following/ }).click();
  await expect(friend.getByRole("listitem")).toContainText(name);

  // Someone without an account sees the list and no buttons; private people are only counted.
  const stranger = await newVisitor();
  await stranger.goto(`/u/${friendName}/followers`);
  await expect(stranger.getByRole("listitem")).toHaveText(name);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Make private" }).click();
  await expect(page.getByRole("button", { name: "Make public" })).toBeVisible();
  await stranger.reload();
  await expect(stranger.getByText("And 1 private profile")).toBeVisible();
  expect(await stranger.content()).not.toContain(name);
  await stranger.goto(`/u/${name}/following`);
  await expect(stranger.getByText("This profile is private")).toBeVisible();

  await friend.goto(`/u/${friendName}/followers`);
  await friend.getByRole("button", { name: `Remove ${name}` }).click();
  await expect(friend.getByText("Nobody follows you yet")).toBeVisible();
});

test("change the username and password, download the list, delete the account", async ({ page }) => {
  const email = await signUp(page);
  const name = usernameOf(email);
  await page.goto("/settings");
  await page.getByLabel("Username").fill("no spaces");
  await page.getByRole("button", { name: "Save username" }).click();
  await expect(page.getByText("Use only letters, numbers and underscores")).toBeVisible();
  await expect(page.getByLabel("Username")).toHaveValue("no spaces");
  const renamed = `r${name.slice(1)}`;
  await page.getByLabel("Username").fill(renamed);
  await page.getByRole("button", { name: "Save username" }).click();
  await expect(page.getByRole("banner").getByRole("button", { name: renamed })).toBeVisible();

  await page.getByLabel("Current password").fill("wrong-password");
  await page.getByLabel("New password").fill("another-battery-horse");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your current password isn't right.")).toBeVisible();
  await page.getByLabel("Current password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed.")).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download my list" }).click();
  expect((await download).suggestedFilename()).toBe("anime-list.json");

  await page.getByText("Delete my account").click();
  await page.getByLabel(`Type ${renamed} to confirm`).fill(renamed);
  await page.getByLabel("Your password").fill("another-battery-horse");
  await page.getByRole("button", { name: "Delete account for good" }).click();
  await expect(page).toHaveURL("/");
  await page.goto(`/u/${renamed}`);
  await expect(page.getByText("This page could not be found")).toBeVisible();
});
