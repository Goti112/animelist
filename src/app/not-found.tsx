import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <main className="page flex flex-col items-start justify-center gap-5">
      <h1 className="page-title">This page could not be found</h1>
      <p className="max-w-prose text-muted">
        The address may be wrong. If it was a profile, the person may have changed their username.
      </p>
      <div className="flex flex-wrap gap-2">
        <Link href="/search" className="btn btn-primary">
          Search anime
        </Link>
        <Link href="/" className="btn">
          Go home
        </Link>
      </div>
    </main>
  );
}
