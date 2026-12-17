import { describe, expect, it } from "vitest";
import { validateUsername } from "@/server/profiles/username";

describe("validateUsername", () => {
  it("trims and lowercases", () => {
    expect(validateUsername("  Miquel_99 ")).toEqual({ ok: true, username: "miquel_99" });
  });
  it("rejects names that are too short or too long", () => {
    expect(validateUsername("ab")).toEqual({ ok: false, reason: "length" });
    expect(validateUsername("a".repeat(21))).toEqual({ ok: false, reason: "length" });
  });
  it("rejects characters outside a-z, 0-9 and _", () => {
    expect(validateUsername("a-b-c")).toEqual({ ok: false, reason: "chars" });
  });
  it("rejects reserved names", () => {
    expect(validateUsername("Admin")).toEqual({ ok: false, reason: "reserved" });
  });
});
