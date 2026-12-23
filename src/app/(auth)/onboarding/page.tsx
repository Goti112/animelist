"use client";

import { useActionState } from "react";
import { useNextPath } from "@/components/auth/useNextPath";
import { useReady } from "@/components/ui/useReady";
import { withNext } from "@/lib/next-path";
import { chooseUsername } from "./actions";

export default function OnboardingPage() {
  const [problem, action, pending] = useActionState(chooseUsername, null);
  const next = useNextPath();
  // Sent before the scripts run, the form would not say which page to go back to.
  const ready = useReady();
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="page-title">Choose your username</h1>
        <p className="text-muted">It will be the address of your profile.</p>
      </div>
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="search" value={withNext("", next)} />
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Username
          <input
            name="username"
            // A form goes back to its default after every try.
            defaultValue={problem?.typed}
            required
            minLength={3}
            maxLength={20}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="field font-normal"
          />
        </label>
        <p className="-mt-2 text-sm text-muted">3 to 20 letters, numbers or underscores.</p>
        {problem && (
          <p role="alert" className="text-sm font-medium text-danger">
            {problem.message}
          </p>
        )}
        <button disabled={!ready || pending} className="btn btn-primary">
          Continue
        </button>
      </form>
    </main>
  );
}
