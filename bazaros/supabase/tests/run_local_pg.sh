#!/usr/bin/env bash
# Runs the BazarOS migrations, the demo seed and the verification tests on a
# throwaway PostgreSQL cluster (no Docker, no Supabase CLI needed).
#
#   ./supabase/tests/run_local_pg.sh            # from bazaros/
#   PG_BIN=/usr/lib/postgresql/17/bin ./supabase/tests/run_local_pg.sh
#
# Needs PostgreSQL 15+ server binaries (initdb, pg_ctl) and psql.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SUPA="$(dirname "$HERE")"
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
PORT="${PGPORT_TEST:-55499}"
DATA="$(mktemp -d)"
SOCK="$(mktemp -d)"

if [[ -z "$PG_BIN" || ! -x "$PG_BIN/initdb" ]]; then
  echo "PostgreSQL server binaries not found; set PG_BIN" >&2; exit 1
fi
# initdb refuses to run as root
RUN=()
if [[ "$(id -u)" == "0" ]]; then
  id -u postgres >/dev/null 2>&1 || useradd -r -m postgres
  chown -R postgres "$DATA" "$SOCK"
  RUN=(runuser -u postgres --)
fi

cleanup() { "${RUN[@]}" "$PG_BIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DATA" "$SOCK"; }
trap cleanup EXIT

"${RUN[@]}" "$PG_BIN/initdb" -D "$DATA" -U postgres -A trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
"${RUN[@]}" "$PG_BIN/pg_ctl" -D "$DATA" -o "-p $PORT -k $SOCK -c listen_addresses=''" -w start >/dev/null

PSQL=("${RUN[@]}" psql -h "$SOCK" -p "$PORT" -U postgres -d postgres -X -q -v ON_ERROR_STOP=1)

echo "== shim";            "${PSQL[@]}" -f "$HERE/supabase_shim.sql"
for f in "$SUPA"/migrations/*.sql; do
  echo "== $(basename "$f")"; "${PSQL[@]}" -f "$f"
done
echo "== seed";            "${PSQL[@]}" -f "$SUPA/seed/004_seed_demo.sql"
for v in "$HERE"/verify_*.sql; do
  echo "== $(basename "$v")"; "${PSQL[@]}" -f "$v"
done
