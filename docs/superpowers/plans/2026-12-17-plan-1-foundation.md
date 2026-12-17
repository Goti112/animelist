# Plan 1 — Foundation: accounts, catalog, list & ratings

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployed web app where a user signs up, searches anime (catalog copied from AniList), adds it to their list, tracks episodes with one tap and rates it.

**Architecture:** Next.js App Router monolith. All business logic lives in plain TypeScript service modules under `src/server/` that take a `db` and an explicit `userId`; Server Actions and route handlers are thin wrappers that resolve the session and call services. Services are tested against an in-memory Postgres (PGlite) running the real Drizzle migrations; the AniList client is injected so tests and e2e never hit the network.

**Tech Stack:** Next.js (latest stable, App Router) + TypeScript (strict), Tailwind CSS, Drizzle ORM + drizzle-kit, Neon Postgres (`drizzle-orm/neon-serverless` Pool) in prod, PGlite (`drizzle-orm/pglite`) in tests, Better Auth (Drizzle adapter; email+password, Google), Zod, Vitest, Playwright, GitHub Actions, Vercel (+ Vercel Cron).

**Spec:** `docs/superpowers/specs/2026-12-17-anime-list-design.md`

**Roadmap (later plans, one each):** 2 — Import from AniList/MAL · 3 — Public profile, favourites & stats · 4 — Follows, activity feed & compatibility · 5 — Season calendar · 6 — Category scores UI polish & launch.

## Global Constraints

- UI copy in **English**. Product name is pending: every user-visible occurrence comes from `APP_NAME` in `src/lib/config.ts` (working value `"Animelist"`).
- Catalog source is the **AniList GraphQL API** (`https://graphql.anilist.co`), copied into our DB. Pages read from our DB; AniList is only called on cache miss, on search fallback and by cron. Respect ~90 req/min; on HTTP 429 honour `Retry-After`.
- Every `anime` row stores `anilist_id` (unique, not null) and `mal_id` (unique, nullable).
- Statuses exactly: `watching`, `completed`, `planning`, `paused`, `dropped` (UI labels: Watching, Completed, Plan to watch, On hold, Dropped).
- Global score: 1–10 in steps of 0.5, stored as `smallint` ×10 (`score_x10` ∈ {10, 15, …, 100}). Category scores (story, animation, music, characters) use the same scale, are optional and independent of the global score.
- All writes go through the server, which checks the Better Auth session and that the row belongs to the user.
- Hosting must fit free tiers (Neon free, Vercel hobby).
- No ORM-bypassing raw SQL except where a task says so (atomic updates).

## Review Focus

1. **Unknown episode count** (airing show, `episodes = null`): +1 keeps working indefinitely and never auto-completes. → test in Task 7.
2. **Rapid double-tap on +1**: two concurrent increments must yield +2 and never exceed the total. → atomic SQL update, test in Task 7.
3. **AniList down or rate-limited**: search still returns local results and cached anime pages still render; no 500. → tests in Task 5.
4. **Username collisions by case** ("Miquel" vs "miquel"): rejected as taken; stored lowercase. → test in Task 3.
5. **Crafted score values** (7.3, 0, 11, "abc") sent directly to the action: rejected server-side, DB unchanged. → tests in Task 7 and Task 8.

---

## File Structure

```
animelist/
  .github/workflows/ci.yml
  drizzle.config.ts
  drizzle/                         # generated migrations
  vercel.json                      # cron
  playwright.config.ts
  vitest.config.ts
  src/
    lib/config.ts                  # APP_NAME, env parsing (zod)
    db/schema/catalog.ts           # anime, genres, studios, joins
    db/schema/auth.ts              # Better Auth tables (generated)
    db/schema/app.ts               # profiles, list_entries
    db/schema/index.ts
    db/client.ts                   # prod Neon client, type Db
    db/test-db.ts                  # createTestDb() via PGlite + migrations
    server/auth/auth.ts            # betterAuth instance
    server/auth/session.ts         # getUserId(), requireUserId()
    server/profiles/username.ts    # validation
    server/profiles/service.ts
    server/anilist/client.ts       # AniListClient interface + http impl
    server/anilist/queries.ts
    server/anilist/map.ts          # mapMedia()
    server/anilist/fixture-client.ts  # for e2e (ANILIST_MOCK=1)
    server/catalog/service.ts
    server/catalog/season.ts
    server/list/service.ts
    server/list/score.ts
    app/(auth)/sign-in/page.tsx, sign-up/page.tsx, onboarding/page.tsx
    app/api/auth/[...all]/route.ts
    app/api/cron/sync-season/route.ts
    app/search/page.tsx
    app/anime/[anilistId]/page.tsx
    app/list/page.tsx
    app/list/actions.ts
    components/list/EntryRow.tsx, ScorePicker.tsx, AddToListButton.tsx
  tests/                           # mirrors src/server/** ; e2e/ for Playwright
```

---

### Task 1: Scaffold, tooling & CI

**Files:**
- Create: project via `create-next-app`, `vitest.config.ts`, `playwright.config.ts`, `.github/workflows/ci.yml`, `src/lib/config.ts`, `tests/smoke.test.ts`, `tests/e2e/home.spec.ts`, `.env.example`, `README.md` (stub)

**Interfaces:**
- Produces: `APP_NAME: string`; `env` (zod-parsed: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CRON_SECRET`, `ANILIST_MOCK` optional). Scripts: `npm test`, `npm run test:e2e`, `npm run typecheck`, `npm run lint`, `npm run db:generate`, `npm run db:migrate`.

- [ ] **Step 1:** In `/home/user/animelist` (folder already holds `docs/`): `git init`, then `npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm` (keep existing `docs/`). Commit the spec and plan first: `git add docs && git commit -m "docs: design and plan 1"`.
- [ ] **Step 2:** Install dev deps: `vitest @vitejs/plugin-react vite-tsconfig-paths @playwright/test`. Vitest `environment: "node"`, include `tests/**/*.test.ts`. Playwright `testDir: tests/e2e`, `webServer: npm run dev` with `ANILIST_MOCK=1`, `--trace off` default.
- [ ] **Step 3: Write tests** — `tests/smoke.test.ts`: `expect(APP_NAME).toBe("Animelist")`. `tests/e2e/home.spec.ts`: visiting `/` shows heading containing `APP_NAME` and a link "Search anime" to `/search`.
- [ ] **Step 4:** Run `npm test` → FAIL (config missing). Implement `src/lib/config.ts` and the home page. Run `npm test` and `npm run test:e2e -- --trace off` → PASS.
- [ ] **Step 5:** `ci.yml`: on push/PR, Node LTS, `npm ci`, `lint`, `typecheck`, `test`, Playwright e2e (`npx playwright install --with-deps chromium`). Verify with `npm run lint && npm run typecheck`.
- [ ] **Step 6: Commit** `chore: scaffold next app with vitest, playwright and CI`.

### Task 2: Database schema, clients & test harness

**Files:**
- Create: `drizzle.config.ts`, `src/db/schema/{catalog,app,index}.ts`, `src/db/client.ts`, `src/db/test-db.ts`, `tests/db/schema.test.ts`

**Interfaces:**
- Produces:
  - `type Db` (Drizzle PG database typed with full schema; both Neon and PGlite instances satisfy it).
  - `db: Db` (prod, Neon Pool) in `client.ts`.
  - `createTestDb(): Promise<Db>` — fresh PGlite, runs `drizzle/` migrations.
  - Tables:
    - `anime`: `id serial pk`, `anilistId int unique not null`, `malId int unique`, `titleRomaji text not null`, `titleEnglish text`, `titleNative text`, `format text`, `status text` (AniList status), `episodes int`, `durationMin int`, `season text`, `seasonYear int`, `coverUrl text`, `bannerUrl text`, `description text`, `averageScore int` (AniList), `nextAiringAt timestamptz`, `nextAiringEpisode int`, `syncedAt timestamptz not null`.
    - `genres(id, name unique)`, `anime_genres(animeId, genreId)` pk both; `studios(id, anilistId unique, name)`, `anime_studios(animeId, studioId)` pk both.
    - `profiles`: `userId text pk → user.id on delete cascade`, `username text unique not null` (lowercase), `displayName text`, `isPublic bool default true`, `createdAt`.
    - `list_entries`: `id serial pk`, `userId text not null → user.id cascade`, `animeId int not null → anime.id`, `status` pg enum `list_status`, `progress int not null default 0`, `scoreX10 smallint`, `storyX10`, `animationX10`, `musicX10`, `charactersX10` smallint, `isFavorite bool default false`, `startedAt date`, `finishedAt date`, `createdAt`, `updatedAt`; `unique(userId, animeId)`; index `(userId, status)`; check constraints: each score column `IS NULL OR (v BETWEEN 10 AND 100 AND v % 5 = 0)`, `progress >= 0`.
- Note: `list_entries.userId` references the Better Auth `user` table created in Task 3; in this task define `src/db/schema/auth.ts` by running `npx @better-auth/cli generate` once Better Auth is installed (install `better-auth` here), so FKs resolve.

- [ ] **Step 1: Write failing tests** in `tests/db/schema.test.ts`:
  - `"rejects duplicate (userId, animeId) entry"` → second insert throws.
  - `"rejects scoreX10 = 73 and 110, accepts 75 and 100"`.
  - `"deleting a user cascades to profile and entries"`.
- [ ] **Step 2:** `npm test tests/db` → FAIL (no schema).
- [ ] **Step 3:** Implement schema, `npm run db:generate` to produce migrations, implement `client.ts` and `test-db.ts` (PGlite + `migrate` from `drizzle-orm/pglite/migrator`).
- [ ] **Step 4:** `npm test tests/db` → PASS.
- [ ] **Step 5: Commit** `feat(db): catalog, profiles and list schema with migrations`.

### Task 3: Authentication & profiles

**Files:**
- Create: `src/server/auth/auth.ts`, `src/server/auth/session.ts`, `src/app/api/auth/[...all]/route.ts`, `src/lib/auth-client.ts`, `src/server/profiles/username.ts`, `src/server/profiles/service.ts`, `src/app/(auth)/{sign-in,sign-up,onboarding}/page.tsx`, `middleware.ts`, `tests/profiles/*.test.ts`, `tests/e2e/auth.spec.ts`

**Interfaces:**
- Consumes: `Db`, `db`, `env`.
- Produces:
  - `auth` (Better Auth, `drizzleAdapter(db, { provider: "pg" })`, `emailAndPassword: { enabled: true, minPasswordLength: 8 }`, `socialProviders.google`).
  - `getUserId(): Promise<string | null>`; `requireUserId(): Promise<string>` (throws `UnauthorizedError`).
  - `validateUsername(raw: string): { ok: true; username: string } | { ok: false; reason: "length" | "chars" | "reserved" }` — trims, lowercases; 3–20 chars; `[a-z0-9_]`; reserved: `admin, api, list, search, anime, settings, sign-in, sign-up, u`.
  - `createProfile(db, userId, rawUsername): Promise<{ ok: true } | { ok: false; reason: "taken" | "length" | "chars" | "reserved" }>`
  - `getProfileByUserId(db, userId)`, `getProfileByUsername(db, username)` (case-insensitive).
- Flow: after sign-up or first Google sign-in, users without a profile are redirected to `/onboarding` to pick a username (middleware checks session cookie only; the onboarding redirect happens in the root layout server component via `getProfileByUserId`).

- [ ] **Step 1: Write failing tests:**
  - `validateUsername`: `"  Miquel_99 "` → `{ok:true, username:"miquel_99"}`; `"ab"` → length; `"a-b-c"` → chars; `"Admin"` → reserved.
  - `createProfile`: second user choosing `"MIQUEL"` after `"miquel"` → `{ok:false, reason:"taken"}` (Review Focus 4).
- [ ] **Step 2:** `npm test tests/profiles` → FAIL.
- [ ] **Step 3:** Implement the above; sign-in/up pages use `authClient` from `better-auth/react`.
- [ ] **Step 4:** `npm test tests/profiles` → PASS.
- [ ] **Step 5: E2E** `tests/e2e/auth.spec.ts`: sign up with email+password → lands on `/onboarding` → picks username → lands on `/list` showing "Your list is empty". Sign out → `/list` redirects to `/sign-in`. E2E uses a dedicated database: `DATABASE_URL` pointing at a Neon dev branch in CI secrets, or local Postgres; document in README. Run `npm run test:e2e -- --trace off` → PASS.
- [ ] **Step 6: Commit** `feat(auth): better auth with email/google and username onboarding`.

### Task 4: AniList client & mapping

**Files:**
- Create: `src/server/anilist/{client,queries,map,fixture-client}.ts`, `tests/anilist/fixtures/*.json` (2 real media responses: one finished show with episodes, one airing show with `episodes: null` and `nextAiringEpisode`), `tests/anilist/*.test.ts`

**Interfaces:**
- Produces:
  - `interface AniListClient { getMedia(anilistId: number): Promise<AniListMedia | null>; search(query: string, perPage?: number): Promise<AniListMedia[]>; getSeason(season: Season, year: number, page: number): Promise<{ media: AniListMedia[]; hasNextPage: boolean }>; }`
  - `type Season = "WINTER" | "SPRING" | "SUMMER" | "FALL"`
  - `createHttpAniListClient(opts?: { fetch?: typeof fetch; maxRetries?: number }): AniListClient` — POST GraphQL; on 429 waits `Retry-After` seconds (default 60) up to `maxRetries` (default 2) then throws `AniListUnavailableError`; network errors/5xx also throw `AniListUnavailableError`. Search filters `type: ANIME, isAdult: false`.
  - `mapMedia(m: AniListMedia): MappedAnime` where `MappedAnime = { anime: NewAnime; genres: string[]; studios: { anilistId: number; name: string }[] }` — only studios with `isAnimationStudio`; description stripped of HTML tags and `<br>` → newline; `nextAiringEpisode.airingAt` (unix s) → Date.
  - `createFixtureAniListClient(): AniListClient` — serves the JSON fixtures; used when `ANILIST_MOCK=1`.
  - `getAniListClient(): AniListClient` — picks fixture vs http by env.

- [ ] **Step 1: Write failing tests:**
  - `mapMedia(finishedFixture)`: `anime.anilistId`, `malId`, `episodes` equal fixture values; description contains no `<`; genres array equals fixture genres; studios exclude non-animation studios.
  - `mapMedia(airingFixture)`: `episodes === null`, `nextAiringAt` is a `Date`, `nextAiringEpisode` matches.
  - http client with fake `fetch` returning 429 `Retry-After: 0` then 200 → resolves; returning 429 three times with `maxRetries: 2` → rejects `AniListUnavailableError`; returning 500 → rejects `AniListUnavailableError`.
- [ ] **Step 2:** `npm test tests/anilist` → FAIL.
- [ ] **Step 3:** Implement. One shared GraphQL fragment `MEDIA_FIELDS` in `queries.ts` used by all three queries.
- [ ] **Step 4:** `npm test tests/anilist` → PASS.
- [ ] **Step 5: Commit** `feat(anilist): graphql client with retry and media mapping`.

### Task 5: Catalog service (cache-first)

**Files:**
- Create: `src/server/catalog/service.ts`, `tests/catalog/service.test.ts`

**Interfaces:**
- Consumes: `Db`, `AniListClient`, `mapMedia`, `AniListUnavailableError`.
- Produces:
  - `upsertAnime(db, mapped: MappedAnime): Promise<Anime>` — upsert on `anilistId`, replaces genre/studio links, sets `syncedAt = now()`; in one transaction.
  - `getAnime(db, client, anilistId): Promise<Anime | null>` — local first; if missing, fetch + upsert; if AniList unavailable and not local → `null`. If local row has `syncedAt` older than 7 days and status `RELEASING`, refresh in the background-safe way: try fetch, on `AniListUnavailableError` return the stale row.
  - `searchCatalog(db, client, query): Promise<Anime[]>` — trimmed query < 2 chars → `[]`. Local `ILIKE` on the three titles, max 20. If fewer than 5 local hits, call `client.search`, upsert results, merge (dedupe by `anilistId`, local order first). On `AniListUnavailableError` return local hits only.
  - `getAnimeWithGenresStudios(db, animeId)` for the anime page.

- [ ] **Step 1: Write failing tests** (PGlite + fake client with call counters):
  - `"getAnime fetches and stores on miss, then serves from DB"` → second call makes 0 client calls.
  - `"getAnime returns cached row when AniList throws"` (Review Focus 3).
  - `"searchCatalog falls back to AniList when <5 local hits and upserts results"`.
  - `"searchCatalog returns local hits when AniList throws"` (Review Focus 3).
  - `"upsertAnime twice keeps one row and updates genres"`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run `npm test tests/catalog` → PASS.
- [ ] **Step 5: Commit** `feat(catalog): cache-first anime lookup and search`.

### Task 6: Season sync cron

**Files:**
- Create: `src/server/catalog/season.ts`, `src/app/api/cron/sync-season/route.ts`, `vercel.json`, `tests/catalog/season.test.ts`

**Interfaces:**
- Produces:
  - `currentSeason(date: Date): { season: Season; year: number }` — Dec–Feb WINTER (December counts toward next year's WINTER), Mar–May SPRING, Jun–Aug SUMMER, Sep–Nov FALL; computed in UTC.
  - `syncSeason(db, client, season, year, opts?: { maxPages?: number }): Promise<{ upserted: number }>` — pages until `hasNextPage` false or `maxPages` (default 10).
  - `GET /api/cron/sync-season` — requires `Authorization: Bearer ${CRON_SECRET}` else 401; syncs current season. `vercel.json` schedules it daily at `17 4 * * *`.

- [ ] **Step 1: Write failing tests:** `currentSeason(2026-12-17)` → `{WINTER, 2027}`; `2026-03-01` → `{SPRING, 2026}`; `2026-11-30` → `{FALL, 2026}`; `syncSeason` with fake client returning 2 pages → `upserted` = total media, stops at `hasNextPage:false`; route without header → 401.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npm test tests/catalog` → PASS.
- [ ] **Step 5: Commit** `feat(catalog): daily season sync cron`.

### Task 7: List service (the core rules)

**Files:**
- Create: `src/server/list/score.ts`, `src/server/list/service.ts`, `tests/list/*.test.ts`

**Interfaces:**
- Consumes: `Db`, schema.
- Produces:
  - `parseScore(input: unknown): number | null` → returns `scoreX10`, or throws `InvalidScoreError`. Accepts numbers or numeric strings 1–10 in 0.5 steps; `null`/`""` → `null` (clear).
  - `formatScore(x10: number | null): string` → `"8.5"`, `"10"`, `"–"`.
  - `type ListStatus = "watching" | "completed" | "planning" | "paused" | "dropped"`
  - `addToList(db, userId, animeId, status: ListStatus = "planning"): Promise<ListEntry>` — idempotent (existing entry returned unchanged).
  - `setStatus(db, userId, animeId, status)` — `completed` sets `progress = episodes` when known and `finishedAt = today` if null; `watching` sets `startedAt = today` if null.
  - `incrementProgress(db, userId, animeId): Promise<ListEntry>` — **single atomic SQL UPDATE**: `progress = CASE WHEN episodes IS NULL THEN progress + 1 ELSE LEAST(progress + 1, episodes) END`; if status was `planning` → `watching` + `startedAt`; if new progress = episodes (known) → `completed` + `finishedAt`. Creates entry as `watching` with progress 1 if none.
  - `setProgress(db, userId, animeId, n: number)` — integer ≥ 0, clamped to episodes when known.
  - `setScore(db, userId, animeId, input: unknown)` — via `parseScore`.
  - `setCategoryScores(db, userId, animeId, input: { story?: unknown; animation?: unknown; music?: unknown; characters?: unknown })`.
  - `removeFromList(db, userId, animeId)`.
  - `getUserList(db, userId, opts?: { status?: ListStatus }): Promise<ListEntryWithAnime[]>` — ordered by `updatedAt desc`.
  - `getAnimeUserStats(db, animeId): Promise<{ members: number; averageX10: number | null }>` — average of non-null global scores, rounded to nearest integer.
- Every mutation is scoped `WHERE userId = $userId AND animeId = $animeId`; there is no function that mutates by entry id.

- [ ] **Step 1: Write failing tests:**
  - `parseScore`: `8.5`→85, `"10"`→100, `1`→10; `7.3`, `0`, `11`, `"abc"`, `NaN` throw `InvalidScoreError` (Review Focus 5).
  - `incrementProgress` on 12-ep show at 11 → 12, `completed`, `finishedAt` set.
  - on 12-ep show at 12 → stays 12.
  - on `episodes = null` show at 30 → 31, still `watching` (Review Focus 1).
  - from `planning` → `watching`, `startedAt` set.
  - **concurrency:** entry at 10 of 12, `Promise.all([increment, increment])` → 12; at 11 of 12 → 12, not 13 (Review Focus 2).
  - `setStatus("completed")` on 24-ep show at 5 → progress 24.
  - user B calling `setScore(db, userB, animeId, 9)` leaves user A's entry untouched.
  - `getAnimeUserStats` with scores 80, 90, null → `{members:3, averageX10:85}`.
- [ ] **Step 2:** `npm test tests/list` → FAIL. **Step 3:** Implement. **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(list): list entry rules, atomic progress and scoring`.

### Task 8: Pages, actions & quick-update UI

**Files:**
- Create: `src/app/list/actions.ts`, `src/app/list/page.tsx`, `src/app/search/page.tsx`, `src/app/anime/[anilistId]/page.tsx`, `src/components/list/{EntryRow,ScorePicker,AddToListButton,StatusTabs}.tsx`, `tests/list/actions.test.ts`, `tests/e2e/list.spec.ts`

**Interfaces:**
- Consumes: `requireUserId`, catalog + list services, `getAniListClient`, `formatScore`.
- Produces (Server Actions, all return `{ ok: true; entry } | { ok: false; error: "unauthorized" | "invalid" | "not_found" }`, never throw to the client):
  - `addToListAction(animeId: number, status?: ListStatus)`
  - `incrementAction(animeId: number)`
  - `setStatusAction(animeId: number, status: string)` — zod-validated against the enum.
  - `setScoreAction(animeId: number, score: unknown)`
  - `removeAction(animeId: number)`
  - Each calls `revalidatePath("/list")` and `revalidatePath("/anime/[anilistId]", "page")`.
- Pages:
  - `/search?q=` — server component calling `searchCatalog`; results grid (cover, title in English if present else romaji, format, year) linking to `/anime/{anilistId}`; `AddToListButton` per result when signed in.
  - `/anime/[anilistId]` — `getAnime`; 404 page if `null`. Shows cover, titles, synopsis, episodes, format, season, genres, studios, "Members N · Avg score X" from `getAnimeUserStats`, and the user's entry controls.
  - `/list` — tabs by status (default Watching) with counts; each `EntryRow`: cover, title, `progress / episodes ?? "?"` with **+1** button, status select, `ScorePicker` (select of 1–10 step 0.5 + clear). Uses `useOptimistic` so +1 / status / score update instantly; on `{ok:false}` reverts and shows a toast.

- [ ] **Step 1: Write failing tests** `tests/list/actions.test.ts` (mock `requireUserId` and inject test DB via a module-level `getDb()` seam in `src/db/client.ts`):
  - unauthenticated `incrementAction` → `{ok:false, error:"unauthorized"}`.
  - `setScoreAction(id, 7.3)` → `{ok:false, error:"invalid"}` and DB score unchanged (Review Focus 5).
  - `setStatusAction(id, "binge")` → `invalid`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement actions, then pages/components. **Step 4:** `npm test` → PASS.
- [ ] **Step 5: E2E** `tests/e2e/list.spec.ts` (with `ANILIST_MOCK=1`): sign up + onboarding → search "frieren" → open result → "Add to list" → go to `/list` → tab Plan to watch shows it → click +1 → shows `1 / 28` and moves to Watching tab → set score 9.5 → reload → progress `1 / 28` and score `9.5` persist. Run `npm run test:e2e -- --trace off` → PASS.
- [ ] **Step 6: Commit** `feat(ui): search, anime page and quick-update list`.

### Task 9: Deploy & README

**Files:**
- Modify: `README.md`, `.env.example`

- [ ] **Step 1:** README: what it is, screenshot, stack and why (Neon + Better Auth + Drizzle, cache-first AniList), architecture paragraph (services + thin actions), local setup, how tests work (PGlite, AniList fixtures), env vars, roadmap.
- [ ] **Step 2 (needs the user):** create Neon project (prod branch + `dev` branch for e2e), Google OAuth client (redirect `https://<domain>/api/auth/callback/google`), Vercel project linked to the GitHub repo with env vars; run `npm run db:migrate` against prod.
- [ ] **Step 3: Verify:** production URL — sign up, search an anime not yet in DB (live AniList), add, +1, score, reload persists; `curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/sync-season` returns `{ upserted: n }` with n > 0.
- [ ] **Step 4: Commit** `docs: readme and deployment guide`.
