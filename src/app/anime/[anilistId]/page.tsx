import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Cover, displayTitle } from "@/components/anime/Cover";
import { AddToListButton } from "@/components/list/AddToListButton";
import { EntryControls } from "@/components/list/EntryControls";
import { getDb } from "@/db/client";
import { getAniListClient } from "@/server/anilist/client";
import { getUserId } from "@/server/auth/session";
import { getAnime, getAnimeWithGenresStudios } from "@/server/catalog/service";
import { formatScore } from "@/server/list/score";
import { getAnimeUserStats, getEntriesFor } from "@/server/list/service";

async function AnimeDetails({ params }: { params: PageProps<"/anime/[anilistId]">["params"] }) {
  const { anilistId } = await params;
  if (!/^\d{1,9}$/.test(anilistId)) notFound();
  const db = getDb();
  const found = await getAnime(db, getAniListClient(), Number(anilistId));
  if (!found) notFound();

  const [anime, stats, userId] = await Promise.all([
    getAnimeWithGenresStudios(db, found.id),
    getAnimeUserStats(db, found.id),
    getUserId(),
  ]);
  if (!anime) notFound();
  const entry = userId ? (await getEntriesFor(db, userId, [anime.id])).get(anime.id) : undefined;
  const title = displayTitle(anime);
  const otherTitles = [anime.titleRomaji, anime.titleNative].filter((t) => t && t !== title);
  const facts = [
    anime.format,
    anime.episodes ? `${anime.episodes} episodes` : "Episodes unknown",
    anime.season &&
      anime.seasonYear &&
      `${anime.season[0]}${anime.season.slice(1).toLowerCase()} ${anime.seasonYear}`,
  ].filter(Boolean);

  return (
    <article className="flex flex-col gap-6 sm:flex-row">
      <Cover url={anime.coverUrl} width={200} />
      <div className="flex min-w-0 flex-col gap-4">
        <header>
          <h1 className="text-2xl font-semibold">{title}</h1>
          {otherTitles.length > 0 && <p className="text-zinc-500">{otherTitles.join(" · ")}</p>}
        </header>
        <p className="text-sm">{facts.join(" · ")}</p>
        <p className="text-sm">
          Members {stats.members} · Avg score {formatScore(stats.averageX10)}
        </p>
        {userId ? (
          entry ? (
            <EntryControls
              animeId={anime.id}
              episodes={anime.episodes}
              entry={{ status: entry.status, progress: entry.progress, scoreX10: entry.scoreX10 }}
              removable
            />
          ) : (
            <AddToListButton animeId={anime.id} />
          )
        ) : (
          <p className="text-sm">
            <Link href="/sign-in" className="underline">
              Sign in
            </Link>{" "}
            to add it to your list.
          </p>
        )}
        {anime.genres.length > 0 && <p className="text-sm">{anime.genres.join(" · ")}</p>}
        {anime.studios.length > 0 && (
          <p className="text-sm text-zinc-500">{anime.studios.map((s) => s.name).join(", ")}</p>
        )}
        {anime.description && (
          <p className="whitespace-pre-line leading-relaxed text-zinc-700 dark:text-zinc-300">
            {anime.description}
          </p>
        )}
      </div>
    </article>
  );
}

export default function AnimePage({ params }: PageProps<"/anime/[anilistId]">) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <AnimeDetails params={params} />
      </Suspense>
    </main>
  );
}
