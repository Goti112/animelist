# Animelist

A fast, modern anime list: track episodes with one tap, rate with more nuance than 1–10, and import your list from MyAnimeList or AniList.

![Home with the shows being watched and what friends are up to](docs/screenshot.png)

> Work in progress. The product design is in `docs/superpowers/specs` and the roadmap in `docs/superpowers/plans`.

## What works today

- Sign up with email (or Google, once configured), then pick a username.
- Search anime. Results come from our database first and from AniList when we have too few.
- Add a show, tap **+1** per episode, change its status and score it from 1 to 10 in steps of 0.5. Changes show instantly and roll back with a message if saving fails. Reaching the last episode marks the show completed.
- Import a whole list from MyAnimeList (by username or export file) or AniList (by username). It runs in the background; for shows you already have, whichever progress is further along wins, and your scores and dates are never replaced.
- Every user has a profile at `/u/<username>` with up to 10 favourites, stats and their list; it can be made private, and visitors never see adult shows.
- Follow people, open anyone's followers and following from their profile, see what they start, finish or drop, and compare tastes: a percentage, what you both love, where you disagree and what they loved that you haven't seen.
- A guide to what airs each day of the week in your own time zone, every season as a grid, and every genre.
- Score story, animation, music and characters apart.
- Settings: change username or password, download your list as JSON, delete the account.
- The catalog is copied from AniList in the background: the current season and everything on air daily, recent years weekly and everything monthly.

## Stack, and why

| | |
| --- | --- |
| **Next.js** (App Router, Cache Components) on **Vercel** | One deployable app; Server Actions for writes; free hosting tier. |
| **Postgres on Neon** + **Drizzle** | Real SQL for the rules that matter (an atomic +1, check constraints on scores) with typed queries and versioned migrations. Neon's free tier fits. |
| **Better Auth** | Email and Google sign-in stored in our own database, no per-user pricing. |
| **AniList GraphQL API** | The catalog source. We copy what we show into our database, so pages keep working when AniList is slow, down or rate-limiting (it currently allows about 30 requests a minute). |
| **Vercel Workflow** | Imports and catalog syncs take minutes and must survive restarts and AniList's rate limit. All background work shares one limit of 20 AniList requests a minute, which leaves the rest to people searching. |
| **Vitest** + **PGlite**, **Playwright** | Service tests run against an in-memory Postgres with the real migrations; end-to-end tests drive a production build. |

## Architecture

All business rules live in plain TypeScript services under `src/server/` (`catalog`, `list`, `import`, `profiles`, `social`, `anilist`, `mal`). Each takes a `db` and, for user data, an explicit `userId`, and never mutates a row by its id alone, so every write is scoped to its owner. Server Actions (`src/app/list/actions.ts`) and route handlers are thin: they resolve the session, validate input and call a service. The AniList client is injected into the services, so tests and e2e runs (`ANILIST_MOCK=1`) never touch the network.

Long-running work lives in `src/workflows/`: workflow functions decide the order, and their steps call the same services. Run locally, Workflow keeps its state in `.workflow-data/` (git-ignored, safe to delete); `npx workflow web` shows the runs.

## Local setup

Requires Node 22+ and Docker.

```bash
docker run -d --name animelist-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=animelist \
  -p 127.0.0.1:5433:5432 -v animelist-pgdata:/var/lib/postgresql/data postgres:16
cp .env.example .env   # then fill it in, see below
npm install
npm run db:migrate
npm run dev
```

### Environment variables

| Variable | Needed | What it is |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string. Locally `postgres://postgres:postgres@127.0.0.1:5433/animelist`. On Vercel the Neon integration sets it. |
| `BETTER_AUTH_SECRET` | yes | Random secret for sessions: `openssl rand -base64 32`. |
| `BETTER_AUTH_URL` | yes | The app's public URL, e.g. `http://localhost:3000`. |
| `CRON_SECRET` | yes | Random secret (16+ chars) the schedules send: `openssl rand -hex 24`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Google sign-in. Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google`. |
| `RESEND_API_KEY`, `EMAIL_FROM` | no | Enable "Forgot your password?", by mail through [Resend](https://resend.com). The sender must be on a domain verified there. Without them the link is hidden. |
| `MAL_CLIENT_ID` | no | Enables importing by MyAnimeList username; without it that option is hidden. Register an app at <https://myanimelist.net/apiconfig>. |
| `ANILIST_MOCK` | no | `1` serves recorded AniList data instead of calling the API (used by e2e). |
| `MAL_MOCK` | no | The same for MyAnimeList. |
| `TEST_DATABASE_URL` | no | A Postgres server for the concurrency and workflow tests (see below). |

## Tests

| Script | What it does |
| --- | --- |
| `npm test` | unit and service tests (Vitest + PGlite) |
| `npm run test:integration` | whole workflows (Vitest + Workflow's local runtime + a real Postgres) |
| `npm run test:e2e` | end-to-end tests (Playwright, against a production build) |
| `npm run lint` / `npm run typecheck` | static checks |

### Concurrency and workflow tests

PGlite runs one query at a time. The tests that need real concurrent connections (rapid +1 taps, whole workflows) are skipped unless `TEST_DATABASE_URL` points to a Postgres server; each run creates its own database there and drops it afterwards. CI always runs them.

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/animelist npm test
TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/animelist npm run test:integration
```

### End-to-end tests

They need their own database, because they create users:

```bash
docker exec animelist-postgres psql -U postgres -c 'create database animelist_e2e'
export DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/animelist_e2e
export BETTER_AUTH_SECRET=$(openssl rand -base64 32) BETTER_AUTH_URL=http://localhost:3000 CRON_SECRET=$(openssl rand -hex 24)
npm run db:migrate
npm run test:e2e
```

## Deployment

Vercel project linked to this repository, with Neon added from the Vercel Marketplace (it sets `DATABASE_URL`). Set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (the production URL) and `CRON_SECRET` in the project, and optionally `MAL_CLIENT_ID` and the Google and mail variables. Functions run in Frankfurt (`regions` in `vercel.json`); create the database in the same region. Apply migrations to production **before** deploying code that needs them, over Neon's direct (unpooled) connection:

```bash
vercel env pull .env.production.local --environment production
(set -a && . ./.env.production.local && DATABASE_URL=$DATABASE_URL_UNPOOLED npm run db:migrate)
rm .env.production.local
```

The syncs are declared under `schedules` in `vercel.json` (UTC): the season daily at 04:17, recent years on Mondays at 03:37 and the full catalog on the 1st of each month at 02:47. After the first deployment, fill the catalog right away instead of waiting for the 1st:

```bash
vercel schedules invoke sync-catalog-full
npx workflow inspect runs --backend vercel   # follow it
```

## Roadmap

1. **Foundation**: accounts, catalog, list and ratings
2. **Import** from MyAnimeList and AniList
3. **Profile**, favourites and stats
4. **Social**: follows, activity and compatibility
5. **Season** guide
6. **Category scores**, settings and the design of every screen (this release)
