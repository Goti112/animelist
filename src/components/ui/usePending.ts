import { useEffect, useState } from "react";

/**
 * Whether a form is being sent, for those that end by leaving the page. Going back may bring the
 * page as it was left, still sending: then it starts over.
 */
export function usePending() {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(false);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  return [pending, setPending] as const;
}
