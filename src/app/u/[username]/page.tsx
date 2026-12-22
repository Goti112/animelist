import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { Cover, CoverFill, displayTitle } from "@/components/anime/Cover";
import { StatusTabs } from "@/components/list/StatusTabs";
import { FavoritesButton, SaveProvider, VisibilityToggle } from "@/components/profile/SaveButton";
import { Stats } from "@/components/profile/Stats";
import { FollowButton } from "@/components/social/FollowButton";
import { Empty } from "@/components/ui/Empty";
import { Icon } from "@/components/ui/Icon";
import { Pager } from "@/components/ui/Pager";
import { RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import type { ListStatus } from "@/db/schema";
import { MAX_FAVORITES } from "@/lib/favorites";
import { withNext } from "@/lib/next-path";
import { isListStatus, STATUS_LABELS } from "@/lib/list-status";
import { getUserId } from "@/server/auth/session";
import { formatScore } from "@/server/list/score";
import { getProfilePage, type ProfilePage } from "@/server/profiles/page";
import { getProfileByUsername } from "@/server/profiles/service";

type Props = PageProps<"/u/[username]">;
type Visible = Extract<ProfilePage, { kind: "visible" }>;

const findProfile = cache((username: string) => getProfileByUsername(getDb(), username));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const profile = await findProfile((await params).username);
  if (!profile) return {};
  if (!profile.isPublic) return { title: profile.username, robots: { index: false } };
  return {
    title: `${profile.username}'s anime list`,
    description: `Favourites, stats and everything ${profile.username} has watched.`,
  };
}

function Favourites({ favorites, isOwner }: Pick<Visible, "favorites" | "isOwner">) {
  if (!favorites.length && !isOwner) return null;
  const ids = favorites.map((entry) => entry.animeId);
  const movedUp = (i: number) => [...ids.slice(0, i - 1), ids[i], ids[i - 1], ...ids.slice(i + 1)];
  return (
    <section aria-label="Favourites" className="flex flex-col gap-4">
      <h2 className="section-title">Favourites</h2>
      {favorites.length ? (
        <ol className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5 lg:grid-cols-10 lg:gap-x-2">
          {favorites.map((entry, i) => (
            <li key={entry.animeId} className="flex min-w-0 flex-col gap-1.5">
              <Link href={`/anime/${entry.anilistId}`} className="group flex flex-col gap-1.5">
                <CoverFill url={entry.coverUrl} sizes="(min-width: 1024px) 100px, (min-width: 640px) 18vw, 30vw" eager />
                <span className="line-clamp-2 text-sm leading-snug font-semibold group-hover:underline">
                  {displayTitle(entry)}
                </span>
              </Link>
              {isOwner && (
                <span className="mt-auto flex gap-1">
                  {i > 0 && (
                    <FavoritesButton
                      animeIds={movedUp(i)}
                      label={`Move ${displayTitle(entry)} up`}
                      className="px-1.5 -rotate-90"
                    >
                      <Icon name="up" size={16} />
                    </FavoritesButton>
                  )}
                  <FavoritesButton
                    animeIds={ids.filter((id) => id !== entry.animeId)}
                    label={`Remove ${displayTitle(entry)} from favourites`}
                    className="px-1.5"
                  >
                    <Icon name="close" size={16} />
                  </FavoritesButton>
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted">
          Pick up to {MAX_FAVORITES} with the star next to each show on your list below.
        </p>
      )}
    </section>
  );
}

function ShowList({ profile }: { profile: Visible }) {
  const { list, stats, isOwner } = profile;
  const favoriteIds = profile.favorites.map((entry) => entry.animeId);
  const canAdd = isOwner && favoriteIds.length < MAX_FAVORITES;
  const href = (status: ListStatus | null, page = 1) => {
    const query = new URLSearchParams();
    if (status) query.set("status", status);
    if (page > 1) query.set("page", String(page));
    return `/u/${profile.username}${query.size ? `?${query}` : ""}`;
  };
  return (
    <section aria-label="List" className="flex flex-col gap-4">
      <h2 className="section-title">List</h2>
      <StatusTabs current={list.status} counts={stats.byStatus} href={href} all />
      {list.entries.length ? (
        <ul className="divide-y border-t">
          {list.entries.map((entry) => (
            <li key={entry.animeId} className="flex items-center gap-3 py-2">
              <Cover url={entry.coverUrl} width={40} />
              <div className="min-w-0 flex-1">
                <Link
                  href={`/anime/${entry.anilistId}`}
                  className="line-clamp-2 leading-snug font-semibold hover:underline"
                >
                  {displayTitle(entry)}
                </Link>
                <p className="text-sm tabular-nums text-muted">
                  {list.status === null && `${STATUS_LABELS[entry.status]} · `}
                  {entry.progress} / {entry.episodes ?? "?"}
                </p>
              </div>
              {canAdd && !favoriteIds.includes(entry.animeId) && (
                <FavoritesButton
                  animeIds={[...favoriteIds, entry.animeId]}
                  label={`Add ${displayTitle(entry)} to favourites`}
                  className="px-1.5"
                >
                  <Icon name="star" size={18} />
                </FavoritesButton>
              )}
              <span
                className={`w-10 text-right text-lg tabular-nums ${entry.scoreX10 === null ? "text-muted" : "font-bold"}`}
              >
                {formatScore(entry.scoreX10)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="Nothing here yet" />
      )}
      <Pager page={list.page} pageCount={list.pageCount} href={(page) => href(list.status, page)} />
    </section>
  );
}

async function Profile({ params, searchParams }: Props) {
  await connection();
  const [{ username }, query, viewerId] = await Promise.all([params, searchParams, getUserId()]);
  const profile = await getProfilePage(getDb(), {
    username,
    viewerId,
    status: isListStatus(query.status) ? query.status : undefined,
    page: Number(query.page ?? 1),
  });
  if (!profile) notFound();

  const name = <h1 className="page-title break-all">@{profile.username}</h1>;
  if (profile.kind === "private") {
    return (
      <div className="flex flex-col gap-8">
        {name}
        <Empty title="This profile is private">
          <p>Only {profile.username} can see their list.</p>
        </Empty>
      </div>
    );
  }
  const { isOwner, isPublic, followers, following } = profile;
  const isEmpty = Object.values(profile.stats.byStatus).every((n) => n === 0);
  return (
    <SaveProvider>
      <div className="flex flex-col gap-12">
        <header className="flex flex-col gap-3">
          {name}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="tabular-nums text-muted">
              <Link href={`/u/${profile.username}/followers`} className="hover:underline">
                {followers} {followers === 1 ? "follower" : "followers"}
              </Link>
              {" · "}
              <Link href={`/u/${profile.username}/following`} className="hover:underline">
                {following} following
              </Link>
            </p>
            {isOwner ? (
              <VisibilityToggle isPublic={isPublic} />
            ) : viewerId ? (
              <>
                <FollowButton username={profile.username} isFollowed={profile.isFollowed} />
                <Link href={`/u/${profile.username}/compare`} className="btn btn-sm">
                  Compare tastes
                </Link>
              </>
            ) : (
              <Link
                href={withNext("/sign-up", `/u/${profile.username}`)}
                className="text-link text-sm"
              >
                Sign up to follow and compare tastes
              </Link>
            )}
          </div>
          {isOwner && (
            <p className="max-w-prose text-sm text-muted">
              {isPublic
                ? "Anyone with the link can see this profile."
                : "Only you can see this profile."}
              {profile.hasAdult &&
                " Visitors never see the adult shows on your list, nor do their numbers count them."}
            </p>
          )}
        </header>
        {isEmpty ? (
          <Empty title={isOwner ? "Your profile fills up with your list" : "Nothing here yet"}>
            {isOwner && (
              <>
                <p>Your favourites, your hours and how you score will show here.</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Link href="/import" className="btn btn-primary">
                    Import your list
                  </Link>
                  <Link href="/search" className="btn">
                    Search anime
                  </Link>
                </div>
              </>
            )}
          </Empty>
        ) : (
          <>
            <Favourites favorites={profile.favorites} isOwner={isOwner} />
            <Stats stats={profile.stats} />
            {profile.latestYear && (
              <Link
                href={`/u/${profile.username}/year/${profile.latestYear}`}
                className="btn -mt-4 w-fit max-w-full whitespace-normal"
              >
                {isOwner ? "Your" : `${profile.username}'s`} {profile.latestYear} in review
              </Link>
            )}
            <ShowList profile={profile} />
          </>
        )}
      </div>
    </SaveProvider>
  );
}

export default function UserPage(props: Props) {
  return (
    <main className="page">
      <Suspense fallback={<RowsSkeleton />}>
        <Profile {...props} />
      </Suspense>
    </main>
  );
}
