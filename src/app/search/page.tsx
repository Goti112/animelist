import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { GenreLinks } from "@/components/anime/GenreLinks";
import { ShowGrid } from "@/components/anime/ShowGrid";
import { SearchBox } from "@/components/search/SearchBox";
import { Empty } from "@/components/ui/Empty";
import { GridSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { getAniListClient } from "@/server/anilist/client";
import { getGenres } from "@/server/catalog/browse";
import { searchCatalog } from "@/server/catalog/service";

export const metadata: Metadata = { title: "Search anime" };

async function Results({ query }: { query: string }) {
  await connection();
  const results = await searchCatalog(getDb(), getAniListClient(), query);
  if (!results.length) {
    return (
      <Empty title={`No anime found for “${query}”`}>
        <p>Try fewer words, or the title in another language.</p>
      </Empty>
    );
  }
  return <ShowGrid shows={results} />;
}

/** Before searching: other ways to find something. */
async function Explore() {
  await connection();
  const genres = await getGenres(getDb());
  return (
    <section aria-label="Genres" className="flex flex-col gap-4 pt-4">
      <h2 className="section-title">Or browse by genre</h2>
      <GenreLinks names={genres.map((genre) => genre.name)} />
      <p className="text-muted">
        You can also{" "}
        <Link href="/season" className="text-link">
          see what is on this season
        </Link>
        .
      </p>
    </section>
  );
}

async function Search({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  return (
    <>
      {query.length >= 2 ? (
        <Suspense key={query} fallback={<GridSkeleton />}>
          <Results query={query} />
        </Suspense>
      ) : (
        <>
          {query && <p className="text-muted">Type at least 2 letters.</p>}
          <Explore />
        </>
      )}
    </>
  );
}

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <main className="page flex flex-col gap-6">
      <h1 className="page-title">Search anime</h1>
      <SearchBox />
      <Suspense>
        <Search searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
