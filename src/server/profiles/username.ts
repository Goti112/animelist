const RESERVED = new Set([
  "admin", "api", "list", "search", "anime", "settings", "sign-in", "sign-up", "u",
]);

export type UsernameResult =
  | { ok: true; username: string }
  | { ok: false; reason: "length" | "chars" | "reserved" };

export function validateUsername(raw: string): UsernameResult {
  const username = raw.trim().toLowerCase();
  if (username.length < 3 || username.length > 20) return { ok: false, reason: "length" };
  if (!/^[a-z0-9_]+$/.test(username)) return { ok: false, reason: "chars" };
  if (RESERVED.has(username)) return { ok: false, reason: "reserved" };
  return { ok: true, username };
}
