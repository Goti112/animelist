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
