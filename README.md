# Animelist

A fast, modern anime list: track episodes with one tap, rate with more nuance than 1–10, and (soon) import your list from MyAnimeList or AniList.

![Anime page with the list controls](docs/screenshot.png)

> Work in progress. The product design is in `docs/superpowers/specs` and the roadmap in `docs/superpowers/plans`.

## What works today

- Sign up with email or Google, then pick a username.
- Search anime. Results come from our database first and from AniList when we have too few.
- Add a show, tap **+1** per episode, change its status and score it from 1 to 10 in steps of 0.5. Changes show instantly and roll back with a message if saving fails. Reaching the last episode marks the show completed.
- A daily job copies the current AniList season into the catalog.

## Stack, and why

| | |
| --- | --- |
| **Next.js** (App Router, Cache Components) on **Vercel** | One deployable app; Server Actions for writes; free hosting tier. |
| **Postgres on Neon** + **Drizzle** | Real SQL for the rules that matter (an atomic +1, check constraints on scores) with typed queries and versioned migrations. Neon's free tier fits. |
| **Better Auth** | Email and Google sign-in stored in our own database, no per-user pricing. |
| **AniList GraphQL API** | The catalog source. We copy what we show into our database, so pages keep working when AniList is slow, down or rate-limiting (it currently allows about 30 requests a minute). |
| **Vitest** + **PGlite**, **Playwright** | Service tests run against an in-memory Postgres with the real migrations; end-to-end tests drive a production build. |

## Architecture

All business rules live in plain TypeScript services under `src/server/` (`catalog`, `list`, `profiles`, `anilist`). Each takes a `db` and, for user data, an explicit `userId`, and never mutates a row by its id alone, so every write is scoped to its owner. Server Actions (`src/app/list/actions.ts`) and route handlers are thin: they resolve the session, validate input and call a service. The AniList client is injected into the services, so tests and e2e runs (`ANILIST_MOCK=1`) never touch the network.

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
| `CRON_SECRET` | yes | Random secret (16+ chars) the season-sync schedule sends: `openssl rand -hex 24`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Google sign-in. Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google`. |
| `ANILIST_MOCK` | no | `1` serves recorded AniList data instead of calling the API (used by e2e). |
| `TEST_DATABASE_URL` | no | A Postgres server for the concurrency tests (see below). |

## Tests

| Script | What it does |
| --- | --- |
| `npm test` | unit and service tests (Vitest + PGlite) |
| `npm run test:e2e` | end-to-end tests (Playwright, against a production build) |
| `npm run lint` / `npm run typecheck` | static checks |

### Concurrency tests

PGlite runs one query at a time. The tests that need real concurrent connections (rapid +1 taps) are skipped unless `TEST_DATABASE_URL` points to a Postgres server; each run creates its own database there and drops it afterwards. CI always runs them.

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/animelist npm test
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

Vercel project linked to this repository, with Neon added from the Vercel Marketplace (it sets `DATABASE_URL`). Set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (the production URL) and `CRON_SECRET` in the project, and optionally the Google variables. Functions run in Frankfurt (`regions` in `vercel.json`); create the database in the same region. Apply migrations to production over Neon's direct (unpooled) connection:

```bash
vercel env pull .env.production.local --environment production
(set -a && . ./.env.production.local && DATABASE_URL=$DATABASE_URL_UNPOOLED npm run db:migrate)
rm .env.production.local
```

The season sync is declared under `schedules` in `vercel.json` and runs daily at 04:17 UTC.

## Roadmap

1. **Foundation**: accounts, catalog, list and ratings (this release)
2. Import from AniList and MyAnimeList
3. Public profile, favourites and stats
4. Follows, activity feed and compatibility
5. Season calendar
6. Category scores UI, polish and launch
