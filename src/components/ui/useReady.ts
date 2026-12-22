import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False until the page's scripts run. A form that needs them keeps its button disabled till then:
 * sent earlier, the browser would load the page again and lose what was typed.
 */
export function useReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
