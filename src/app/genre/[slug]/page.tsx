import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { GenreLinks } from "@/components/anime/GenreLinks";
import { ShowGrid } from "@/components/anime/ShowGrid";
import { Pager } from "@/components/ui/Pager";
import { GridSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { getGenres, getGenreShows } from "@/server/catalog/browse";

type Props = PageProps<"/genre/[slug]">;

const listGenres = cache(() => getGenres(getDb()));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const genre = (await listGenres()).find((g) => g.slug === slug);
  return genre ? { title: `${genre.name} anime` } : {};
}

async function GenreShows({ params, searchParams }: Props) {
  await connection();
  const [{ slug }, { page }] = await Promise.all([params, searchParams]);
  const [found, genres] = await Promise.all([
    getGenreShows(getDb(), slug, { page: Number(page ?? 1) }),
    listGenres(),
  ]);
  if (!found) notFound();
  return (
    <>
      <h1 className="page-title">{found.name}</h1>
      <GenreLinks names={genres.map((g) => g.name)} current={found.name} />
      <div>
        <ShowGrid shows={found.shows} />
        <Pager
          page={found.page}
          pageCount={found.pageCount}
          href={(n) => `/genre/${slug}?page=${n}`}
        />
      </div>
    </>
  );
}

export default function GenrePage(props: Props) {
  return (
    <main className="page flex flex-col gap-6">
      <Suspense fallback={<GridSkeleton />}>
        <GenreShows {...props} />
      </Suspense>
    </main>
  );
}
