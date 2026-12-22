"use client";

import { createContext, type ReactNode, use, useState, useTransition } from "react";
import {
  type ProfileActionResult,
  saveFavoritesAction,
  setVisibilityAction,
} from "@/app/u/[username]/actions";
import { ErrorToast } from "@/components/list/useSave";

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
        <ErrorToast message="Couldn't save. Reload the page and try again." />
      )}
    </SaveContext>
  );
}

function SaveButton({
  action,
  label,
  className = "",
  children,
}: {
  action: () => Promise<ProfileActionResult>;
  label?: string;
  className?: string;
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
      className={`btn btn-sm ${className}`}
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
  className,
  children,
}: {
  animeIds: number[];
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <SaveButton action={() => saveFavoritesAction(animeIds)} label={label} className={className}>
      {children}
    </SaveButton>
  );
}
