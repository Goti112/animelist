"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

export default function SignUpPage() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const { error } = await authClient.signUp.email({
      email,
      password: String(form.get("password")),
      name: email.split("@")[0],
    });
    if (error) {
      setError(error.message ?? "Could not create the account");
      setPending(false);
      return;
    }
    // A full page load: links prefetched while signed out are cached as redirects to sign-in.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/onboarding");
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">Create your account</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <input name="email" type="email" required placeholder="Email" aria-label="Email" className="rounded-md border px-3 py-2" />
        <input name="password" type="password" required minLength={8} placeholder="Password (8+ characters)" aria-label="Password" className="rounded-md border px-3 py-2" />
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button disabled={pending} className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900">
          Sign up
        </button>
      </form>
      <button onClick={() => authClient.signIn.social({ provider: "google", callbackURL: "/list" })} className="rounded-md border px-4 py-2">
        Continue with Google
      </button>
      <p className="text-sm">Already have an account? <Link href="/sign-in" className="underline">Sign in</Link></p>
    </main>
  );
}
