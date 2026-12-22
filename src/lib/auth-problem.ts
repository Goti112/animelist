interface AuthError {
  status: number;
  code?: string;
}

const PROBLEMS: Record<string, string> = {
  INVALID_EMAIL: "That email address doesn't look right.",
  // The email is all that can still be wrong after the browser's own checks.
  VALIDATION_ERROR: "That email address doesn't look right.",
  PASSWORD_TOO_SHORT: "That password is too short: use at least 8 characters.",
  PASSWORD_TOO_LONG: "That password is too long: use at most 128 characters.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "There is already an account with that email.",
  UNAUTHORIZED: "Your session has ended. Sign in again.",
};

/** What to tell somebody whose request failed; `error` is null when there was no answer at all. */
export function authProblem(
  error: AuthError | null,
  known: Record<string, string>,
  otherwise: string,
): string {
  if (!error) return "Couldn't reach the server. Check your connection and try again.";
  if (error.status === 429) return "Too many tries. Wait a minute and try again.";
  // The server's own messages are not worded for people.
  return known[error.code ?? ""] ?? PROBLEMS[error.code ?? ""] ?? otherwise;
}

const GOOGLE_PROBLEMS = new Map([
  ["access_denied", "You left Google before finishing."],
  [
    "account_not_linked",
    "There is already an account with that email. Sign in with its password, then connect Google in Settings.",
  ],
  ["email_does_not_match", "That Google account has a different email from this account."],
  [
    "account_already_linked_to_different_user",
    "That Google account already belongs to somebody here.",
  ],
]);

/** What to tell somebody Google sent back with an `error` in the address; null without one. */
export function googleProblem(search: string): string | null {
  const code = new URLSearchParams(search).get("error");
  return code && (GOOGLE_PROBLEMS.get(code) ?? "That didn't work with Google. Please try again.");
}
