import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Fragment, type ReactNode, Suspense } from "react";
import { Cover, displayTitle } from "@/components/anime/Cover";
import { AddToListButton } from "@/components/list/AddToListButton";
import { EntryControls } from "@/components/list/EntryControls";
import { toEntryState } from "@/components/list/optimistic";
import { RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { genreHref } from "@/lib/genre";
import { formatLabel, isSeason, seasonLabel } from "@/lib/season";
import { getAniListClient } from "@/server/anilist/client";
import { getUserId } from "@/server/auth/session";
import { getAnime, getAnimeWithGenresStudios } from "@/server/catalog/service";
import { formatScore } from "@/server/list/score";
import { getAnimeUserStats, getEntriesFor } from "@/server/list/service";

type Params = PageProps<"/anime/[anilistId]">["params"];

/** Shared by the page and its metadata. */
const findAnime = cache(async (anilistId: string) =>
  /^\d{1,9}$/.test(anilistId) ? getAnime(getDb(), getAniListClient(), Number(anilistId)) : null,
);

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const anime = await findAnime((await params).anilistId);
  if (!anime) return {};
  const description = anime.description?.slice(0, 160);
  return {
    title: displayTitle(anime),
    description,
    // Adult covers stay out of link previews.
    openGraph: {
      title: displayTitle(anime),
      description,
      images: anime.coverUrl && !anime.isAdult ? [anime.coverUrl] : [],
    },
    robots: anime.isAdult ? { index: false } : undefined,
  };
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{name}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

const STATUS: Record<string, string> = {
  FINISHED: "Finished",
  RELEASING: "Airing",
  NOT_YET_RELEASED: "Not out yet",
  CANCELLED: "Cancelled",
  HIATUS: "On hiatus",
};

async function AnimeDetails({ params }: { params: Params }) {
  const db = getDb();
  const found = await findAnime((await params).anilistId);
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

  return (
    <article className="grid gap-x-10 gap-y-6 sm:grid-cols-[13rem_1fr]">
      <div className="flex gap-4 sm:block">
        <div className="sm:hidden">
          <Cover url={anime.coverUrl} width={112} />
        </div>
        <div className="hidden sm:block">
          <Cover url={anime.coverUrl} width={208} />
        </div>
        <header className="min-w-0 self-end sm:hidden">
          <h1 className="text-[1.75rem] leading-tight">{title}</h1>
        </header>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="page-title hidden sm:block">{title}</h1>
          {otherTitles.length > 0 && <p className="text-muted">{otherTitles.join(" · ")}</p>}
        </header>

        <section aria-label="Your list" className="rounded-lg border bg-surface p-4">
          {entry ? (
            <EntryControls
              animeId={anime.id}
              episodes={anime.episodes}
              entry={toEntryState(entry)}
              dates={{ startedAt: entry.startedAt, finishedAt: entry.finishedAt }}
              removable
            />
          ) : userId ? (
            <AddToListButton animeId={anime.id} />
          ) : (
            <p>
              <Link href="/sign-in" className="text-link font-semibold">
                Sign in
              </Link>{" "}
              to add it to your list.
            </p>
          )}
        </section>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
          {anime.format && <Fact name="Format">{formatLabel(anime.format)}</Fact>}
          <Fact name="Episodes">
            {anime.episodes ?? "Unknown"}
            {anime.durationMin ? ` × ${anime.durationMin} min` : ""}
          </Fact>
          {anime.status && <Fact name="Status">{STATUS[anime.status] ?? anime.status}</Fact>}
          {isSeason(anime.season) && anime.seasonYear && (
            <Fact name="Season">
              <Link
                href={`/season/${anime.seasonYear}/${anime.season.toLowerCase()}`}
                className="text-link"
              >
                {seasonLabel(anime.season, anime.seasonYear)}
              </Link>
            </Fact>
          )}
          <Fact name="Score here">
            {formatScore(stats.averageX10)}
            <span className="font-normal text-muted">
              {" "}
              · {stats.members} {stats.members === 1 ? "member" : "members"}
            </span>
          </Fact>
          {anime.averageScore !== null && (
            <Fact name="Score on AniList">{formatScore(anime.averageScore)}</Fact>
          )}
          {anime.studios.length > 0 && (
            <Fact name={anime.studios.length > 1 ? "Studios" : "Studio"}>
              {anime.studios.map((s) => s.name).join(", ")}
            </Fact>
          )}
          {anime.genres.length > 0 && (
            <Fact name="Genres">
              {anime.genres.map((genre, i) => (
                <Fragment key={genre}>
                  {i > 0 && ", "}
                  {/* Genre pages leave adult shows out, and some would not exist. */}
                  {anime.isAdult ? (
                    genre
                  ) : (
                    <Link href={genreHref(genre)} className="text-link">
                      {genre}
                    </Link>
                  )}
                </Fragment>
              ))}
            </Fact>
          )}
        </dl>

        {anime.description && (
          <p className="max-w-[65ch] text-[1.0625rem] leading-relaxed whitespace-pre-line">
            {anime.description}
          </p>
        )}
      </div>
    </article>
  );
}

export default function AnimePage({ params }: PageProps<"/anime/[anilistId]">) {
  return (
    <main className="page">
      <Suspense fallback={<RowsSkeleton rows={3} />}>
        <AnimeDetails params={params} />
      </Suspense>
    </main>
  );
}
