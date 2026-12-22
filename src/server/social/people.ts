import type { Db } from "@/db/client";
import { getProfileByUserId, getProfileByUsername } from "@/server/profiles/service";
import { getFollowCounts, getFollowers, getFollowing, type Person } from "./follows";

export type PeopleList = "followers" | "following";

export interface ListedPerson extends Person {
  /** Whether the viewer follows them. */
  isFollowed: boolean;
  isViewer: boolean;
}

export type PeoplePage =
  | { kind: "private"; username: string }
  | {
      kind: "visible";
      username: string;
      isOwner: boolean;
      followers: number;
      following: number;
      /**
       * How many of the list are counted but not named: for visitors, private profiles; for
       * anyone, people who have not chosen a username yet.
       */
      hidden: number;
      people: ListedPerson[];
    };

/** Who follows `username`, or whom they follow, as `viewerId` may see it; null if unknown. */
export async function getPeoplePage(
  db: Db,
  { username, viewerId, which }: { username: string; viewerId: string | null; which: PeopleList },
): Promise<PeoplePage | null> {
  const profile = await getProfileByUsername(db, username);
  if (!profile) return null;
  const isOwner = viewerId === profile.userId;
  if (!profile.isPublic && !isOwner) return { kind: "private", username: profile.username };

  const [counts, listed, viewer, viewerFollows] = await Promise.all([
    getFollowCounts(db, profile.userId),
    (which === "followers" ? getFollowers : getFollowing)(db, profile.userId),
    viewerId === null ? null : getProfileByUserId(db, viewerId),
    viewerId === null ? [] : getFollowing(db, viewerId),
  ]);
  const followed = new Set(viewerFollows.map((person) => person.username));
  const people = listed
    .filter((person) => isOwner || person.isPublic)
    .map((person) => ({
      ...person,
      isFollowed: followed.has(person.username),
      isViewer: person.username === viewer?.username,
    }));
  return {
    kind: "visible",
    username: profile.username,
    isOwner,
    ...counts,
    // The two queries may see different moments.
    hidden: Math.max(0, counts[which] - people.length),
    people,
  };
}
