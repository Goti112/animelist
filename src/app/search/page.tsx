import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { Cover, displayTitle } from "@/components/anime/Cover";
import { AddToListButton } from "@/components/list/AddToListButton";
import { getDb } from "@/db/client";
import { getAniListClient } from "@/server/anilist/client";
import { getUserId } from "@/server/auth/session";
import { searchCatalog } from "@/server/catalog/service";
import { getEntriesFor } from "@/server/list/service";

function SearchBox({ query = "" }: { query?: string }) {
  return (
    <Form action="/search" className="flex gap-2">
      <input
        type="search"
        name="q"
        defaultValue={query}
        placeholder="Frieren, One Piece…"
        aria-label="Search anime"
        className="flex-1 rounded-md border px-3 py-2"
      />
      <button className="rounded-md bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900">
        Search
      </button>
    </Form>
  );
}

async function Results({ query }: { query: string }) {
  const db = getDb();
  const [results, userId] = await Promise.all([
    searchCatalog(db, getAniListClient(), query),
    getUserId(),
  ]);
  if (!results.length) return <p className="text-zinc-500">No anime found for “{query}”.</p>;
  const entries = userId ? await getEntriesFor(db, userId, results.map((a) => a.id)) : new Map();

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {results.map((anime) => (
        <li key={anime.id} className="flex gap-3">
          <Cover url={anime.coverUrl} width={64} />
          <div className="flex min-w-0 flex-col gap-2">
            <Link href={`/anime/${anime.anilistId}`} className="hover:underline">
              <span className="block truncate font-medium">{displayTitle(anime)}</span>
              <span className="block text-sm text-zinc-500">
                {[anime.format, anime.seasonYear].filter(Boolean).join(" · ")}
              </span>
            </Link>
            {userId &&
              (entries.has(anime.id) ? (
                <span className="text-sm text-zinc-500">On your list</span>
              ) : (
                <AddToListButton animeId={anime.id} />
              ))}
          </div>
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
      <SearchBox query={query} />
      {query.length >= 2 && (
        <Suspense key={query} fallback={<p className="text-zinc-500">Searching…</p>}>
          <Results query={query} />
        </Suspense>
      )}
    </>
  );
}

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-12">
      <h1 className="text-2xl font-semibold">Search anime</h1>
      <Suspense fallback={<SearchBox />}>
        <Search searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
