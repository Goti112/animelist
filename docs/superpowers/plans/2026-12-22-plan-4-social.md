# Plan 4 — Follows, activity and compatibility

**Goal:** Follow people, see what they are up to and compare tastes. Spec: section 5 of `docs/superpowers/specs/2026-12-17-anime-list-design.md` plus `docs/decisions.md` (plan 4), both binding.

## Constraints

- `follows (follower_id, followee_id, created_at)`; primary key on the pair, no self-follow, cascades with either user.
- `list_entries.status_changed_at`: set in the same atomic statement whenever the user's action changes the status or creates the entry; null for imported entries and when an import changes the status. Scores, dates and favourites do not touch it.
- Everything read about someone else goes through "public profile, no adult shows". No user ids or emails leave the server.
- Compatibility: Pearson over non-adult shows both scored, at least 5; `round((r + 1) / 2 * 100)`; without variance, `round((1 - mean |difference| / 9) * 100)`.
- "They loved it, you haven't seen it": their score ≥ 8 and the show is missing from your list or only planned; 12 at most.

## Tasks

1. **Status dates** — schema + `list/service.ts` + `import/merge.ts`; tests: add, +1 that starts or completes, status change, same status again (unchanged), score (unchanged), import (null).
2. **Follows** — `src/server/social/follows.ts`: `follow`, `unfollow`, `getFollowing`, `getFollowCounts`, `isFollowing`, `searchProfiles`; tests: idempotent, self, private, unknown, counts, search escapes `%`/`_`.
3. **Feed** — `src/server/social/feed.ts`: `getFeed(db, userId, { before? })`, 30 per page with a cursor on `(status_changed_at, id)`; tests: order, private, adult, unfollowed, equal timestamps across pages, broken cursor.
4. **Compare** — `src/server/social/compare.ts`: `compareWith(db, { username, viewerId })`; pure `compatibility(pairs)`; tests for the formula, minimum, no variance, recommendations, private, adult, oneself.
5. **Screens** — `/feed`, `/u/[username]/compare`, follow button and counts on the profile, header links; e2e with two people.
