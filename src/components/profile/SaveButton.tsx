"use client";

import { type ReactNode, useState, useTransition } from "react";
import {
  type ProfileActionResult,
  saveFavoritesAction,
  setVisibilityAction,
} from "@/app/u/[username]/actions";

function SaveButton({
  action,
  label,
  children,
}: {
  action: () => Promise<ProfileActionResult>;
  label?: string;
  children: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const result = await action().catch(() => null);
      setFailed(!result?.ok);
    });

  return (
    <>
      <button
        type="button"
        onClick={save}
        disabled={pending}
        aria-label={label}
        className="rounded border px-2 py-1 text-sm disabled:opacity-50"
      >
        {children}
      </button>
      {failed && (
        <span role="alert" className="text-sm text-red-600">
          Couldn&apos;t save. Reload the page and try again.
        </span>
      )}
    </>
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
