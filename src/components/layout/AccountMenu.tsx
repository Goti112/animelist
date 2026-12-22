"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ErrorToast } from "@/components/list/useSave";
import { Icon } from "@/components/ui/Icon";
import { authClient } from "@/lib/auth-client";

const ITEM = "block w-full rounded px-3 py-2 text-left hover:bg-paper";

/** `username` is null until the person has chosen one. */
export function AccountMenu({ username }: { username: string | null }) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function signOut() {
    setSigningOut(true);
    setError(false);
    const { error } = await authClient.signOut().catch((cause: unknown) => ({ error: cause }));
    if (error) {
      setSigningOut(false);
      setError(true);
      return;
    }
    // A full page load: every page seen so far was rendered for this person.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  }

  return (
    <div
      ref={root}
      className="relative"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={() => setOpen(!open)}
        className="btn btn-sm max-w-[min(11rem,100vw-2rem)]"
      >
        <Icon name="user" size={16} />
        <span className="truncate">{username ?? "Account"}</span>
      </button>
      {open && (
        <div
          id="account-menu"
          className="absolute right-0 z-40 mt-2 w-48 rounded-lg border bg-surface p-1 text-[0.9375rem] shadow-lg"
        >
          {!username && (
            <Link href="/onboarding" onClick={() => setOpen(false)} className={ITEM}>
              Choose a username
            </Link>
          )}
          {username && (
            <>
              <Link href={`/u/${username}`} onClick={() => setOpen(false)} className={ITEM}>
                Your profile
              </Link>
              <Link href="/import" onClick={() => setOpen(false)} className={ITEM}>
                Import
              </Link>
              <Link href="/settings" onClick={() => setOpen(false)} className={ITEM}>
                Settings
              </Link>
            </>
          )}
          <button type="button" onClick={signOut} disabled={signingOut} className={ITEM}>
            Sign out
          </button>
        </div>
      )}
      {error && <ErrorToast message="Couldn't sign out. Check your connection and try again." />}
    </div>
  );
}
