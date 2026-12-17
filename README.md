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
