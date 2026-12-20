"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorToast } from "@/components/list/useSave";
import { authClient } from "@/lib/auth-client";

/** Reads the session in the browser so the layout around it can stay static. */
export function AccountLinks() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState(false);

  if (isPending) return null;
  if (!session) {
    return (
      <Link href="/sign-in" className="ml-auto">
        Sign in
      </Link>
    );
  }

  async function signOut() {
    setSigningOut(true);
    setError(false);
    const { error } = await authClient
      .signOut()
      .catch((cause: unknown) => ({ error: cause }));
    setSigningOut(false);
    if (error) {
      setError(true);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <>
      {error && (
        <ErrorToast message="Couldn't sign out. Check your connection and try again." />
      )}
      <button
        type="button"
        onClick={signOut}
        disabled={signingOut}
        className="ml-auto text-zinc-600 hover:text-zinc-900 disabled:opacity-60 dark:text-zinc-400 dark:hover:text-zinc-100"
      >
        Sign out
      </button>
    </>
  );
}
