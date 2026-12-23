import { readFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { OUTBOX } from "../../playwright.config";
import { asOwnVisitor, openAccountMenu, signUp, test, usernameOf } from "./sign-up";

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

test("signing up from a show comes back to it", async ({ page }) => {
  await asOwnVisitor(page);
  await page.goto("/search?q=frieren");
  await page.getByRole("link", { name: /Frieren/ }).first().click();
  await page.getByRole("main").getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL(/\/sign-up\?next=/);
  // The page before stays in the document, hidden.
  const form = page.locator("main:visible");
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  await form.getByLabel("Email").fill(`back${id}@test.dev`);
  await form.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByLabel("Username").fill(`back${id}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/anime\/\d+$/);
  await expect(page.getByRole("button", { name: "Add to list", exact: true })).toBeVisible();

  // Closing the tab while a change is on its way asks first.
  await page.getByRole("region", { name: "Your list" }).getByRole("button").click();
  await expect(page.getByRole("button", { name: "+1" })).toBeVisible();
  await page.route("**/anime/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await route.continue().catch(() => {});
  });
  await page.getByRole("button", { name: "+1" }).click();
  const dialog = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  expect((await dialog).type()).toBe("beforeunload");
  await (await dialog).accept();
});

test("signing in from the header, or with an ended session, comes back", async ({ page, context }) => {
  await signUp(page);
  await page.goto("/genre/fantasy");
  // The cookie stays; the server no longer knows it.
  const cookies = await context.cookies();
  await context.clearCookies();
  await page.reload();
  const banner = page.getByRole("banner");
  await expect(banner.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/sign-in?next=%2Fgenre%2Ffantasy",
  );
  await context.addCookies(cookies.map((cookie) => ({ ...cookie, value: "gone" })));
  await page.goto("/list?status=paused");
  await expect(page).toHaveURL("/sign-in?next=%2Flist%3Fstatus%3Dpaused");
});

test("a forgotten password can be replaced from a mail, once", async ({ page, newVisitor }) => {
  await asOwnVisitor(page);
  const elsewhere = await newVisitor();
  const email = await signUp(elsewhere);
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  const form = page.locator("main:visible");
  await expect(page).toHaveURL("/forgot-password");
  await form.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page.getByText("the link is on its way")).toBeVisible();

  let link = "";
  await expect(async () => {
    const mails = (await readFile(OUTBOX, "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    link = /http\S+/.exec(mails.find((mail) => mail.to === email).text)![0];
  }).toPass({ timeout: 10_000 });

  await page.goto(link);
  await page.getByLabel("New password").fill("a-brand-new-battery");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText("Password changed")).toBeVisible();
  expect(page.url()).not.toContain("token");
  // Whoever was in with the old one is out.
  await elsewhere.goto("/list");
  await expect(elsewhere).toHaveURL(/\/sign-in/);

  await page.getByRole("main").getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/sign-in");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible();
  await page.goForward();
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill("a-brand-new-battery");
  await form.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/list/);

  await page.goto("/reset-password");
  await expect(page.getByText("Open the link from your mail again")).toBeVisible();
  await page.goto(link);
  await page.getByLabel("New password").fill("one-more-battery");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText("no longer works")).toBeVisible();
});

test("the form can be used again when the browser brings it back", async ({ page }) => {
  const email = await signUp(page);
  await page.context().clearCookies();
  await page.goto("/sign-in");
  const form = page.locator("main form");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill("correct-horse-battery");
  // Answered with nothing, the browser stays on the page, as it was when leaving it.
  await page.route("**/list", (route) => route.fulfill({ status: 204 }));
  const left = page.waitForResponse("**/list");
  await form.getByRole("button").click();
  await left;
  await expect(form.getByRole("button")).toBeDisabled();
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
  );
  await expect(form.getByRole("button")).toBeEnabled();
});

test("someone Google sends back is told what to do, until they try again", async ({ page }) => {
  await asOwnVisitor(page);
  await page.goto("/sign-in?next=%2Ffeed&error=account_not_linked");
  const alert = page.locator("main").getByRole("alert");
  await expect(alert).toContainText("connect Google in Settings");
  await page.getByLabel("Email").fill("nobody@test.dev");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(alert).toHaveText("Wrong email or password");
});

test("someone new who opens a show can sign up and come back to it", async ({ page }) => {
  await asOwnVisitor(page);
  await page.goto("/search?q=frieren");
  await page.getByRole("link", { name: /Frieren/ }).first().click();
  await expect(page).toHaveURL(/\/anime\/\d+$/);
  const show = page.url();
  await page.locator("main:visible").getByRole("link", { name: "Sign up" }).click();
  await page.getByLabel("Email").fill(`show${Date.now()}@test.dev`);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByLabel("Username").fill(`s${Date.now()}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(show);
  await expect(page.getByRole("button", { name: "Add to list", exact: true })).toBeVisible();
});

test("a username that is taken can be corrected, and an ended session leads to signing in", async ({
  page,
  newVisitor,
}) => {
  const taken = usernameOf(await signUp(await newVisitor()));
  await asOwnVisitor(page);
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(`second${taken}@test.dev`);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  const username = page.getByLabel("Username");
  await username.fill(taken);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await expect(username).toHaveValue(taken);

  await page.context().clearCookies();
  await username.fill("anything_else");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL("/sign-in");
});

test.describe("before the scripts load", () => {
  for (const path of ["/sign-in", "/sign-up", "/reset-password#token=x"]) {
    test(`${path} waits, keeping what was typed out of the address`, async ({ page }) => {
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route("**/*.js*", async (route) => {
        await held;
        await route.continue().catch(() => {});
      });
      await page.goto(path, { waitUntil: "commit" });
      const form = page.locator("main form");
      const password = form.locator("input[type=password]");
      if (!path.includes("reset")) await form.getByLabel("Email").fill("early@test.dev");
      await password.fill("correct-horse-battery");
      await password.press("Enter");
      await expect(form.getByRole("button")).toBeDisabled();
      release();
      await expect(form.getByRole("button")).toBeEnabled();
      await expect(password).toHaveValue("correct-horse-battery");
      expect(page.url()).not.toContain("correct-horse");
    });
  }
});

test("choosing a username before the page's scripts load still leads back to the show", async ({
  page,
}) => {
  await asOwnVisitor(page);
  await page.goto("/sign-up?next=%2Fanime%2F154587");
  await page.getByLabel("Email").fill(`quick${Date.now()}@test.dev`);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.route("**/*.js*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByLabel("Username").fill(`q${Date.now()}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL("/anime/154587");
});
