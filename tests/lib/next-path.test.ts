import { describe, expect, it } from "vitest";
import { nextPath, pathOf, withNext } from "@/lib/next-path";

describe("where to go after signing in", () => {
  it.each(["/anime/1", "/list?status=paused", "/u/ana/compare"])("accepts %s", (path) => {
    expect(nextPath(new URLSearchParams({ next: path }).toString())).toBe(path);
  });

  it.each([
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "/\t/evil.test",
    "/.//evil.test",
    "javascript:alert(1)",
    "list",
    "",
    "/sign-in",
    "/onboarding",
  ])("refuses %j", (path) => {
    expect(nextPath(new URLSearchParams({ next: path }).toString())).toBeNull();
  });

  it("survives being carried along", () => {
    expect(nextPath(withNext("/sign-up", "/list?q=a&page=2").split("?")[1])).toBe("/list?q=a&page=2");
    expect(withNext("/sign-up", null)).toBe("/sign-up");
  });
});

it("pathOf writes a page's address back from its parameters", () => {
  expect(pathOf("/list", { status: "paused", q: "a&b", page: undefined, x: ["1", "2"] })).toBe(
    "/list?status=paused&q=a%26b&x=1&x=2",
  );
  expect(pathOf("/list", {})).toBe("/list");
});
