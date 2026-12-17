"use client";

import { useActionState } from "react";
import { chooseUsername } from "./actions";

export default function OnboardingPage() {
  const [error, action, pending] = useActionState(chooseUsername, null);
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-6">
      <h1 className="text-2xl font-semibold">Choose your username</h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">It will be your public profile address.</p>
      <form action={action} className="flex flex-col gap-3">
        <input name="username" required placeholder="username" aria-label="Username" className="rounded-md border px-3 py-2" />
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button disabled={pending} className="rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900">
          Continue
        </button>
      </form>
    </main>
  );
}
