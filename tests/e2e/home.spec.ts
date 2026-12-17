import { expect, test } from "@playwright/test";

test("home shows the app name and a link to search", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Animelist");
  await expect(page.getByRole("link", { name: "Search anime" })).toHaveAttribute("href", "/search");
});
