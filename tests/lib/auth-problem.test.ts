import { describe, expect, it } from "vitest";
import { authProblem } from "@/lib/auth-problem";

const known = { INVALID_EMAIL_OR_PASSWORD: "Wrong email or password" };
const problem = (error: Parameters<typeof authProblem>[0]) =>
  authProblem(error, known, "Couldn't sign you in. Please try again.");

describe("authProblem", () => {
  it("blames the password only when that is what was wrong", () => {
    expect(problem({ status: 401, code: "INVALID_EMAIL_OR_PASSWORD" })).toBe("Wrong email or password");
    expect(problem({ status: 500 })).toBe("Couldn't sign you in. Please try again.");
  });

  it("tells a lost connection and too many tries apart", () => {
    expect(problem(null)).toMatch(/^Couldn't reach the server/);
    expect(problem({ status: 429 })).toBe("Too many tries. Wait a minute and try again.");
  });

  it("passes on what was wrong with the data, but not the server's own failures", () => {
    expect(problem({ status: 400, message: "Password too long" })).toBe("Password too long");
    expect(problem({ status: 500, message: "relation does not exist" })).not.toMatch(/relation/);
  });
});
