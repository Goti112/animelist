import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { ShowCard } from "@/components/anime/ShowCard";
import { AddToListButton, OnYourList } from "@/components/list/AddToListButton";
import { Empty } from "@/components/ui/Empty";
import { GridSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { formatLabel } from "@/lib/season";
import { getAniListClient } from "@/server/anilist/client";
import { getUserId } from "@/server/auth/session";
import { searchCatalog } from "@/server/catalog/service";
import { getEntriesFor } from "@/server/list/service";

export const metadata: Metadata = { title: "Search anime" };

function SearchBox({ query = "" }: { query?: string }) {
  return (
    <Form action="/search" className="flex max-w-xl gap-2">
      <input
        type="search"
        name="q"
        defaultValue={query}
        placeholder="Title in English, romaji or Japanese"
        aria-label="Search anime"
        className="field min-w-0 flex-1"
      />
      <button className="btn btn-primary">Search</button>
    </Form>
  );
}

async function Results({ query }: { query: string }) {
  const db = getDb();
  const [results, userId] = await Promise.all([
    searchCatalog(db, getAniListClient(), query),
    getUserId(),
  ]);
  if (!results.length) {
    return (
      <Empty title={`No anime found for “${query}”`}>
        <p>Try fewer words, or the title in another language.</p>
      </Empty>
    );
  }
  const entries = userId ? await getEntriesFor(db, userId, results.map((a) => a.id)) : new Map();

  return (
    <ul className="show-grid">
      {results.map((anime) => (
        <li key={anime.id}>
          <ShowCard show={anime}>
            <span className="text-sm text-muted">
              {[formatLabel(anime.format), anime.seasonYear].filter(Boolean).join(" · ")}
            </span>
            {userId &&
              (entries.has(anime.id) ? <OnYourList /> : <AddToListButton animeId={anime.id} />)}
          </ShowCard>
        </li>
      ))}
    </ul>
  );
}

async function Search({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  return (
    <>
      <SearchBox key={query} query={query} />
      {query.length >= 2 ? (
        <Suspense key={query} fallback={<GridSkeleton />}>
          <Results query={query} />
        </Suspense>
      ) : (
        <p className="text-muted">
          {query ? "Type at least 2 letters." : "Not sure what to look for?"}{" "}
          <Link href="/season" className="text-link">
            See what is on this season
          </Link>
        </p>
      )}
    </>
  );
}

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <main className="page flex flex-col gap-6">
      <h1 className="page-title">Search anime</h1>
      <Suspense fallback={<SearchBox />}>
        <Search searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
