"use client";

import { useGoogle } from "@/components/auth/useGoogle";
import { useReady } from "@/components/ui/useReady";
import { authClient } from "@/lib/auth-client";

/** For accounts made with a password: Google only gets into them once connected from inside. */
export function ConnectGoogle({ connected }: { connected: boolean }) {
  const ready = useReady();
  const { go, leaving, problem } = useGoogle();
  if (connected) return <p>Connected: you can sign in with it.</p>;
  return (
    <>
      <p className="max-w-prose">
        Connect the Google account with the same email to sign in without your password.
      </p>
      <button
        type="button"
        disabled={!ready || leaving}
        onClick={() =>
          go(() =>
            authClient.linkSocial({
              provider: "google",
              callbackURL: "/settings",
              errorCallbackURL: "/settings",
            }),
          )
        }
        className="btn"
      >
        Connect Google
      </button>
      {problem && (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      )}
    </>
  );
}
