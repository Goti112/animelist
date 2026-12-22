"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

const OFFLINE = "Couldn't reach the server. Check your connection and try again.";
const TOO_MANY = "Too many tries. Wait a minute and try again.";

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <h1 className="page-title">{title}</h1>
      {children}
    </main>
  );
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm font-medium text-danger">
      {children}
    </p>
  );
}

export function ForgotPasswordForm() {
  const [state, setState] = useState<"idle" | "pending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email"));
    setState("pending");
    setError(null);
    const result = await authClient.requestPasswordReset({ email }).catch(() => null);
    if (result && !result.error) return setState("sent");
    setError(
      !result
        ? OFFLINE
        : result.error?.status === 429
          ? TOO_MANY
          : "Couldn't send the link. Please try again.",
    );
    setState("idle");
  }

  if (state === "sent") {
    return (
      <Page title="Look at your mail">
        <p role="status">
          If there is an account with that address, the link is on its way. It works for one hour.
        </p>
        <p className="text-sm text-muted">Nothing after a few minutes? Look in the spam folder.</p>
        <button type="button" onClick={() => setState("idle")} className="btn w-fit">
          Use another address
        </button>
      </Page>
    );
  }
  return (
    <Page title="Forgot your password?">
      <p className="text-muted">We&apos;ll send you a link to choose a new one.</p>
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Email
          <input name="email" type="email" required autoComplete="email" className="field font-normal" />
        </label>
        {error && <Problem>{error}</Problem>}
        <button disabled={state === "pending"} className="btn btn-primary">
          Send me a link
        </button>
      </form>
      <Link href="/sign-in" className="text-link w-fit text-sm">
        Back to sign in
      </Link>
    </Page>
  );
}

export function ResetPasswordForm() {
  const [state, setState] = useState<"idle" | "pending" | "done">("idle");
  /** Null until the address has been looked at. */
  const [token, setToken] = useState<string | null>(null);

  // Taken out of the address, and so out of the browser's history.
  useEffect(() => {
    function takeToken() {
      const found = new URLSearchParams(window.location.hash.slice(1)).get("token");
      if (!found) return setToken((token) => token ?? "");
      setToken(found);
      setState("idle");
      // With the state it had, which is how Next knows what page to go back to.
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }
    takeToken();
    window.addEventListener("hashchange", takeToken);
    return () => window.removeEventListener("hashchange", takeToken);
  }, []);
  const [error, setError] = useState<ReactNode>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const newPassword = String(new FormData(e.currentTarget).get("password"));
    setState("pending");
    setError(null);
    const result = await authClient
      .resetPassword({ newPassword, token: token ?? "" }).catch(() => null);
    if (result && !result.error) return setState("done");
    setError(
      !result ? (
        OFFLINE
      ) : result.error?.status === 429 ? (
        TOO_MANY
      ) : result.error?.code === "INVALID_TOKEN" ? (
        <>
          This link no longer works.{" "}
          <Link href="/forgot-password" className="text-link">
            Ask for another
          </Link>
        </>
      ) : (
        (result.error?.message ?? "Couldn't save the password. Please try again.")
      ),
    );
    setState("idle");
  }

  if (state === "done") {
    return (
      <Page title="Password changed">
        <p role="status">For safety, you have been signed out everywhere.</p>
        <Link href="/sign-in" className="btn btn-primary">
          Sign in
        </Link>
      </Page>
    );
  }
  if (token === "") {
    // Such as after a reload, as the token is no longer in the address.
    return (
      <Page title="Choose a new password">
        <p>
          Open the link from your mail again, or{" "}
          <Link href="/forgot-password" className="text-link">
            ask for another
          </Link>
          .
        </p>
      </Page>
    );
  }
  return (
    <Page title="Choose a new password">
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          New password
          <input
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            aria-describedby="password-hint"
            className="field font-normal"
          />
        </label>
        <p id="password-hint" className="-mt-2 text-sm text-muted">
          At least 8 characters.
        </p>
        {error && <Problem>{error}</Problem>}
        <button disabled={state === "pending"} className="btn btn-primary">
          Save password
        </button>
      </form>
    </Page>
  );
}
