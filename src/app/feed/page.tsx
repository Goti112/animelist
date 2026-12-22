import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { FeedItems } from "@/components/social/FeedItems";
import { FollowButton } from "@/components/social/FollowButton";
import { RemoveFollowerButton } from "@/components/social/RemoveFollowerButton";
import { Empty } from "@/components/ui/Empty";
import { RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { pathOf, withNext } from "@/lib/next-path";
import { getUserId } from "@/server/auth/session";
import { getProfileByUserId } from "@/server/profiles/service";
import { getFeed } from "@/server/social/feed";
import { getFollowers, getFollowing, searchProfiles } from "@/server/social/follows";

export const metadata: Metadata = { title: "Activity" };

type SearchParams = PageProps<"/feed">["searchParams"];

async function Feed({ searchParams }: { searchParams: SearchParams }) {
  const userId = await getUserId();
  const params = await searchParams;
  const here = pathOf("/feed", params);
  if (!userId) redirect(withNext("/sign-in", here));
  const db = getDb();
  const profile = await getProfileByUserId(db, userId);
  if (!profile) redirect(withNext("/onboarding", here));

  const query = typeof params.who === "string" ? params.who.trim() : "";
  const before = typeof params.before === "string" ? params.before : undefined;
  const [feed, following, followers, found] = await Promise.all([
    getFeed(db, userId, { before }),
    getFollowing(db, userId),
    getFollowers(db, userId),
    searchProfiles(db, query),
  ]);
  const followed = new Set(following.map((person) => person.username));
  const people = found.filter((person) => person.username !== profile.username);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-10 md:grid-cols-[minmax(0,1fr)_18rem]">
      <section aria-label="Activity" className="min-w-0">
        {feed.items.length ? (
          <FeedItems items={feed.items} now={new Date()} />
        ) : following.length ? (
          <Empty title={before ? "That is everything" : "Nothing new yet"}>
            <p>What the people you follow start, finish or drop shows up here.</p>
          </Empty>
        ) : (
          <Empty title="You don't follow anyone yet">
            <p>Find someone by username to see what they watch and how alike your tastes are.</p>
          </Empty>
        )}
        {feed.next && (
          <Link href={`/feed?before=${feed.next}`} className="btn btn-sm mt-4">
            Older
          </Link>
        )}
      </section>

      <aside className="flex flex-col gap-8 max-md:contents">
        <section aria-label="Find people" className="flex flex-col gap-3 max-md:order-first">
          <h2 className="section-title">Find people</h2>
          <Form action="/feed" className="flex gap-2">
            <input
              type="search"
              name="who"
              defaultValue={query}
              placeholder="Username"
              aria-label="Username"
              autoCapitalize="none"
              spellCheck={false}
              className="field min-w-0 flex-1"
            />
            <button className="btn">Find</button>
          </Form>
          {query &&
            (people.length ? (
              <PeopleList
                people={people.map(({ username }) => ({
                  username,
                  isPublic: true,
                  isFollowed: followed.has(username),
                }))}
              />
            ) : (
              <p className="text-sm text-muted">
                {query.length < 2
                  ? "Type at least 2 letters."
                  : "Nobody with a public profile goes by that name."}
              </p>
            ))}
        </section>
        {following.length > 0 && (
          <section aria-label="Following" className="flex flex-col gap-3">
            <h2 className="section-title">
              Following <span className="tabular-nums text-muted">{following.length}</span>
            </h2>
            <PeopleList people={following.map((person) => ({ ...person, isFollowed: true }))} />
          </section>
        )}
        {followers.length > 0 && (
          <section aria-label="Followers" className="flex flex-col gap-3">
            <h2 className="section-title">
              Followers <span className="tabular-nums text-muted">{followers.length}</span>
            </h2>
            <ul className="divide-y">
              {followers.map(({ username }) => (
                <li key={username} className="flex items-center justify-between gap-3 py-2">
                  <Link href={`/u/${username}`} className="min-w-0 truncate font-semibold hover:underline">
                    {username}
                  </Link>
                  <RemoveFollowerButton username={username} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}

function PeopleList({
  people,
}: {
  people: { username: string; isPublic: boolean; isFollowed: boolean }[];
}) {
  return (
    <ul className="divide-y">
      {people.map(({ username, isPublic, isFollowed }) => (
        <li key={username} className="flex items-center justify-between gap-3 py-2">
          <span className="min-w-0 truncate">
            <Link href={`/u/${username}`} className="font-semibold hover:underline">
              {username}
            </Link>
            {!isPublic && <span className="text-sm text-muted"> · Private</span>}
          </span>
          <FollowButton username={username} isFollowed={isFollowed} />
        </li>
      ))}
    </ul>
  );
}

export default function FeedPage({ searchParams }: PageProps<"/feed">) {
  return (
    <main className="page flex flex-col gap-8">
      <h1 className="page-title">Activity</h1>
      <Suspense fallback={<RowsSkeleton />}>
        <Feed searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
