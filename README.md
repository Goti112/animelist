# Animelist

**Your anime list, one tap per episode.**

![Tapping +1 fills a show's episode bar, then the weekly guide, a comparison of tastes and a year in review](docs/images/demo.webp)

Keep track of what you watch, score it with more nuance than 1–10 and see how your taste compares with your friends'. Bring your list from MyAnimeList or AniList and carry on where you were. It looks like a printed TV guide: ink, paper and a yellow highlighter for what is yours.

### [▶ Open Animelist](https://animelist-smoky.vercel.app)

[![CI](https://github.com/Goti112/animelist/actions/workflows/ci.yml/badge.svg)](https://github.com/Goti112/animelist/actions/workflows/ci.yml) · [Español](README.es.md)

## A look inside

<table>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/season-dark.webp"><img src="docs/images/season-light.webp" alt="The week's episodes in columns by day"></picture><br><b>This week.</b> What airs each day, in your own time zone.</td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/compare-dark.webp"><img src="docs/images/compare-light.webp" alt="73% match with another user and the shows they loved"></picture><br><b>You and a friend.</b> How alike your tastes are, and what they loved that you haven't seen.</td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/profile-dark.webp"><img src="docs/images/profile-light.webp" alt="A profile with ten favourites and stats"></picture><br><b>Your profile.</b> Favourites and stats, public or private.</td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/year-dark.webp"><img src="docs/images/year-light.webp" alt="A year in review with shows finished, episodes and best scores"></picture><br><b>Your year.</b> What you finished, how long it took and what you loved most.</td>
</tr>
</table>

*Made-up accounts, real shows. The screenshots follow your light or dark theme, like the app.*

## What you can do

- **Update in one tap:** +1, status and score change instantly, and roll back with a message if saving fails. The last episode marks the show completed.
- **Move in without losing anything:** import from AniList by username, or from MyAnimeList with its export file. Whichever progress is further along wins, and your scores and dates are never replaced.
- **Score with nuance:** from 1 to 10 in half points, and story, animation, music and characters apart if you like.
- **Follow people:** see what they start, finish or drop, compare tastes, and find more people through their followers.
- **Find something to watch:** the weekly guide, every season, every genre, or a random pick from your list.
- **Take it with you:** install it as an app, download your list as JSON, or delete your account.

## How it works

```mermaid
flowchart LR
    Browser -->|Server Actions| Services[Services<br/>src/server]
    Schedules[Vercel schedules] --> Workflows[Durable workflows<br/>src/workflows]
    Browser -->|start an import| Workflows
    Workflows --> Services
    Services <--> Postgres[(Postgres)]
    Services -->|only when we lack a show| AniList
    Workflows -->|20 requests a minute at most| AniList
    Workflows --> MAL[MyAnimeList]
```

| Piece | What it does | Where |
| --- | --- | --- |
| Services | Every business rule, in plain TypeScript | `src/server/` |
| Workflows | Imports and catalog syncs that survive restarts | `src/workflows/` |
| Actions and pages | Check the session, validate, call a service | `src/app/` |
| Schema and migrations | Typed tables, constraints and indexes | `src/db/`, `drizzle/` |

### Ten quick taps are ten episodes

Each +1 is a single atomic SQL statement, so fast taps or two open tabs never lose one. The tests fire them at once against a real Postgres. See [`src/server/list/service.ts`](src/server/list/service.ts).

### An import never moves your list backwards

A whole batch merges in one statement, evaluated against the locked rows: if you change a show while it is being imported, your change stays. See [`src/server/import/merge.ts`](src/server/import/merge.ts).

### AniList can go down and the list still works

The catalog is copied into our database, so pages don't wait for anyone else. AniList allows about 30 requests a minute: all background work shares 20 and leaves the rest to people searching. See [`src/workflows/anilist-budget.ts`](src/workflows/anilist-budget.ts).

### Compatibility is a correlation

Someone strict and someone generous who prefer the same shows still match. It takes at least 5 shows scored by both. See [`src/server/social/compatibility.ts`](src/server/social/compatibility.ts).

## Stack, and why

| | |
| --- | --- |
| **Next.js** (App Router, Cache Components) on **Vercel** | One app to deploy, with Server Actions for writes. |
| **Postgres on Neon** + **Drizzle** | Real SQL for the rules that matter, typed queries and versioned migrations. |
| **Better Auth** | Accounts live in our own database. |
| **Vercel Workflow** | Imports take minutes and must survive restarts and rate limits. |
| **Vitest** + **PGlite**, **Playwright** | Services are tested on an in-memory Postgres with the real migrations; the browser tests drive a production build. |

## How it was built

Built with [Claude Code](https://claude.com/claude-code) as a coding assistant. CI runs the linter, the type checker and the unit, integration and browser tests on every pull request.

Claude proposed the options and wrote much of the code. Among the decisions I made:

- **Neon and Better Auth over Supabase**, to keep accounts and permissions in the app's own code and database.
- **Durable workflows for imports**, over a single background function that a deployment could cut halfway.
- **A share of AniList's limit kept for people searching**, plus our own copy of the catalog, so a big import never blocks anyone.
- **Adult shows hidden from visitors everywhere on a profile**, its stats included.
- **An interface in English**.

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

## Contributing

Issues and pull requests are welcome. Work on a branch: `main` deploys to production. Business rules go in `src/server/`, and a schema change needs a migration (`npm run db:generate`). Before opening a pull request, run `npm run lint`, `npm run typecheck` and `npm test`.

## Known limits

- The interface is only in English.
- Google sign-in, password recovery and importing by MyAnimeList username stay hidden until their keys are configured.
- It installs as an app, but needs a connection.

## Credits and license

Anime data and covers come from [AniList](https://anilist.co); covers belong to their owners and are not covered by this license. Not affiliated with AniList or MyAnimeList.

Code under [MIT](LICENSE).
