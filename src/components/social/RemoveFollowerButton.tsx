"use client";

import { useState, useTransition } from "react";
import { removeFollowerAction } from "@/app/feed/actions";
import { ErrorToast } from "@/components/list/useSave";

export function RemoveFollowerButton({ username }: { username: string }) {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-label={`Remove ${username} from your followers`}
        onClick={() =>
          startTransition(async () => {
            const result = await removeFollowerAction(username).catch(() => null);
            setFailed(!result?.ok);
          })
        }
        className="btn btn-sm"
      >
        Remove
      </button>
      {failed && <ErrorToast message="Couldn't save. Reload the page and try again." />}
    </>
  );
}
