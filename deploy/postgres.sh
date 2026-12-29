#!/usr/bin/env bash
set -euo pipefail

source_image=postgres:18.4-bookworm@sha256:882236b897e39051d2368c5ccc6cda944904723506b2dfc97f2a8f5bc9afa382
postgres=renderwren-postgres:02

start_postgres() {
  local port=5432
  export POSTGRES_PASSWORD
  POSTGRES_PASSWORD=$(openssl rand -hex 24)
  pg=$(docker run --rm -d --pull=never "$@" \
    --env POSTGRES_PASSWORD --env POSTGRES_DB=renderwren_test \
    --tmpfs /var/lib/postgresql:rw,size=1g "$postgres")
  trap 'docker rm -f "$pg" >/dev/null' EXIT
  if [[ $1 == --publish ]]; then
    port=$(docker port "$pg" 5432/tcp | cut -d: -f2)
  fi
  docker exec "$pg" bash -ec '
    for i in {1..60}; do
      if pg_isready -q -h 127.0.0.1 -U postgres -d renderwren_test; then
        exec createdb -U postgres renderwren_http_test
      fi
      sleep 0.5
    done
    echo "PostgreSQL readiness timeout" >&2
    exit 1'
  export DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:$port/renderwren_test"
  unset POSTGRES_PASSWORD
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  case ${1:-} in
    pull)
      docker pull "$source_image"
      docker tag "$source_image" "$postgres"
      ;;
    verify|ingest|demo)
      start_postgres --publish 127.0.0.1::5432
      pnpm --filter @renderwren/reference build
      pnpm --filter @renderwren/web build
      if [[ $1 != demo ]]; then
        node --test packages/db/identity/db.test.ts
        node --test packages/db/runs/*.test.ts
      fi
      node tests/identity/live.ts "$1"
      if [[ $1 == ingest ]]; then
        node tests/perf/ingest.ts
      fi
      ;;
    *) echo "Use pull, verify, ingest or demo" >&2; exit 1 ;;
  esac
fi
