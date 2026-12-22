"use client";

import { useOptimistic, useState, useTransition } from "react";
import { followAction, unfollowAction } from "@/app/feed/actions";
import { ErrorToast } from "@/components/list/useSave";

export function FollowButton({ username, isFollowed }: { username: string; isFollowed: boolean }) {
  const [shown, setShown] = useOptimistic(isFollowed);
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  const toggle = () =>
    startTransition(async () => {
      setShown(!shown);
      const action = shown ? unfollowAction : followAction;
      const result = await action(username).catch(() => null);
      setFailed(!result?.ok);
    });

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-pressed={shown}
        aria-label={shown ? `Following ${username}` : `Follow ${username}`}
        className={`btn btn-sm ${shown ? "" : "btn-primary"}`}
      >
        {shown ? "Following" : "Follow"}
      </button>
      {failed && <ErrorToast message="Couldn't save. Reload the page and try again." />}
    </>
  );
}
