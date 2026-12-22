"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { authProblem } from "@/lib/auth-problem";
import { usePending } from "@/components/ui/usePending";
import { useReady } from "@/components/ui/useReady";
import { withNext } from "@/lib/next-path";
import { useGoogle } from "./useGoogle";
import { useNextPath } from "./useNextPath";

const COPY = {
  "sign-in": {
    title: "Sign in",
    submit: "Sign in",
    other: { text: "New here?", href: "/sign-up", label: "Create an account" },
  },
  "sign-up": {
    title: "Create your account",
    submit: "Sign up",
    other: { text: "Already have an account?", href: "/sign-in", label: "Sign in" },
  },
} as const;

export function AuthForm({
  mode,
  google,
  reset = false,
}: {
  mode: keyof typeof COPY;
  google: boolean;
  /** Whether to offer a way back in to those who forgot their password. */
  reset?: boolean;
}) {
  const copy = COPY[mode];
  const isSignUp = mode === "sign-up";
  const next = useNextPath();
  const ready = useReady();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = usePending();
  const toGoogle = useGoogle();
  const problem = error ?? (pending ? null : toGoogle.problem);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const result = await (
      isSignUp
        ? authClient.signUp.email({ email, password, name: email.split("@")[0] })
        : authClient.signIn.email({ email, password })
    ).catch(() => null);
    if (!result || result.error) {
      setError(
        authProblem(
          result?.error ?? null,
          { INVALID_EMAIL_OR_PASSWORD: "Wrong email or password" },
          isSignUp
            ? "Couldn't create the account. Please try again."
            : "Couldn't sign you in. Please try again.",
        ),
      );
      setPending(false);
      return;
    }
    // A full page load: links prefetched while signed out are cached as redirects to sign-in.
    window.location.assign(isSignUp ? withNext("/onboarding", next) : (next ?? "/list"));
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <h1 className="page-title">{copy.title}</h1>
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Email
          <input name="email" type="email" required autoComplete="email" className="field font-normal" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Password
          <input
            name="password"
            type="password"
            required
            minLength={isSignUp ? 8 : undefined}
            autoComplete={isSignUp ? "new-password" : "current-password"}
            aria-describedby={isSignUp ? "password-hint" : undefined}
            className="field font-normal"
          />
        </label>
        {isSignUp && (
          <p id="password-hint" className="-mt-2 text-sm text-muted">
            At least 8 characters.
          </p>
        )}
        {problem && (
          <p role="alert" className="text-sm font-medium text-danger">
            {problem}
          </p>
        )}
        <button disabled={!ready || pending} className="btn btn-primary">
          {copy.submit}
        </button>
      </form>
      {google && (
        <button
          type="button"
          disabled={!ready || toGoogle.leaving}
          onClick={() => {
            setError(null);
            toGoogle.go(() =>
              authClient.signIn.social({
                provider: "google",
                callbackURL: next ?? "/list",
                newUserCallbackURL: withNext("/onboarding", next),
                errorCallbackURL: withNext(`/${mode}`, next),
              }),
            );
          }}
          className="btn"
        >
          Continue with Google
        </button>
      )}
      {reset && (
        <Link href="/forgot-password" className="text-link w-fit text-sm">
          Forgot your password?
        </Link>
      )}
      <p className="text-sm">
        {copy.other.text}{" "}
        <Link href={withNext(copy.other.href, next)} className="text-link font-semibold">
          {copy.other.label}
        </Link>
      </p>
    </main>
  );
}
