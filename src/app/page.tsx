import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-24">
      <h1 className="text-4xl font-semibold tracking-tight">{APP_NAME}</h1>
      <p className="text-lg text-zinc-600 dark:text-zinc-400">
        Track what you watch, rate it your way, and move your list over in one click.
      </p>
      <Link
        href="/search"
        className="w-fit rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
      >
        Search anime
      </Link>
    </main>
  );
}
