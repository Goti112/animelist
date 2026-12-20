# Animelist

A fast, modern anime list: track episodes with one tap, rate with more nuance than 1–10, and import your list from MyAnimeList or AniList.

> Work in progress. See `docs/superpowers/specs` for the product design and `docs/superpowers/plans` for the roadmap.

## Stack

Next.js · TypeScript · Tailwind · Postgres (Neon) · Drizzle · Better Auth · Vitest · Playwright

## Development

```bash
cp .env.example .env
npm install
npm run dev
```

| Script | What it does |
| --- | --- |
| `npm test` | unit and service tests (Vitest) |
| `npm run test:e2e` | end-to-end tests (Playwright) |
| `npm run lint` / `npm run typecheck` | static checks |

## Concurrency tests

`npm test` uses an in-memory Postgres, which runs one query at a time. The tests that need real concurrent connections are skipped unless `TEST_DATABASE_URL` points to a Postgres server; each run creates its own database there and drops it afterwards.

```bash
docker run -d --name animelist-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=animelist -p 127.0.0.1:5433:5432 -v animelist-pgdata:/var/lib/postgresql/data postgres:16
TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/animelist npm test
```

## End-to-end tests

The e2e suite needs a Postgres database. Locally:

```bash
export DATABASE_URL=postgres://postgres@127.0.0.1:5432/animelist_e2e
export BETTER_AUTH_SECRET=<random 16+ chars> BETTER_AUTH_URL=http://localhost:3000 CRON_SECRET=<random 16+ chars>
npm run db:migrate
npm run test:e2e
```
