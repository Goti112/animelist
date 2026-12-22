const BASE = "http://base.invalid";

/**
 * The page asked for in `?next=`, to open after signing in. Null unless it is one of ours:
 * anyone can write a link with a `next` of their own.
 */
export function nextPath(search: string): string | null {
  const next = new URLSearchParams(search).get("next");
  if (!next?.startsWith("/")) return null;
  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return null;
  }
  const path = url.pathname + url.search;
  // A path starting with two slashes is another site's address.
  if (url.origin !== BASE || path.startsWith("//")) return null;
  return /^\/(sign-in|sign-up|onboarding)\b/.test(path) ? null : path;
}

export const withNext = (href: string, next: string | null) =>
  next ? `${href}?${new URLSearchParams({ next })}` : href;
