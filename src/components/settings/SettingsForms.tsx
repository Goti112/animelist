"use client";

import { type FormEvent, useActionState, useState } from "react";
import { renameAction } from "@/app/settings/actions";
import { authClient } from "@/lib/auth-client";
import { authProblem } from "@/lib/auth-problem";
import { usePending } from "@/components/ui/usePending";
import { useReady } from "@/components/ui/useReady";

type Message = { ok: boolean; message: string } | null;

function Result({ state }: { state: Message }) {
  if (!state) return null;
  return (
    <p role={state.ok ? "status" : "alert"} className={`text-sm font-medium ${state.ok ? "" : "text-danger"}`}>
      {state.message}
    </p>
  );
}

const LABEL = "flex max-w-sm flex-col gap-1.5 text-sm font-medium";

export function UsernameForm({ username }: { username: string }) {
  const [state, action, pending] = useActionState(renameAction, null);
  return (
    <form action={action} className="flex w-full flex-col items-start gap-3">
      <label className={`${LABEL} w-full`}>
        Username
        <input
          key={username}
          name="username"
          // A form goes back to its default after every try.
          defaultValue={state && !state.ok ? state.typed : username}
          required
          minLength={3}
          maxLength={20}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="field font-normal"
        />
      </label>
      <p className="text-sm text-muted">Links to your old address will stop working.</p>
      <button disabled={pending} className="btn">
        Save username
      </button>
      <Result state={state} />
    </form>
  );
}

export function PasswordForm() {
  const ready = useReady();
  const [state, setState] = useState<Message>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const element = e.currentTarget;
    const form = new FormData(element);
    setPending(true);
    const result = await authClient
      .changePassword({
        currentPassword: String(form.get("current")),
        newPassword: String(form.get("new")),
        revokeOtherSessions: true,
      })
      .catch(() => null);
    setPending(false);
    if (result && !result.error) {
      element.reset();
      setState({ ok: true, message: "Password changed. Other devices have been signed out." });
    } else {
      setState({
        ok: false,
        message: authProblem(
          result?.error ?? null,
          { INVALID_PASSWORD: "Your current password isn't right." },
          "Couldn't change it. Please try again.",
        ),
      });
    }
  }

  return (
    <form method="post" onSubmit={onSubmit} className="flex w-full flex-col items-start gap-3">
      <label className={`${LABEL} w-full`}>
        Current password
        <input name="current" type="password" required autoComplete="current-password" className="field font-normal" />
      </label>
      <label className={`${LABEL} w-full`}>
        New password
        <input name="new" type="password" required minLength={8} autoComplete="new-password" className="field font-normal" />
      </label>
      <button disabled={!ready || pending} className="btn">
        Change password
      </button>
      <Result state={state} />
    </form>
  );
}

/** `hasPassword` is false for accounts that only use Google. */
export function DeleteAccount({ username, hasPassword }: { username: string; hasPassword: boolean }) {
  const ready = useReady();
  const [state, setState] = useState<Message>(null);
  const [pending, setPending] = usePending();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (String(form.get("confirm")).trim().toLowerCase() !== username) {
      setState({ ok: false, message: `Type ${username} to confirm.` });
      return;
    }
    setPending(true);
    const result = await authClient
      .deleteUser(hasPassword ? { password: String(form.get("password")) } : {})
      .catch(() => null);
    if (result && !result.error) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
      return;
    }
    setPending(false);
    setState({
      ok: false,
      message: authProblem(
        result?.error ?? null,
        {
          INVALID_PASSWORD: "That password isn't right.",
          SESSION_EXPIRED: "Sign out, sign in again and retry: deleting needs a recent sign-in.",
        },
        "Couldn't delete the account. Please try again.",
      ),
    });
  }

  return (
    <details className="w-full">
      <summary className="btn w-fit list-none text-danger">Delete my account</summary>
      <form method="post" onSubmit={onSubmit} className="mt-4 flex flex-col items-start gap-3">
        <p className="max-w-prose">
          Your list, scores, favourites and followers go for good. There is no way back.
        </p>
        <label className={`${LABEL} w-full`}>
          Type {username} to confirm
          <input name="confirm" required autoComplete="off" autoCapitalize="none" className="field font-normal" />
        </label>
        {hasPassword && (
          <label className={`${LABEL} w-full`}>
            Your password
            <input name="password" type="password" required autoComplete="current-password" className="field font-normal" />
          </label>
        )}
        <button disabled={!ready || pending} className="btn border-danger text-danger">
          Delete account for good
        </button>
        <Result state={state} />
      </form>
    </details>
  );
}
