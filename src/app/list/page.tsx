import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EntryRow } from "@/components/list/EntryRow";
import { ListFilters } from "@/components/list/ListFilters";
import { PickButton } from "@/components/list/PickButton";
import { StatusTabs } from "@/components/list/StatusTabs";
import { Empty } from "@/components/ui/Empty";
import { Pager } from "@/components/ui/Pager";
import { RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import type { ListStatus } from "@/db/schema";
import { isListStatus, STATUS_LABELS } from "@/lib/list-status";
import { pathOf, withNext } from "@/lib/next-path";
import { pickPlannedAction } from "./actions";
import { getUserId } from "@/server/auth/session";
import { getListPage, LIST_SORTS, type ListSort } from "@/server/list/service";
import { getProfileByUserId } from "@/server/profiles/service";

export const metadata: Metadata = { title: "My list" };

type SearchParams = PageProps<"/list">["searchParams"];

const isSort = (value: unknown): value is ListSort => LIST_SORTS.includes(value as ListSort);

async function ListContent({ searchParams }: { searchParams: SearchParams }) {
  const userId = await getUserId();
  const params = await searchParams;
  const here = pathOf("/list", params);
  if (!userId) redirect(withNext("/sign-in", here));
  const db = getDb();
  const profile = await getProfileByUserId(db, userId);
  if (!profile) redirect(withNext("/onboarding", here));

  const status = isListStatus(params.status) ? params.status : "watching";
  const sort = isSort(params.sort) ? params.sort : "updated";
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const list = await getListPage(db, userId, {
    status,
    sort,
    query,
    page: Number(params.page ?? 1),
  });
  const href = (next: ListStatus | null, page = 1) => {
    const search = new URLSearchParams({ status: next ?? status });
    if (sort !== "updated") search.set("sort", sort);
    if (query && next === status) search.set("q", query);
    if (page > 1) search.set("page", String(page));
    return `/list?${search}`;
  };

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="page-title">My list</h1>
        <Link href={`/u/${profile.username}`} className="text-link">
          @{profile.username}
        </Link>
      </div>
      {Object.values(list.counts).every((n) => n === 0) ? (
        <div className="mt-8">
          <Empty title="Your list is empty">
            <p>Bring the one you already have, or start with something you are watching now.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/import" className="btn btn-primary">
                Import your list from MyAnimeList or AniList
              </Link>
              <Link href="/season" className="btn">
                See this season
              </Link>
            </div>
          </Empty>
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-4">
          <StatusTabs current={status} counts={list.counts} href={href} />
          <ListFilters key={`${status} ${query}`} status={status} sort={sort} query={query} />
          {status === "planning" && !query && list.entries.length > 1 && (
            <form action={pickPlannedAction}>
              <PickButton />
            </form>
          )}
          {list.entries.length ? (
            <ul className="divide-y border-t">
              {list.entries.map((entry) => (
                <EntryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          ) : query ? (
            <Empty title={`Nothing matches “${query}”`}>
              <p>
                It may be in another section.{" "}
                <Link href={`/search?q=${encodeURIComponent(query)}`} className="text-link">
                  Search the whole catalog
                </Link>
              </p>
            </Empty>
          ) : (
            <Empty title={`Nothing under ${STATUS_LABELS[status].toLowerCase()} yet`} />
          )}
          <Pager page={list.page} pageCount={list.pageCount} href={(page) => href(status, page)} />
        </div>
      )}
    </>
  );
}

export default function ListPage({ searchParams }: PageProps<"/list">) {
  return (
    <main className="page">
      <Suspense fallback={<RowsSkeleton />}>
        <ListContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
