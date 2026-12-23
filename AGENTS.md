# Animelist

An anime list on Next.js, Postgres (Drizzle) and Vercel. `README.md` explains the product, the architecture and every command.

## Rules

- **`main` is production.** Merging or pushing to it deploys to Vercel. Work on a branch and open a pull request; never push to `main` unless the person asks for it.
- **Previews share the production database.** Never put test data in through a preview deployment.
- A schema change needs a migration (`npm run db:generate`), applied to production **before** the code that needs it is merged. Say so in the pull request. Never edit a migration that is already on `main`.
- Business rules live in `src/server/`. Each service takes a `db` and, for user data, the `userId`, and never changes a row by its id alone. Server Actions and route handlers only check the session, validate and call a service.
- Background work that calls AniList waits for its turn with `waitForAniListSlot` (`src/workflows/anilist-budget.ts`).
- Adult shows never appear in search, activity, comparisons or a visitor's view of a profile.
- The interface, code, comments and commits are in English. Commits look like `fix: what changes for the person using it`.
- Design: a printed TV guide. Yellow (`mark`) is only for what is yours or happening now. Check light and dark, and a 320 px wide phone.
- This repository is public: no keys, personal data or account names, in files or in pull requests.

## Before opening a pull request

`npm run lint`, `npm run typecheck` and `npm test`. For background jobs also `npm run test:integration`; for screens, `npm run test:e2e`. CI runs them all.

## Cloud sessions

`scripts/cloud-setup.sh` runs when the session starts: it installs dependencies, starts Postgres on port 5432, migrates the databases and writes a `.env` that uses recorded AniList and MyAnimeList data. End-to-end tests use their own database:

```bash
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/animelist_e2e npm run test:e2e
```

The build downloads its font from `fonts.googleapis.com` and `fonts.gstatic.com`, and covers come from `s4.anilist.co`. If the network blocks them, ask the person to allow those domains in the environment's settings. There are no production credentials here: migrations and deployments are checked by the person.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
