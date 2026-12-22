"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { nextPath, withNext } from "@/lib/next-path";

/** They come back to the page they were pressed on; the home page has nothing to come back to. */
export function SignInLinks() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const isAuthPage = /^\/(sign-in|sign-up|onboarding|forgot-password|reset-password)$/.test(pathname);
  const here = search ? `${pathname}?${search}` : pathname;
  const next = isAuthPage ? nextPath(search) : pathname === "/" ? null : here;
  return (
    <>
      <Link href={withNext("/sign-in", next)} className="tab">
        Sign in
      </Link>
      <Link href={withNext("/sign-up", next)} className="btn btn-primary btn-sm">
        Sign up
      </Link>
    </>
  );
}
