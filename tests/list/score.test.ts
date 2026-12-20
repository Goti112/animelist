import { describe, expect, it } from "vitest";
import { formatScore, InvalidScoreError, parseScore } from "@/server/list/score";

describe("parseScore", () => {
  it.each([
    [8.5, 85],
    ["10", 100],
    ["7.5", 75],
    [1, 10],
    [null, null],
    ["", null],
  ])("parses %j as %j", (input, expected) => {
    expect(parseScore(input)).toBe(expected);
  });

  it.each([7.3, 0, 0.5, 10.5, 11, -5, NaN, Infinity, "abc", "7.3", "0x5", undefined, true, [8], {}])(
    "rejects %j",
    (input) => {
      expect(() => parseScore(input)).toThrow(InvalidScoreError);
    },
  );
});

describe("formatScore", () => {
  it.each([
    [85, "8.5"],
    [100, "10"],
    [null, "–"],
  ])("formats %j as %s", (x10, expected) => {
    expect(formatScore(x10)).toBe(expected);
  });
});
