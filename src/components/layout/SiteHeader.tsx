import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db/client";
import { APP_NAME } from "@/lib/config";
import { getUserId } from "@/server/auth/session";
import { getProfileByUserId } from "@/server/profiles/service";
import { AccountMenu } from "./AccountMenu";
import { BottomTabs, NavLinks } from "./NavLinks";

/** Read on the server, apart, so that the rest of the page need not wait for it. */
async function Account() {
  const userId = await getUserId();
  if (!userId) {
    return (
      <>
        <Link href="/sign-in" className="tab">
          Sign in
        </Link>
        <Link href="/sign-up" className="btn btn-primary btn-sm">
          Sign up
        </Link>
      </>
    );
  }
  const profile = await getProfileByUserId(getDb(), userId);
  return <AccountMenu username={profile?.username ?? null} />;
}

export function SiteHeader() {
  return (
    <>
      <header className="border-b bg-surface">
        <div className="mx-auto flex w-full max-w-[68rem] items-center gap-3 px-4 py-2.5 sm:px-6">
          <Link href="/" className="text-xl font-extrabold tracking-tight [font-stretch:78%]">
            {APP_NAME}
          </Link>
          <nav aria-label="Main" className="ml-3 hidden gap-1 sm:flex">
            <Suspense>
              <NavLinks />
            </Suspense>
          </nav>
          <Form action="/search" role="search" className="ml-auto hidden w-52 lg:block">
            <input
              type="search"
              name="q"
              placeholder="Find an anime"
              aria-label="Find an anime"
              className="field field-sm w-full bg-paper"
            />
          </Form>
          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <Suspense fallback={<div className="h-8 w-28" />}>
              <Account />
            </Suspense>
          </div>
        </div>
      </header>
      <Suspense>
        <BottomTabs />
      </Suspense>
    </>
  );
}
