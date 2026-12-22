#!/bin/bash
# Gets a Claude Code cloud session ready to run the app and its tests: Postgres, a .env with
# throwaway secrets, dependencies and migrations. It does nothing on your own computer.
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
set -euo pipefail
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/..}"

# What a hook prints goes to Claude: only the last line should.
exec 3>&1 1>&2

SERVER=postgres://postgres:postgres@127.0.0.1:5432

as_postgres() {
  if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else sudo -u postgres "$@"; fi
}
as_root() {
  if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi
}

as_root service postgresql start
for _ in $(seq 30); do
  pg_isready -q -h 127.0.0.1 && break
  sleep 1
done
(
  cd / # postgres may not be allowed into the project folder
  as_postgres psql -qc "alter user postgres password 'postgres'"
  for name in animelist animelist_e2e; do
    [ "$(as_postgres psql -tAc "select 1 from pg_database where datname = '$name'")" = 1 ] ||
      as_postgres createdb "$name"
  done
)

if [ ! -f .env ]; then
  cat > .env <<ENV
DATABASE_URL=$SERVER/animelist
TEST_DATABASE_URL=$SERVER/animelist
BETTER_AUTH_SECRET=$(openssl rand -base64 32)
BETTER_AUTH_URL=http://localhost:3000
CRON_SECRET=$(openssl rand -hex 24)
ANILIST_MOCK=1
MAL_MOCK=1
ENV
fi

lock=node_modules/.cloud-setup.sha256
if ! sha256sum --check --status "$lock" 2>/dev/null; then
  npm ci --no-audit --no-fund
  sha256sum package-lock.json > "$lock"
fi

for name in animelist animelist_e2e; do
  DATABASE_URL=$SERVER/$name npm run db:migrate
done

if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  echo "export TEST_DATABASE_URL=$SERVER/animelist" >> "$CLAUDE_ENV_FILE"
  if [ -x /usr/bin/google-chrome ]; then
    echo "export PW_CHROMIUM_PATH=/usr/bin/google-chrome" >> "$CLAUDE_ENV_FILE"
  fi
fi

echo "Cloud session ready: dependencies installed, Postgres running with databases animelist and animelist_e2e migrated, .env filled in with recorded AniList and MyAnimeList data." >&3
