interface AuthError {
  status: number;
  code?: string;
  message?: string;
}

/** What to tell somebody whose request failed; `error` is null when there was no answer at all. */
export function authProblem(
  error: AuthError | null,
  known: Record<string, string>,
  otherwise: string,
): string {
  if (!error) return "Couldn't reach the server. Check your connection and try again.";
  if (error.status === 429) return "Too many tries. Wait a minute and try again.";
  if (error.code && known[error.code]) return known[error.code];
  // Below 500 it is about what was typed, and Better Auth words it for people.
  return (error.status < 500 && error.message) || otherwise;
}
