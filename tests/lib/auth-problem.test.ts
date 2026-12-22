import { describe, expect, it } from "vitest";
import { authProblem, googleProblem } from "@/lib/auth-problem";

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

  it("says what was wrong with the data in words for people", () => {
    expect(problem({ status: 400, code: "PASSWORD_TOO_LONG" })).toMatch(/too long/);
    expect(problem({ status: 400, code: "VALIDATION_ERROR" })).toMatch(/email address/);
    expect(problem({ status: 401, code: "UNAUTHORIZED" })).toMatch(/session has ended/);
  });

  it("keeps any other message of the server to itself", () => {
    expect(problem({ status: 422, code: "FAILED_TO_CREATE_USER" })).toBe(
      "Couldn't sign you in. Please try again.",
    );
  });
});

describe("googleProblem", () => {
  it("explains what to do, never with the code from the address", () => {
    expect(googleProblem("?next=%2Ffeed")).toBeNull();
    expect(googleProblem("?next=%2Ffeed&error=account_not_linked")).toMatch(/connect Google in Settings/);
    expect(googleProblem("?error=<b>odd</b>")).toBe("That didn't work with Google. Please try again.");
    expect(googleProblem("?error=constructor")).toBe("That didn't work with Google. Please try again.");
  });
});
