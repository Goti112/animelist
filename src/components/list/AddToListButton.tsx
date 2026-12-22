"use client";

import { useState } from "react";
import { addToListAction } from "@/app/list/actions";
import { ErrorToast, useSave } from "./useSave";

export function AddToListButton({ animeId }: { animeId: number }) {
  const [added, setAdded] = useState(false);
  const { save, pending, error } = useSave();

  if (added) return <OnYourList />;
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
        className="btn btn-sm w-fit"
      >
        {pending ? "Adding…" : "Add to list"}
      </button>
      <ErrorToast message={error} />
    </>
  );
}

export function OnYourList() {
  return (
    <span className="w-fit rounded-sm bg-mark px-1.5 py-0.5 text-sm font-medium text-on-mark">
      On your list
    </span>
  );
}
