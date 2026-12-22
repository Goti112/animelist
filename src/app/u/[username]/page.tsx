import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Cover, displayTitle } from "@/components/anime/Cover";
import { FavoritesButton, SaveProvider, VisibilityToggle } from "@/components/profile/SaveButton";
import { getDb } from "@/db/client";
import { MAX_FAVORITES } from "@/lib/favorites";
import { isListStatus, LIST_STATUSES, STATUS_LABELS } from "@/lib/list-status";
import { getUserId } from "@/server/auth/session";
import { formatScore } from "@/server/list/score";
import { getProfilePage, type ProfileEntry, type ProfilePage } from "@/server/profiles/page";
import type { ProfileStats } from "@/server/profiles/stats";

// Plain on purpose: it shows everything the profile has, and waits for its design.

type Props = PageProps<"/u/[username]">;
type Visible = Extract<ProfilePage, { kind: "visible" }>;

function StatsSection({ stats }: { stats: ProfileStats }) {
  const top = (items: { name: string; count: number }[]) =>
    items.map((item) => `${item.name} (${item.count})`).join(", ") || "–";
  const rows = [
    ...LIST_STATUSES.map((status) => [STATUS_LABELS[status], stats.byStatus[status]]),
    ["Episodes", stats.episodes],
    ["Hours", Math.round(stats.minutes / 60)],
    ["Average score", stats.averageX10 === null ? "No scores yet" : formatScore(stats.averageX10)],
    [
      "Scores",
      stats.scores
        .filter((step) => step.count)
        .map((step) => `${formatScore(step.scoreX10)}: ${step.count}`)
        .join(", ") || "–",
    ],
    ["Top genres", top(stats.genres)],
    ["Top studios", top(stats.studios)],
  ];
  return (
    <section aria-label="Stats">
      <h2 className="text-lg font-semibold">Stats</h2>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        {rows.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-zinc-500">{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ShowLink({ entry }: { entry: ProfileEntry }) {
  return (
    <Link href={`/anime/${entry.anilistId}`} className="truncate font-medium hover:underline">
      {displayTitle(entry)}
    </Link>
  );
}

function FavoritesSection({ favorites, isOwner }: Pick<Visible, "favorites" | "isOwner">) {
  const ids = favorites.map((entry) => entry.animeId);
  const movedUp = (i: number) => [...ids.slice(0, i - 1), ids[i], ids[i - 1], ...ids.slice(i + 1)];
  return (
    <section aria-label="Favourites">
      <h2 className="text-lg font-semibold">Favourites</h2>
      {favorites.length ? (
        <ol>
          {favorites.map((entry, i) => (
            <li key={entry.animeId} className="flex items-center gap-3 py-2">
              <Cover url={entry.coverUrl} width={40} />
              <ShowLink entry={entry} />
              {isOwner && i > 0 && (
                <FavoritesButton animeIds={movedUp(i)} label={`Move ${displayTitle(entry)} up`}>
                  ↑
                </FavoritesButton>
              )}
              {isOwner && (
                <FavoritesButton
                  animeIds={ids.filter((id) => id !== entry.animeId)}
                  label={`Remove ${displayTitle(entry)} from favourites`}
                >
                  Remove
                </FavoritesButton>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-zinc-500">None yet.</p>
      )}
    </section>
  );
}

function ListSection({ profile }: { profile: Visible }) {
  const { list, stats, isOwner } = profile;
  const favoriteIds = profile.favorites.map((entry) => entry.animeId);
  const canAdd = isOwner && favoriteIds.length < MAX_FAVORITES;
  const href = (status: string | null, page = 1) => {
    const query = new URLSearchParams();
    if (status) query.set("status", status);
    if (page > 1) query.set("page", String(page));
    return `/u/${profile.username}${query.size ? `?${query}` : ""}`;
  };
  return (
    <section aria-label="List">
      <h2 className="text-lg font-semibold">List</h2>
      <nav aria-label="List sections" className="flex flex-wrap gap-4 py-2 text-sm">
        <Link href={href(null)} aria-current={list.status === null ? "page" : undefined}>
          All
        </Link>
        {LIST_STATUSES.map((status) => (
          <Link
            key={status}
            href={href(status)}
            aria-current={list.status === status ? "page" : undefined}
            className="aria-[current=page]:underline"
          >
            {STATUS_LABELS[status]} {stats.byStatus[status]}
          </Link>
        ))}
      </nav>
      {list.entries.length ? (
        <ul className="divide-y">
          {list.entries.map((entry) => (
            <li key={entry.animeId} className="flex items-center gap-3 py-2">
              <Cover url={entry.coverUrl} width={40} />
              <ShowLink entry={entry} />
              <span className="ml-auto shrink-0 text-sm text-zinc-500">
                {STATUS_LABELS[entry.status]} · {entry.progress} / {entry.episodes ?? "?"} ·{" "}
                {formatScore(entry.scoreX10)}
              </span>
              {canAdd && !favoriteIds.includes(entry.animeId) && (
                <FavoritesButton
                  animeIds={[...favoriteIds, entry.animeId]}
                  label={`Add ${displayTitle(entry)} to favourites`}
                >
                  ☆
                </FavoritesButton>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-zinc-500">Nothing here yet.</p>
      )}
      {list.pageCount > 1 && (
        <nav aria-label="Pages" className="flex gap-4 py-3 text-sm">
          {list.page > 1 && <Link href={href(list.status, list.page - 1)}>Previous</Link>}
          <span>
            Page {list.page} of {list.pageCount}
          </span>
          {list.page < list.pageCount && <Link href={href(list.status, list.page + 1)}>Next</Link>}
        </nav>
      )}
    </section>
  );
}

async function Profile({ params, searchParams }: Props) {
  const [{ username }, query, viewerId] = await Promise.all([params, searchParams, getUserId()]);
  const profile = await getProfilePage(getDb(), {
    username,
    viewerId,
    status: isListStatus(query.status) ? query.status : undefined,
    page: Number(query.page ?? 1),
  });
  if (!profile) notFound();

  const name = <h1 className="text-2xl font-semibold">@{profile.username}</h1>;
  if (profile.kind === "private") {
    return (
      <>
        {name}
        <p className="mt-4 text-zinc-500">This profile is private.</p>
      </>
    );
  }
  return (
    <div className="flex flex-col gap-8">
      <SaveProvider>
        <header className="flex flex-wrap items-center gap-3">
          {name}
          {profile.isOwner && (
            <>
              <VisibilityToggle isPublic={profile.isPublic} />
              <p className="w-full text-sm text-zinc-500">
                {profile.isPublic
                  ? "Anyone with the link can see this profile."
                  : "Only you can see this profile."}
                {profile.hasAdult &&
                  " Visitors never see the adult shows on your list, nor do their numbers count them."}
              </p>
            </>
          )}
        </header>
        <FavoritesSection favorites={profile.favorites} isOwner={profile.isOwner} />
        <StatsSection stats={profile.stats} />
        <ListSection profile={profile} />
      </SaveProvider>
    </div>
  );
}

export default function UserPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <Profile {...props} />
      </Suspense>
    </main>
  );
}
