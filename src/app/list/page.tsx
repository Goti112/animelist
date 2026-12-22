import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db/client";
import type { ListStatus } from "@/db/schema";
import { EntryRow } from "@/components/list/EntryRow";
import { StatusTabs } from "@/components/list/StatusTabs";
import { isListStatus, LIST_STATUSES } from "@/lib/list-status";
import { getUserId } from "@/server/auth/session";
import { getUserList } from "@/server/list/service";
import { getProfileByUserId } from "@/server/profiles/service";

type SearchParams = PageProps<"/list">["searchParams"];

async function ListContent({ searchParams }: { searchParams: SearchParams }) {
  const userId = await getUserId();
  if (!userId) redirect("/sign-in");
  const db = getDb();
  const profile = await getProfileByUserId(db, userId);
  if (!profile) redirect("/onboarding");

  const { status: requested } = await searchParams;
  const current: ListStatus = isListStatus(requested) ? requested : "watching";
  const entries = await getUserList(db, userId);
  const counts = Object.fromEntries(LIST_STATUSES.map((s) => [s, 0])) as Record<ListStatus, number>;
  for (const entry of entries) counts[entry.status]++;
  const shown = entries.filter((entry) => entry.status === current);

  return (
    <>
      <h1 className="text-2xl font-semibold">
        <Link href={`/u/${profile.username}`} className="hover:underline">
          @{profile.username}
        </Link>
      </h1>
      {entries.length === 0 ? (
        <p className="mt-4 text-zinc-600 dark:text-zinc-400">
          Your list is empty.{" "}
          <Link href="/search" className="underline">
            Find something to watch
          </Link>{" "}
          or{" "}
          <Link href="/import" className="underline">
            Import your list from MyAnimeList or AniList
          </Link>
        </p>
      ) : (
        <div className="mt-6">
          <StatusTabs current={current} counts={counts} />
          {shown.length ? (
            <ul className="divide-y">
              {shown.map((entry) => (
                <EntryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          ) : (
            <p className="py-6 text-zinc-500">Nothing here yet.</p>
          )}
        </div>
      )}
    </>
  );
}

export default function ListPage({ searchParams }: PageProps<"/list">) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <ListContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
