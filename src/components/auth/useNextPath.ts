"use client";

import { useSyncExternalStore } from "react";
import { nextPath } from "@/lib/next-path";

const subscribe = () => () => {};

/** Read in the browser, so that the page itself can stay static. */
export const useNextPath = () =>
  useSyncExternalStore(
    subscribe,
    () => nextPath(window.location.search),
    () => null,
  );
