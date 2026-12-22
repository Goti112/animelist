"use client";

import { useEffect, useRef, useState } from "react";
import { addToListAction } from "@/app/list/actions";
import { ErrorToast, useSave } from "./useSave";

/** `title` tells one button from the next when there are several on the page. */
export function AddToListButton({ animeId, title }: { animeId: number; title?: string }) {
  const [added, setAdded] = useState(false);
  const { save, pending, error } = useSave();
  // Next keeps pages one has left. On coming back, the page itself knows what is on the list.
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      setAdded(false);
    };
  }, []);

  if (added) return <OnYourList />;
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          save(async () => {
            const result = await addToListAction(animeId);
            if (result.ok && shown.current) setAdded(true);
            return result;
          })
        }
        className="btn btn-sm w-fit"
      >
        {pending ? "Adding…" : "Add to list"}
        {title && <span className="sr-only">: {title}</span>}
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
