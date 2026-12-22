# Followers and following lists: plan

**Goal:** open anyone's followers and following from their profile.
**Spec:** `docs/superpowers/specs/2026-12-22-follow-lists-design.md`

## Constraints

- One service decides what a visitor gets; hidden names never leave the server. No user ids either.
- No schema change.

## Tasks

1. **Service**: `src/server/social/people.ts`: `getPeoplePage(db, { username, viewerId, which })`, null for unknown people, `{ kind: "private" }`, or `{ kind: "visible", isOwner, followers, following, hidden, people }`, each person with `isPublic`, `isFollowed`, `isViewer`. Tests in `tests/social/people.test.ts`: both lists, private profile, hidden names, the owner sees all, no account, followers who have not chosen a username.
2. **Screens**: `src/components/social/PeoplePage.tsx`, the two routes, links on the profile, refresh after follow actions. E2e in `tests/e2e/social.spec.ts`.

## Review focus

- A private follower's name must not be in the page's HTML for visitors.
- Following back a private follower always fails: no button for it.
- A follower without a username yet still counts in the number.
