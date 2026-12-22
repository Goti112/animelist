# Plan 3 — Profile, favourites and stats

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every user has a shareable profile at `/u/<username>` with favourites, stats and their list, which they can make private.

**Architecture:** One read function, `getProfilePage`, resolves who is looking and applies every visibility rule before querying; the page only renders what it returns. Favourites are an ordered position on `list_entries`, saved as a whole list. Stats are aggregated in SQL on each visit.

**Tech Stack:** as Plans 1 and 2; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-profile-design.md` (Spanish; binding).

## Global Constraints

- UI copy in **English**; the page is plain on purpose (design comes last).
- Visitors (signed in or not) never receive adult shows: not in the list, the favourites or **any** stat. The owner gets everything.
- Private profile, seen by a visitor: only the username and "This profile is private". Unknown username: not found. Usernames match in any case.
- No email or internal user id in what the page receives.
- Favourites: at most **10**, only shows on the user's list, saved all or nothing.
- Top genres and studios: **5**, by number of shows, `planning` left out, ties by name. List pages of **50**, latest update first.
- Writes take the user from the session. The profile is never cached.
- `is_favorite` stays in the schema and database for now; dropping it is a later migration, after this is deployed.
- Whole profile of a 5,000-show list under **200 ms** on local Postgres.

## Review Focus

1. **A favourite that is adult**: the visitor sees the others in order and nothing hints at the missing one. → Task 2.
2. **An absurd or invalid page or status in the URL** (`page=0`, `-1`, `abc`, `999999`, repeated params): falls back or clamps, never an error. → Tasks 2 and 4.
3. **Two tabs save favourites at once, or a show is removed while saving**: one complete list, never a mix or a constraint error shown as a crash. → Task 1.
4. **A user without a list, scores or durations**: zeros and "no scores", no `NaN`. → Task 2.
5. **Someone makes the profile private and goes back to an open tab**: the next visit shows the notice. → Task 4.

---

### Task 1: Favourites

**Files:** Modify `src/db/schema/app.ts`; create `drizzle/0003_*.sql` (generated), `src/server/profiles/favorites.ts`; test `tests/profiles/favorites.test.ts`, `tests/profiles/favorites-concurrency.test.ts`.

**Interfaces — Produces:**
- column `listEntries.favoritePosition: smallint | null`, check 1–10, unique with `userId`
- `MAX_FAVORITES = 10` (in `src/lib/favorites.ts`, shared with the client)
- `class InvalidFavoritesError extends Error`
- `setFavorites(db: Db, userId: string, animeIds: number[]): Promise<void>`

- [ ] **Step 1: Failing tests.** Saves in the given order; saving again replaces, reorders and clears with `[]`; rejects 11, repeats, a show not on the list and a show only on someone else's list, leaving the old favourites; `updatedAt` does not change; removing the show from the list frees its place; the database itself rejects position 11. Concurrency (real Postgres): 10 parallel saves of different orders all resolve and the result equals exactly one of them.
- [ ] **Step 2: Run** `npx vitest run tests/profiles/favorites*` — Expected: FAIL (module missing).
- [ ] **Step 3: Schema, `npm run db:generate`, and `setFavorites`.** One transaction: lock the `user` row `FOR NO KEY UPDATE` (serialises saves without blocking list inserts), clear, then set positions in one statement; fewer rows updated than ids → throw, which rolls back.
- [ ] **Step 4: Run again** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(profile): ordered favourites`.

### Task 2: What a viewer sees

**Files:** Create `src/server/profiles/{stats,page}.ts`; test `tests/profiles/{stats,page}.test.ts`.

**Interfaces — Consumes:** `setFavorites`, `getProfileByUsername`. **Produces:**

```ts
// stats.ts
interface ProfileStats {
  byStatus: Record<ListStatus, number>;
  episodes: number;
  minutes: number;
  averageX10: number | null;                       // rounded to an integer: one decimal shown
  scores: { scoreX10: number; count: number }[];   // all 19 steps, 10..100
  genres: { name: string; count: number }[];
  studios: { name: string; count: number }[];
}
getProfileStats(db, userId, { includeAdult }: { includeAdult: boolean }): Promise<ProfileStats>
// page.ts
type ProfileEntry = { animeId; anilistId; titleRomaji; titleEnglish; coverUrl; episodes; status; progress; scoreX10 }
type ProfilePage =
  | { kind: "private"; username: string }
  | { kind: "visible"; username: string; isPublic: boolean; isOwner: boolean;
      hasAdult: boolean;          // always false for visitors
      favorites: ProfileEntry[]; stats: ProfileStats;
      list: { entries: ProfileEntry[]; status: ListStatus | null; page: number; pageCount: number } }
getProfilePage(db, { username, viewerId, status, page }: { username: string; viewerId: string | null; status?: ListStatus; page?: number }): Promise<ProfilePage | null>
```

- [ ] **Step 1: Failing tests.** Stats: empty list (zeros, `null`, 19 zero steps); episodes and minutes with an unknown duration; average 7.5 and 8 → `78`; planning left out of genres; ties by name; at most 5; another user's shows never count. Page: each cell of the spec's "who sees what" table; adult show absent for the visitor from list, favourites, every stat and `pageCount`; private returns exactly `{ kind, username }`; no `userId` or email anywhere in the JSON; 51 shows make 2 pages; page 0, -1, 1.5, `NaN` and 999999 clamp; status filter.
- [ ] **Step 2: Run** — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(profile): stats and visibility rules`.

### Task 3: Actions

**Files:** Create `src/app/u/[username]/actions.ts`; modify `src/server/profiles/service.ts`; test `tests/profiles/actions.test.ts`.

**Interfaces — Produces:** `setProfileVisibility(db, userId, isPublic): Promise<boolean>` (false without a profile); `setVisibilityAction(isPublic)` and `saveFavoritesAction(animeIds)`, both `Promise<{ ok: true } | { ok: false; error: "unauthorized" | "invalid" | "not_found" | "unexpected" }>`. Both revalidate `/u/[username]`.

- [ ] **Step 1: Failing tests.** Signed out → `unauthorized`, nothing written; only the caller's own profile and favourites change; wrong types → `invalid`; no profile → `not_found`; a broken database → `unexpected`, not a throw.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement. Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(profile): visibility and favourites actions`.

### Task 4: Plain page

**Files:** Create `src/app/u/[username]/page.tsx`, `src/components/profile/{VisibilityToggle,FavoritesButton}.tsx`; modify `src/app/list/page.tsx` (username links to the profile), `README.md`; test `tests/e2e/profile.spec.ts`.

- [ ] **Step 1: Failing e2e.** A user imports the fixture list, opens their profile, adds a favourite; a second browser context without an account sees the username, the favourite, "2" shows and no owner controls; `?status=nope&page=abc` still renders; the owner makes it private; the visitor reloads and sees "This profile is private" and no show; the owner still sees everything; `/u/nobody_here` is not found.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** `getUserId()` for the viewer; invalid `status`/`page` ignored; `robots: noindex` is out of scope.
- [ ] **Step 4: Run** the whole suite: `npm test`, `npm run test:integration`, `npm run test:e2e`, `npm run lint`, `npm run typecheck` — all PASS.
- [ ] **Step 5: Measure** `getProfilePage` with 5,000 shows on local Postgres — Expected: under 200 ms.
- [ ] **Step 6: Commit** `feat(profile): plain profile page`.

## After deployment (needs the user's OK)

Apply migration 0003 before merging. In a later change, drop `is_favorite`.
