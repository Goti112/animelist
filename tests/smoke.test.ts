import { describe, expect, it } from "vitest";
import { APP_NAME } from "@/lib/config";

describe("config", () => {
  it("exposes the working product name", () => {
    expect(APP_NAME).toBe("Animelist");
  });
});
