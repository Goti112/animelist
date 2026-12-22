"use client";

import { createContext, type ReactNode, use, useState, useTransition } from "react";
import {
  type ProfileActionResult,
  saveFavoritesAction,
  setVisibilityAction,
} from "@/app/u/[username]/actions";

type Save = (action: () => Promise<ProfileActionResult>) => void;

const SaveContext = createContext<{ pending: boolean; save: Save } | null>(null);

/**
 * Lets the buttons inside save one change at a time. Each favourites button carries the whole
 * new list, so using a second one before the page refreshes would undo the first.
 */
export function SaveProvider({ children }: { children: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const save: Save = (action) =>
    startTransition(async () => {
      const result = await action().catch(() => null);
      setFailed(!result?.ok);
    });

  return (
    <SaveContext value={{ pending, save }}>
      {children}
      {failed && (
        <p role="alert" className="text-sm text-red-600">
          Couldn&apos;t save. Reload the page and try again.
        </p>
      )}
    </SaveContext>
  );
}

function SaveButton({
  action,
  label,
  children,
}: {
  action: () => Promise<ProfileActionResult>;
  label?: string;
  children: ReactNode;
}) {
  const context = use(SaveContext);
  if (!context) throw new Error("SaveButton needs a SaveProvider");
  return (
    <button
      type="button"
      onClick={() => context.save(action)}
      disabled={context.pending}
      aria-label={label}
      className="rounded border px-2 py-1 text-sm disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export function VisibilityToggle({ isPublic }: { isPublic: boolean }) {
  return (
    <SaveButton action={() => setVisibilityAction(!isPublic)}>
      {isPublic ? "Make private" : "Make public"}
    </SaveButton>
  );
}

/** Saves `animeIds` as the whole list of favourites. */
export function FavoritesButton({
  animeIds,
  label,
  children,
}: {
  animeIds: number[];
  label: string;
  children: ReactNode;
}) {
  return (
    <SaveButton action={() => saveFavoritesAction(animeIds)} label={label}>
      {children}
    </SaveButton>
  );
}
