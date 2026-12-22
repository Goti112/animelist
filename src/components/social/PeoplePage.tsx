import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { FollowButton } from "@/components/social/FollowButton";
import { RemoveFollowerButton } from "@/components/social/RemoveFollowerButton";
import { Empty } from "@/components/ui/Empty";
import { RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { getUserId } from "@/server/auth/session";
import { getPeoplePage, type PeopleList } from "@/server/social/people";

interface Props {
  params: Promise<{ username: string }>;
  which: PeopleList;
}

function emptyTitle(which: PeopleList, name: string | null) {
  if (which === "followers") return name ? `Nobody follows ${name} yet` : "Nobody follows you yet";
  return name ? `${name} doesn't follow anyone yet` : "You don't follow anyone yet";
}

function hiddenNote(count: number, isOwner: boolean) {
  if (isOwner) {
    return `And ${count} ${count === 1 ? "person" : "people"} without a username yet`;
  }
  return `And ${count} private ${count === 1 ? "profile" : "profiles"}`;
}

async function People({ params, which }: Props) {
  await connection();
  const [{ username }, viewerId] = await Promise.all([params, getUserId()]);
  const page = await getPeoplePage(getDb(), { username, viewerId, which });
  if (!page) notFound();

  const name = (
    <h1 className="page-title break-all">
      <Link href={`/u/${page.username}`} className="hover:underline">
        @{page.username}
      </Link>
    </h1>
  );
  if (page.kind === "private") {
    return (
      <div className="flex flex-col gap-8">
        {name}
        <Empty title="This profile is private">
          <p>Only {page.username} can see who they follow and who follows them.</p>
        </Empty>
      </div>
    );
  }

  const { isOwner, people, hidden } = page;
  const tabs = [
    { list: "followers", label: page.followers === 1 ? "Follower" : "Followers" },
    { list: "following", label: "Following" },
  ] as const;
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      {name}
      <nav aria-label="People" className="scroll-row -mx-4 gap-1 px-4 sm:mx-0 sm:px-0">
        {tabs.map(({ list, label }) => (
          <Link
            key={list}
            href={`/u/${page.username}/${list}`}
            aria-current={list === which ? "page" : undefined}
            className="tab"
          >
            {label} <span className="text-sm tabular-nums opacity-70">{page[list]}</span>
          </Link>
        ))}
      </nav>
      {people.length > 0 && (
        <ul className="divide-y border-t">
          {people.map((person) => (
            <li
              key={person.username}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2"
            >
              <span className="min-w-0 truncate">
                <Link href={`/u/${person.username}`} className="font-semibold hover:underline">
                  {person.username}
                </Link>
                {person.isViewer && <span className="text-sm text-muted"> · You</span>}
                {!person.isPublic && <span className="text-sm text-muted"> · Private</span>}
              </span>
              <span className="ml-auto flex gap-2">
                {/* Private people cannot be followed, only left. */}
                {viewerId && !person.isViewer && (person.isPublic || person.isFollowed) && (
                  <FollowButton username={person.username} isFollowed={person.isFollowed} />
                )}
                {isOwner && which === "followers" && (
                  <RemoveFollowerButton username={person.username} />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && <p className="text-sm text-muted">{hiddenNote(hidden, isOwner)}</p>}
      {people.length === 0 && hidden === 0 && (
        <Empty title={emptyTitle(which, isOwner ? null : page.username)}>
          {isOwner && which === "following" && (
            <Link href="/feed" className="btn">
              Find people
            </Link>
          )}
        </Empty>
      )}
    </div>
  );
}

export function PeoplePage(props: Props) {
  return (
    <main className="page">
      <Suspense fallback={<RowsSkeleton />}>
        <People {...props} />
      </Suspense>
    </main>
  );
}
