# Plan 2 — Import from MyAnimeList and AniList

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in user brings their whole anime list over from MyAnimeList (by username or export file) or AniList (by username) in one click, in the background, without duplicates and without losing progress they already have here; the catalog is preloaded from AniList so imports and search rarely need it.

**Architecture:** Each source is turned into one normalized `ImportedEntry[]` shape (`src/server/import/normalize.ts`), resolved to catalog anime and merged with a single atomic SQL statement per entry (`src/server/import/merge.ts`). The long-running work runs as Vercel Workflow runs (`src/workflows/*`): import, catalog preload and season sync. Every AniList call made by a workflow first takes a slot from one project-wide `experimental_rateLimit` key, so all background work together stays under 20 requests a minute and search and anime pages keep the rest. An `import_jobs` table holds each import's state, which the `/import` page polls.

**Tech Stack:** as Plan 1, plus `workflow` 5.x (with `withWorkflow` from `workflow/next`), `@workflow/vitest` (same major) for workflow integration tests, `fast-xml-parser` for the MAL export.

**Spec:** `docs/superpowers/specs/2026-12-21-import-design.md` (Spanish; binding). General design: `docs/superpowers/specs/2026-12-17-anime-list-design.md`. Plan 1: `docs/superpowers/plans/2026-12-17-plan-1-foundation.md`.

## Global Constraints

- UI copy in **English**; product name only through `APP_NAME`.
- Sources, in priority order: **MAL by username** (API v2, header `X-MAL-CLIENT-ID`, public lists only), **MAL export XML** (plain or gzipped), **AniList by username** (GraphQL, public lists only).
- **Everything is imported, including adult titles.** Search keeps hiding them (`isAdult: false` stays on search and season queries only).
- **Merge rule, "most advanced wins":** new show → created from the import; existing show → the import advances only if its status is `completed` and the local one is not, or its progress is greater; then its progress and status are taken (reaching the last known episode means `completed`). Score and start/finish dates are kept locally and only filled when empty.
- **An import never invents dates**: it never writes today's date; it only copies complete source dates (year, month and day) into empty fields.
- Conversions: MAL `watching|completed|on_hold|dropped|plan_to_watch` and XML `Watching|Completed|On-Hold|Dropped|Plan to Watch` → `watching|completed|paused|dropped|planning`; AniList `CURRENT|COMPLETED|PAUSED|DROPPED|PLANNING` → same; MAL rewatching (`is_rewatching`, `my_rewatching = 1`) and AniList `REPEATING` → `completed`. MAL score integer 1–10, `0` = none → ×10. AniList score requested as `POINT_10_DECIMAL`, `0` = none, else rounded to the nearest 0.5, clamped to 1–10, → ×10. Dates that are incomplete or `0000-00-00` → `null`.
- One active import (`pending` or `running`) per user. An active job whose `updatedAt` is older than **30 minutes** counts as interrupted: it is marked `error` / `interrupted` and a new import may start.
- Background AniList budget: every AniList call from a workflow is preceded by `experimental_rateLimit({ key: "anilist", limit: 20, period: "1m", burst: 5 })`, with these exact settings everywhere (Workflow requires one setting per key). Search and anime pages do **not** use the key and keep Plan 1 behaviour (no retries, local fallback).
- Without `MAL_CLIENT_ID` the "MyAnimeList username" option is not offered; XML and AniList still work.
- Export file limit: **4 MB** uploaded, **40 MB** after decompression.
- Writes stay scoped by `(userId, animeId)`; every action and route checks the Better Auth session.
- New env vars: `MAL_CLIENT_ID` (optional), `MAL_MOCK` (`1` serves MAL fixtures, like `ANILIST_MOCK`).

## Review Focus

1. **The same show twice in one source** (AniList custom lists repeat entries; two MAL ids can map to one AniList show): one list entry, counted once in the summary. → test in Task 2 and Task 7.
2. **Very large lists** (5,000+ entries): every page or chunk is fetched, and the run stays within Workflow's per-run limits because work is bundled per step. → tests in Task 1, Task 3 and Task 7.
3. **Hostile or wrong files** (a DOCTYPE with entities, a gzip bomb, a manga export, random XML, an empty file): rejected as `invalid_file` before any job starts, nothing crashes. → tests in Task 2 and Task 9.
4. **The user taps +1 while their import merges the same show**: neither change is lost. → test in Task 4.
5. **A run dies halfway** (deploy, crash, unexpected error): the job does not stay `running` forever and the user can import again. → tests in Task 5 and Task 7.

---

## File Structure

```
src/
  server/anilist/{client,queries,fixture-client}.ts   # + user lists, MAL-id lookup, catalog year pages
  server/mal/client.ts, server/mal/fixture-client.ts  # MAL API v2 user list
  server/import/normalize.ts                          # ImportedEntry + converters for the 3 sources
  server/import/merge.ts                              # mergeImportedEntry (atomic SQL)
  server/import/jobs.ts                               # import_jobs service
  server/catalog/season.ts                            # syncSeasonPage replaces syncSeason
  db/schema/imports.ts                                # import_jobs table
  workflows/anilist-budget.ts                         # rate key + error → RetryableError
  workflows/season.ts, workflows/catalog.ts, workflows/import.ts
  app/api/cron/sync-season/route.ts                   # now starts a workflow
  app/api/cron/sync-catalog/route.ts
  app/api/imports/latest/route.ts                     # polled by /import
  app/import/{page.tsx,actions.ts}, components/import/ImportForm.tsx, ImportStatus.tsx
tests/
  anilist/, mal/, import/ (unit), import/*.integration.test.ts, catalog/*.integration.test.ts
  import/fixtures/ (mal-animelist-page1.json, mal-animelist-page2.json, mal-export.xml, anilist-user-list.json)
vitest.integration.config.ts
```

---

### Task 1: AniList client — user lists, MAL-id lookup and catalog pages

**Files:**
- Modify: `src/server/anilist/client.ts`, `src/server/anilist/queries.ts`, `src/server/anilist/fixture-client.ts`
- Create: `tests/import/fixtures/anilist-user-list.json`
- Test: `tests/anilist/client.test.ts`

**Interfaces:**
- Consumes: Plan 1 `AniListClient`, `AniListMedia`, `MEDIA_FIELDS`, `createHttpAniListClient`, `getAniListClient`.
- Produces:
  - `interface AniListListEntry { status: "CURRENT" | "COMPLETED" | "PAUSED" | "DROPPED" | "PLANNING" | "REPEATING"; progress: number; score: number; startedAt: FuzzyDate; completedAt: FuzzyDate; media: AniListMedia }`, `type FuzzyDate = { year: number | null; month: number | null; day: number | null }`
  - `AniListClient` gains:
    - `getUserListChunk(username: string, chunk: number): Promise<{ entries: AniListListEntry[]; hasNextChunk: boolean } | null>`: `null` when AniList answers 404 (user missing or list private); `perChunk: 500`; entries of lists with `isCustomList: true` are dropped.
    - `getMediaByMalIds(malIds: number[]): Promise<AniListMedia[]>`: at most 50 ids per call, `type: ANIME`, **no** `isAdult` filter.
    - `getCatalogPage(year: number, page: number): Promise<SeasonPage>`: `startDate_greater: (year - 1) * 10000 + 1231`, `startDate_lesser: (year + 1) * 10000`, `sort: ID`, 50 per page, no `isAdult` filter.
  - `class AniListRateLimitedError extends AniListUnavailableError { retryAfterMs: number }`: thrown when a 429 remains after `maxRetries`.
  - Fixture client: user `fixture_user` returns `tests/import/fixtures/anilist-user-list.json` in one chunk; any other user returns `null`. `getMediaByMalIds` and `getCatalogPage` serve the existing media fixtures (Frieren: MAL 52991, Fall 2023; One Piece: MAL 21, 1999).

- [ ] **Step 1: Create the fixture**

`anilist-user-list.json` has shape `{ entries: AniListListEntry[] }` and holds, using the existing media fixtures as `media`:
  - Frieren: `COMPLETED`, progress 28, score 9.3, startedAt 2023-10-01, completedAt 2024-03-23.
  - One Piece: `CURRENT`, progress 1000, score 0, dates `{null, null, null}`.

- [ ] **Step 2: Write the failing tests** in `tests/anilist/client.test.ts` (fake `fetch`, as in Plan 1):
  - `"getUserListChunk drops custom lists and returns entries with media"`: a response with lists `[{ isCustomList: false, entries: [A] }, { isCustomList: true, entries: [A] }]` yields `entries.length === 1`; `hasNextChunk` is passed through; the request variables are `{ userName: "x", chunk: 2, perChunk: 500 }` and the query requests `score(format: POINT_10_DECIMAL)`.
  - `"getUserListChunk returns null on 404"`.
  - `"getMediaByMalIds sends the ids and does not filter adult titles"`: the variables include `{ idMal_in: [1, 2] }`; the query contains no `isAdult`.
  - `"getCatalogPage filters by release year"`: for `(2023, 3)`, variables `{ startDateGreater: 20221231, startDateLesser: 20240000, page: 3 }`.
  - `"a 429 left after maxRetries throws AniListRateLimitedError with the wait"`: `Retry-After: 7` and `maxRetries: 0` → rejects with `AniListRateLimitedError` and `retryAfterMs === 7000`, still `instanceof AniListUnavailableError`.
  - `"the fixture client serves fixture_user and nothing else"`: with `ANILIST_MOCK=1`, `getUserListChunk("fixture_user", 1)` has 2 entries and `hasNextChunk: false`; `getUserListChunk("someone", 1)` is `null`; `getMediaByMalIds([52991, 1])` returns only Frieren.

- [ ] **Step 3: Run** `npm test -- tests/anilist`. Expected: FAIL (methods missing).
- [ ] **Step 4: Implement** the three queries in `queries.ts` (reusing `MEDIA_FIELDS`), the three methods, and `AniListRateLimitedError`. Year boundaries use AniList's fuzzy-date integers exactly as in the Interfaces.
- [ ] **Step 5: Run** `npm test`. Expected: PASS (all earlier tests too).
- [ ] **Step 6: Commit** `feat(anilist): user lists, MAL id lookup and catalog year pages`.

### Task 2: Normalized entries for the three sources

**Files:**
- Create: `src/server/import/normalize.ts`, `tests/import/normalize.test.ts`, `tests/import/fixtures/mal-animelist-page1.json`, `tests/import/fixtures/mal-animelist-page2.json`, `tests/import/fixtures/mal-export.xml`
- Modify: `package.json` (add `fast-xml-parser`)

**Interfaces:**
- Consumes: `ListStatus` (`@/db/schema`), `AniListListEntry` (Task 1).
- Produces:
  - `interface ImportedEntry { malId: number | null; anilistId: number | null; title: string; status: ListStatus; progress: number; scoreX10: number | null; startedAt: string | null; finishedAt: string | null }`. Dates are `YYYY-MM-DD`.
  - `interface MalApiListItem { node: { id: number; title: string }; list_status: { status: string; score: number; num_episodes_watched: number; is_rewatching: boolean; start_date?: string; finish_date?: string } }`
  - `fromAniList(entry: AniListListEntry): ImportedEntry`
  - `fromMalApi(item: MalApiListItem): ImportedEntry`
  - `parseMalExport(file: Uint8Array): ImportedEntry[]`: accepts plain XML or gzip (magic bytes `1f 8b`); throws `InvalidImportFileError` with `reason: "not_mal_export" | "manga_export" | "too_large" | "empty"`.
  - `dedupeEntries(entries: ImportedEntry[]): ImportedEntry[]`: one entry per `anilistId` (else per `malId`), keeping the most advanced one by the merge rule (`completed` first, then higher progress).
  - `MAX_EXPORT_BYTES = 4 * 1024 * 1024`, `MAX_EXPORT_UNZIPPED_BYTES = 40 * 1024 * 1024`.

- [ ] **Step 1: Create the fixtures**
  - `mal-animelist-page1.json` and `page2.json` follow the MAL API v2 `GET /v2/users/{name}/animelist?fields=list_status` shape (`{ data: MalApiListItem[], paging: { next?: string } }`); page 1 has `paging.next`, page 2 doesn't. Together they hold: Frieren 52991 `completed`, score 9, watched 28, start `2023-10-01`, finish `2024-03`; One Piece 21 `watching`, score 0, watched 1000; MAL id 99999999 `plan_to_watch` (not on AniList); 205 `completed`, `is_rewatching: true`, watched 3.
  - `mal-export.xml` follows MAL's export: `<myanimelist><myinfo><user_export_type>1</user_export_type></myinfo><anime>…</anime></myanimelist>`, with `series_animedb_id`, `series_title` (CDATA), `my_watched_episodes`, `my_start_date`, `my_finish_date`, `my_score`, `my_status`, `my_rewatching`. It holds the same four shows, with `my_start_date` `0000-00-00` for One Piece. Re-record both fixtures from real data in Task 10 if they differ.

- [ ] **Step 2: Write the failing tests** in `tests/import/normalize.test.ts`:
  - `fromMalApi`: Frieren → `{ malId: 52991, anilistId: null, status: "completed", progress: 28, scoreX10: 90, startedAt: "2023-10-01", finishedAt: null }` (`2024-03` is incomplete); score 0 → `null`; `is_rewatching` → `"completed"`; `on_hold` → `"paused"`; `plan_to_watch` → `"planning"`.
  - `fromAniList`: score 9.3 → 95, 7.2 → 70, 0.3 → 10, 0 → `null`; `REPEATING` → `"completed"`; `PLANNING` → `"planning"`; `{2024, 3, null}` → `null`; `{2024, 3, 23}` → `"2024-03-23"`; `anilistId` and `malId` are taken from `media`.
  - `parseMalExport`: the fixture → 4 entries, One Piece `startedAt: null`; the gzipped fixture (`gzipSync`) gives the same result; `user_export_type` 2 → `manga_export`; `<foo/>` → `not_mal_export`; an empty file → `empty`; a 5 MB buffer → `too_large`; a gzip that inflates past 40 MB → `too_large`; a file with `<!DOCTYPE x [<!ENTITY e "boom">]>` and `&e;` in a title → either rejected as `not_mal_export` or parsed with the entity left unexpanded (title does not contain `boom`).
  - `dedupeEntries`: the same `anilistId` twice, progress 3 and 10 → one entry with progress 10; `completed` with progress 5 beats `watching` with progress 10.

- [ ] **Step 3: Run** `npm test -- tests/import`. Expected: FAIL.
- [ ] **Step 4: Implement** `normalize.ts`. Use `fast-xml-parser` with entity processing and DOCTYPE handling off. Decompress with `zlib.gunzipSync(buf, { maxOutputLength: MAX_EXPORT_UNZIPPED_BYTES })`. A complete date is `^\d{4}-\d{2}-\d{2}$`, is not `0000-00-00`, and is a real calendar date.
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(import): normalize MAL, MAL export and AniList entries`.

### Task 3: MyAnimeList API client

**Files:**
- Create: `src/server/mal/client.ts`, `src/server/mal/fixture-client.ts`, `tests/mal/client.test.ts`
- Modify: `src/lib/config.ts` (env schema: `MAL_CLIENT_ID` optional, `MAL_MOCK` optional), `.env.example`

**Interfaces:**
- Consumes: `MalApiListItem` (Task 2).
- Produces:
  - `interface MalClient { getUserList(username: string): Promise<MalApiListItem[]> }`: follows `paging.next` until it is absent; requests `limit=1000&nsfw=true&fields=list_status`; times out each request after 10 s.
  - Errors: `MalUserNotFoundError` (404), `MalListPrivateError` (401 or 403), `MalUnavailableError` (network, timeout, 5xx, 429, non-JSON).
  - `createHttpMalClient(opts: { clientId: string; fetch?: typeof fetch; timeoutMs?: number }): MalClient`
  - `getMalClient(): MalClient | null`: the fixture client when `MAL_MOCK=1`; the HTTP client when `MAL_CLIENT_ID` is set; otherwise `null` (the option is not offered).
  - Fixture client: `fixture_user` → both MAL fixture pages concatenated; `private_user` → `MalListPrivateError`; anyone else → `MalUserNotFoundError`.

- [ ] **Step 1: Write the failing tests** (fake `fetch`):
  - `"sends the client id and follows paging.next"`: two pages → 4 items; the first URL is `https://api.myanimelist.net/v2/users/fixture_user/animelist?fields=list_status&limit=1000&nsfw=true`; the header `X-MAL-CLIENT-ID` equals the configured id; the second request goes to `paging.next`.
  - `"404 → MalUserNotFoundError, 403 → MalListPrivateError, 500 and timeouts → MalUnavailableError"`.
  - `"usernames are URL-encoded"`: `"a/b"` → the path contains `a%2Fb`.
  - `"getMalClient is null without MAL_CLIENT_ID and MAL_MOCK"`.
- [ ] **Step 2: Run** `npm test -- tests/mal`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(mal): MyAnimeList API v2 user list client`.

### Task 4: Merge an imported entry ("most advanced wins")

**Files:**
- Create: `src/server/import/merge.ts`, `tests/import/merge.test.ts`, `tests/import/merge-concurrency.test.ts`

**Interfaces:**
- Consumes: `ImportedEntry` (Task 2), `listEntries`, `Db`; test helpers `createRealTestDb`, `addUser`, `addAnime` (Plan 1).
- Produces: `type MergeOutcome = "added" | "updated" | "unchanged"`; `mergeImportedEntry(db: Db, userId: string, anime: { id: number; episodes: number | null }, entry: ImportedEntry): Promise<MergeOutcome>`.

- [ ] **Step 1: Write the failing tests** in `tests/import/merge.test.ts` (PGlite; frozen clock at `2026-12-21`):
  - New show, `completed`, progress 3, 12 episodes → `added`; stored progress 12, status `completed`, `finishedAt` from the entry (`null` if the entry has none, **never** `2026-12-21`).
  - New show, `watching`, progress 50, 12 episodes → progress 12, `completed`, `finishedAt: null`.
  - Local progress 15 watching, import progress 10 watching → `unchanged`; the row is unchanged, including `updatedAt`.
  - Local 10 watching, import 20 watching (24 episodes) → `updated`, progress 20.
  - Local 10 watching, import 15 dropped → `updated`, status `dropped`, progress 15.
  - Local 5 watching, import `completed` with progress 3 on a show with unknown episodes → `updated`, status `completed`, progress 5 (local progress is not lowered).
  - Local score 80, import score 95 → score stays 80; local score null → 95.
  - Local `startedAt` set and `finishedAt` null, import with both → `startedAt` kept, `finishedAt` filled.
  - The same entry merged twice → `added`, then `unchanged`.
  - Another user's entry on the same anime is never touched.
- [ ] **Step 2: Write the failing concurrency test** in `tests/import/merge-concurrency.test.ts` (`describe.skipIf(!TEST_DATABASE_URL)`, real Postgres): local progress 10 of 24; `Promise.all([incrementProgress(db, "a", id), mergeImportedEntry(db, "a", anime, { …, status: "watching", progress: 11 })])` → final progress is 11 or 12 and **never** lower than 11. Run it 20 times in a loop.
- [ ] **Step 3: Run** `npm test -- tests/import`. Expected: FAIL.
- [ ] **Step 4: Implement** a single `INSERT … ON CONFLICT (user_id, anime_id) DO UPDATE … WHERE <changes> RETURNING (xmax = 0) AS inserted`. With `p = least(entry.progress, episodes)`, or `p = episodes` when the entry is `completed` and `episodes` is known:
  - `advances = (entry.status = 'completed' AND list_entries.status <> 'completed') OR p > list_entries.progress`
  - `progress = CASE WHEN advances THEN greatest(p, list_entries.progress) ELSE list_entries.progress END`
  - `status = CASE WHEN advances THEN (CASE WHEN episodes IS NOT NULL AND greatest(p, progress) >= episodes THEN 'completed' ELSE entry.status END) ELSE list_entries.status END`
  - `score_x10`, `started_at`, `finished_at` use `COALESCE(local, imported)`; set `updated_at = now()`.
  - The `WHERE` clause is true only when `advances`, or when a null local score or date gets a value.
  - The outcome is `inserted` → added, a returned row → updated, no row → unchanged.
- [ ] **Step 5: Run** `TEST_DATABASE_URL=… npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(import): atomic merge where the most advanced entry wins`.

### Task 5: `import_jobs` table and service

**Files:**
- Create: `src/db/schema/imports.ts`, `src/server/import/jobs.ts`, `tests/import/jobs.test.ts`, migration via `npm run db:generate`
- Modify: `src/db/schema/index.ts`

**Interfaces:**
- Consumes: `ImportedEntry`.
- Produces:
  - pg enums `import_source` (`mal`, `mal_xml`, `anilist`) and `import_status` (`pending`, `running`, `done`, `error`). Table `import_jobs` columns:

    | Column | Type / default |
    | --- | --- |
    | `id` | uuid pk, `defaultRandom()` |
    | `userId` | → `user.id`, cascade |
    | `source`, `status` | the two enums above |
    | `externalUsername` | text |
    | `payload` | jsonb `ImportedEntry[]`, XML only |
    | `runId` | text |
    | `total` | int |
    | `processed`, `added`, `updated`, `unchanged` | int, default 0 |
    | `skipped` | jsonb `SkippedEntry[]`, default `[]` |
    | `errorCode` | text |
    | `createdAt`, `updatedAt`, `finishedAt` | timestamps |

    Plus a partial unique index on `userId` `WHERE status IN ('pending','running')`.
  - Types: `type ImportSource`, `type ImportJob` (row without `payload`), `interface SkippedEntry { ref: string; title: string; reason: "not_on_anilist" | "failed" }`, `type ImportErrorCode = "user_not_found" | "list_private" | "source_unavailable" | "interrupted" | "unexpected"`.
  - Functions:
    - `createImportJob(db, userId, input: { source: ImportSource; externalUsername?: string; payload?: ImportedEntry[] }): Promise<{ ok: true; job: ImportJob } | { ok: false; reason: "already_running"; job: ImportJob }>`: first marks a stale active job (`updatedAt` older than 30 min) as `error` / `interrupted`.
    - `getLatestImport(db, userId): Promise<ImportJob | null>`
    - `getImportPayload(db, jobId): Promise<ImportedEntry[]>`
    - `markRunning(db, jobId, runId)`
    - `setTotal(db, jobId, total)`
    - `recordProgress(db, jobId, delta: { processed: number; added: number; updated: number; unchanged: number; skipped: SkippedEntry[] })`: one atomic `UPDATE` with column increments and jsonb concatenation; bumps `updatedAt`.
    - `finishImport(db, jobId)` → `done`; it also clears `payload`.
    - `failImport(db, jobId, code: ImportErrorCode)` → `error`; it also clears `payload`.

- [ ] **Step 1: Write the failing tests** (PGlite):
  - `"one active import per user"`: a second `createImportJob` → `already_running` with the first job; another user can import at the same time.
  - `"a job idle for over 30 minutes is interrupted"`: set the active job's `updatedAt` 31 minutes back → a new job is created, and the old one is `error` / `interrupted`.
  - `"recordProgress adds up"`: two calls → summed counters and both skipped lists, in order.
  - `"finish and fail end the job, clear the payload and free the slot"`.
  - `"getLatestImport returns the newest job without the payload"`.
- [ ] **Step 2: Run** → FAIL. **Step 3:** Implement the schema, run `npm run db:generate` (one new migration), then the service. **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(import): import jobs table and service`.

### Task 6: Workflow setup, the shared AniList budget, and season sync as a workflow

**Files:**
- Modify: `package.json` (`workflow` 5.x, dev `@workflow/vitest` at the same major; script `"test:integration": "vitest run --config vitest.integration.config.ts"`), `next.config.ts` (wrap with `withWorkflow`), `vitest.config.ts` (exclude `tests/**/*.integration.test.ts`), `.gitignore` (the local world's data directory), `.github/workflows/ci.yml` (run `npm run test:integration` after `npm test`), `src/server/catalog/season.ts`, `src/app/api/cron/sync-season/route.ts`, `tests/catalog/season.test.ts`, `tests/helpers/real-postgres.ts` (`createRealTestDb` also returns the database `url`, so integration tests can point `DATABASE_URL` at it before `start`)
- Create: `vitest.integration.config.ts` (`workflow()` plugin, include `tests/**/*.integration.test.ts`, `testTimeout: 120_000`), `src/workflows/anilist-budget.ts`, `src/workflows/season.ts`, `tests/workflows/anilist-budget.test.ts`, `tests/catalog/season.integration.test.ts`

**Interfaces:**
- Consumes: `getAniListClient`, `AniListRateLimitedError`, `AniListUnavailableError`, `upsertAnime`, `mapMedia`, `currentSeason`.
- Produces:
  - `ANILIST_BUDGET = { key: "anilist", limit: 20, period: "1m", burst: 5 } as const`
  - `async function waitForAniListSlot(): Promise<void>`: workflow-level; calls `experimental_rateLimit(ANILIST_BUDGET)`.
  - `async function withAniList<T>(call: (client: AniListClient) => Promise<T>): Promise<T>`: used inside steps; passes `getAniListClient({ maxRetries: 0, timeoutMs: 10_000 })`. It converts `AniListRateLimitedError` into `RetryableError` with `retryAfter: retryAfterMs`, and rethrows other errors so the step's default retries apply.
  - `syncSeasonPage(db, client, season, year, page): Promise<{ upserted: number; hasNextPage: boolean }>` replaces `syncSeason`.
  - `seasonSyncWorkflow(season: Season, year: number): Promise<{ upserted: number }>`: at most 10 pages; `waitForAniListSlot()` before each page's step.
  - `GET /api/cron/sync-season`: same `CRON_SECRET` check; starts `seasonSyncWorkflow` with `currentSeason(new Date())` and answers `202 { runId }`.

- [ ] **Step 1: Write the failing tests**
  - `tests/workflows/anilist-budget.test.ts`: `withAniList` turns `new AniListRateLimitedError(…, 7000)` into a `RetryableError` whose `retryAfter` is 7000 ms; it rethrows `AniListUnavailableError` unchanged; it returns the call's value.
  - `tests/catalog/season.test.ts`: replace the `syncSeason` tests with `syncSeasonPage` tests (one page stored, `hasNextPage` passed through). The route tests keep their 401 cases. `"syncs the current season"` becomes `"starts the season sync"`: with `vi.mock("workflow/api")`, it expects `start` called with `["FALL", 2023]` on 2023-10-15 and a 202 with `runId`.
  - `tests/catalog/season.integration.test.ts` (`describe.skipIf(!TEST_DATABASE_URL)`; it sets `DATABASE_URL` to a `createRealTestDb` database and `ANILIST_MOCK=1` before `start`): `start(seasonSyncWorkflow, ["FALL", 2023])` → `returnValue` `{ upserted: 1 }`, and Frieren is in the database.
- [ ] **Step 2: Run** `npm test` and `npm run test:integration`. Expected: FAIL.
- [ ] **Step 3: Implement.** Read `node_modules/workflow/docs/getting-started/next.mdx`, `foundations/rate-limits.mdx` and `testing/index.mdx` first. Keep all database and HTTP work inside `"use step"` functions. The proxy matcher already leaves `/.well-known/workflow/` alone; keep it that way.
- [ ] **Step 4: Run** `npm test`, `npm run test:integration`, `npm run build`. Expected: PASS and a successful build.
- [ ] **Step 5: Commit** `feat(workflow): workflow setup, shared AniList budget and durable season sync`.

### Task 7: Import workflow

**Files:**
- Create: `src/workflows/import.ts`, `tests/import/workflow.integration.test.ts`, `tests/import/steps.test.ts`

**Interfaces:**
- Consumes: Tasks 1–6 (`getMalClient`, `fromMalApi`, `fromAniList`, `dedupeEntries`, `mergeImportedEntry`, the jobs service, `waitForAniListSlot`, `withAniList`, `upsertAnime`, `mapMedia`).
- Produces:
  - `importWorkflow(jobId: string): Promise<void>`
  - Exported steps, also unit-tested directly:
    - `resolveMalIds(malIds: number[]): Promise<Record<number, { id: number; episodes: number | null }>>`: local catalog lookup by `mal_id`.
    - `fetchAndStoreByMalIds(malIds: number[]): Promise<Record<number, { id: number; episodes: number | null }>>`: at most 50; calls `getMediaByMalIds` and upserts.
    - `mergeBatch(jobId: string, userId: string, items: { anime: { id: number; episodes: number | null } | null; entry: ImportedEntry }[]): Promise<void>`: merges each item. A `null` anime is skipped as `not_on_anilist`; a merge that throws is skipped as `failed`. It ends with one `recordProgress`.

- [ ] **Step 1: Write the failing integration tests** (`describe.skipIf(!TEST_DATABASE_URL)`; real database, `ANILIST_MOCK=1`, `MAL_MOCK=1`; a user `u1` with a profile):
  - `"imports an AniList list"`: job `anilist` / `fixture_user` → `done`, `added: 2`, `total: 2`; Frieren is `completed` 28/28 with score 95 and dates 2023-10-01 / 2024-03-23; One Piece is `watching` at 1000.
  - `"imports a MAL list through MAL ids"`: job `mal` / `fixture_user` → `done`; `added` counts the shows found; MAL 99999999 is in `skipped` with `not_on_anilist`; nothing has `finishedAt` equal to today.
  - `"imports a MAL export from the job payload"`: job `mal_xml` with `payload: parseMalExport(fixture)` → `done`; the payload is cleared.
  - `"reimporting changes nothing"`: the same AniList job twice → the second has `added: 0, updated: 0, unchanged: 2`.
  - `"keeps local progress that is further along"`: local One Piece at 1100 → after import it is still 1100 and counted as `unchanged`.
  - `"unknown user ends the job with user_not_found"` (AniList `someone`, MAL `nobody`); `"private MAL list ends with list_private"` (`private_user`).
  - `"an unexpected failure ends the job as error, never running"`: a job whose user was deleted between creation and run → status `error` (`unexpected`).
- [ ] **Step 2: Write the failing step tests** in `tests/import/steps.test.ts` (PGlite via `setDb`; steps are plain functions without the compiler): `mergeBatch` with one `null` anime and one valid → `recordProgress` totals `{ processed: 2, added: 1, skipped: [{ reason: "not_on_anilist" }] }`; `resolveMalIds` maps only catalogued ids.
- [ ] **Step 3: Run** both suites → FAIL.
- [ ] **Step 4: Implement** `importWorkflow`. The orchestration is this plan's decision; keep every database and HTTP call inside a step:

```
load job (step) → markRunning
try:
  anilist:  for chunk = 1.. : waitForAniListSlot(); step fetchChunk+upsert media → items; mergeBatch in slices of 100; stop when !hasNextChunk; setTotal when known
  mal:      step fetch whole MAL list → fromMalApi → dedupe
  mal_xml:  step getImportPayload → dedupe
  mal*:     setTotal; resolveMalIds in slices of 500; for missing ids in slices of 50: waitForAniListSlot(); fetchAndStoreByMalIds
            → map entries to anime (dedupe again by anilistId) → mergeBatch in slices of 100
  finishImport
catch: map MalUserNotFoundError / null AniList list → user_not_found, MalListPrivateError → list_private,
       AniList/MAL unavailable after retries → source_unavailable, anything else → unexpected; failImport (step)
```

  Steps that throw definitive errors (not found or private) throw `FatalError`, so they are not retried.
- [ ] **Step 5: Run** `npm test` and `npm run test:integration`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(import): durable import workflow for MAL, MAL export and AniList`.

### Task 8: Catalog preload workflow and schedules

**Files:**
- Create: `src/workflows/catalog.ts`, `src/app/api/cron/sync-catalog/route.ts`, `tests/catalog/catalog-sync.test.ts`, `tests/catalog/catalog-sync.integration.test.ts`
- Modify: `vercel.json`

**Interfaces:**
- Consumes: `getCatalogPage`, `waitForAniListSlot`, `withAniList`, `upsertAnime`, `mapMedia`.
- Produces:
  - `FIRST_ANIME_YEAR = 1917`
  - `catalogYears(scope: "recent" | "full", now: Date): number[]`: recent is `[Y-1, Y, Y+1]`; full is `1917 … Y+2`, both with Y in UTC.
  - `syncCatalogPage(year: number, page: number): Promise<{ upserted: number; hasNextPage: boolean }>` (step).
  - `catalogYearWorkflow(year: number): Promise<number>`: pages until `!hasNextPage`, at most 100; `waitForAniListSlot()` before each page.
  - `catalogSyncWorkflow(scope: "recent" | "full"): Promise<{ years: number; upserted: number; failedYears: number[] }>`: runs one child `catalogYearWorkflow` per year, one after another (`start` and then `await child.returnValue`). A year whose child fails goes into `failedYears`, and the sync moves on.
  - `GET /api/cron/sync-catalog?scope=recent|full`: `CRON_SECRET` check as in the season route; scope defaults to `recent`; answers `202 { runId }`; anything else in `scope` gets `400`.
  - `vercel.json` schedules:
    - `"sync-catalog-recent": { "schedule": "37 3 * * 1", "path": "/api/cron/sync-catalog?scope=recent", "requestMethod": "GET" }`
    - `"sync-catalog-full": { "schedule": "47 2 1 * *", "path": "/api/cron/sync-catalog?scope=full", "requestMethod": "GET" }`

- [ ] **Step 1: Write the failing tests**
  - Unit: `catalogYears("recent", 2026-12-21)` → `[2025, 2026, 2027]`; `"full"` starts at 1917 and ends at 2028. The route answers 401 without the secret, 400 for `scope=all`, and 202 with `start` called with `["full"]` (mocking `workflow/api`).
  - Integration (real database, `ANILIST_MOCK=1`): `catalogYearWorkflow(2023)` stores Frieren; running it twice still leaves one row; `catalogSyncWorkflow("recent")` on a mocked date returns `failedYears: []`.
- [ ] **Step 2: Run** → FAIL. **Step 3:** Implement. **Step 4: Run** `npm test`, `npm run test:integration` → PASS.
- [ ] **Step 5: Commit** `feat(catalog): preload the AniList catalog year by year`.

### Task 9: Import page

**Files:**
- Create: `src/app/import/page.tsx`, `src/app/import/actions.ts`, `src/app/api/imports/latest/route.ts`, `src/components/import/ImportForm.tsx`, `src/components/import/ImportStatus.tsx`, `tests/import/actions.test.ts`, `tests/e2e/import.spec.ts`
- Modify: `src/app/layout.tsx` (header link "Import"), `src/app/list/page.tsx` (empty state links to `/import`: "Import your list from MyAnimeList or AniList"), `src/proxy.ts` (matcher adds `/import`), `next.config.ts` (`experimental.serverActions.bodySizeLimit: "4.5mb"`), `playwright.config.ts` (webServer env `MAL_MOCK=1`)

**Interfaces:**
- Consumes: the jobs service, `parseMalExport`, `InvalidImportFileError`, `getMalClient`, `importWorkflow`, `start` from `workflow/api`.
- Produces:
  - `startImportAction(_prev: StartImportState, form: FormData): Promise<StartImportState>` with `type StartImportState = null | { ok: true } | { ok: false; error: "unauthorized" | "invalid_username" | "invalid_file" | "file_too_large" | "already_running" | "mal_not_configured" | "unexpected" }`.
    - Form fields: `source` plus `username`, or `file`.
    - Usernames must match `^[A-Za-z0-9_-]{2,20}$`.
    - XML is parsed in the action, before the job is created.
    - It calls `start(importWorkflow, [job.id])` and then `markRunning`.
    - If `start` throws, the job is failed (`unexpected`).
  - `GET /api/imports/latest`: 401 without a session; otherwise `{ job: ImportJob | null }`.
  - The page polls every 2 s while the job is `pending` or `running`.
  - Copy (exact):
    - Title "Import your list"; tabs "MyAnimeList", "MAL export file", "AniList"; button "Import".
    - Progress: "Importing from {source}… {processed} / {total}", or "{processed} so far" while the total is unknown.
    - Done: "{added} added · {updated} updated · {unchanged} unchanged · {skipped} skipped", with a "Show skipped" toggle listing title and reason ("Not on AniList", "Couldn't import").
    - Errors:

      | Code | Message |
      | --- | --- |
      | `user_not_found` | "We couldn't find that user." |
      | `list_private` | "That list is private. On MyAnimeList you can export it and upload the file instead." |
      | `source_unavailable` | "The service didn't answer. Try again in a few minutes." |
      | `interrupted`, `unexpected` | "The import stopped unexpectedly. You can run it again." |
      | `invalid_file` | "That isn't a MyAnimeList anime export." |
      | `file_too_large` | "That file is too big (max 4 MB)." |
      | `already_running` | "An import is already running." |

    - The MyAnimeList tab is hidden when `getMalClient()` is `null`.

- [ ] **Step 1: Write the failing unit tests** (`tests/import/actions.test.ts`; mock the session like Plan 1's `tests/list/actions.test.ts` and mock `workflow/api`): signed out → `unauthorized` and no job; username `"a b"` → `invalid_username`; manga export → `invalid_file` and no job; a second import while one is active → `already_running`; MAL without `MAL_CLIENT_ID`/`MAL_MOCK` → `mal_not_configured`; a valid AniList username → `{ ok: true }`, `start` called with the job id, and the job `running`; `start` throwing → the job is `error`.
- [ ] **Step 2: Write the failing e2e** (`tests/e2e/import.spec.ts`, using the random-IP sign-up helper from `list.spec.ts`):
  1. Sign up, then go to `/list` and follow "Import your list…".
  2. On the AniList tab, type `fixture_user` and press Import. The summary shows "2 added".
  3. `/list` shows Frieren under Completed and One Piece under Watching.
  4. Import again: "2 unchanged".
  5. On the "MAL export file" tab, upload `tests/import/fixtures/mal-export.xml`: done, with "1 skipped" visible under "Show skipped".
  6. Uploading a text file shows "That isn't a MyAnimeList anime export."
- [ ] **Step 3: Run** → FAIL. **Step 4:** Implement. **Step 5: Run** `npm test`, `npm run test:integration`, `npm run test:e2e`, `npm run lint`, `npm run typecheck` → all PASS.
- [ ] **Step 6: Commit** `feat(ui): import page with progress and summary`.

### Task 10: Deploy and verify

**Files:**
- Modify: `README.md` (import feature, `MAL_CLIENT_ID`, `MAL_MOCK`, `npm run test:integration`, workflow local data directory, catalog preload), `.env.example`

- [ ] **Step 1:** Update the README and `.env.example`, then commit `docs: import and catalog preload`.
- [ ] **Step 2 (needs the user):**
  1. Register an app at `https://myanimelist.net/apiconfig` and add `MAL_CLIENT_ID` to the Vercel project (production).
  2. Merge to `main` and check that the Vercel account is the one that owns the project (`vercel whoami`).
  3. Apply the migration to production over the unpooled URL, as the README says.
- [ ] **Step 3: Seed and verify production:**
  1. Run `vercel schedules invoke sync-catalog-full`, then follow the run (`npx workflow inspect runs --backend vercel`). Expected: `failedYears: []` and the catalog in the tens of thousands of rows.
  2. Import a real public AniList list and a real public MAL list. Expected: `done`, summaries that make sense, and no `finishedAt` equal to the import day unless the source says so.
  3. Re-import the same list. Expected: only `unchanged`.
  4. If the MAL API answers differ from the Task 2 fixtures (field names, private-list status code), re-record the fixtures and fix the code test-first.
