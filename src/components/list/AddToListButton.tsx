"use client";

import { useState } from "react";
import { addToListAction } from "@/app/list/actions";
import { ErrorToast, useSave } from "./useSave";

export function AddToListButton({ animeId }: { animeId: number }) {
  const [added, setAdded] = useState(false);
  const { save, pending, error } = useSave();

  if (added) return <span className="text-sm text-zinc-500">On your list</span>;
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          save(async () => {
            const result = await addToListAction(animeId);
            if (result.ok) setAdded(true);
            return result;
          })
        }
        className="w-fit rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Adding…" : "Add to list"}
      </button>
      <ErrorToast message={error} />
    </>
  );
}
