#!/usr/bin/env bash
set -euo pipefail

# Run from the repository root with PostgreSQL binaries on PATH or in the supplied directory.
pg_bin="${1:-$(pg_config --bindir)}"
mkdir -p .cache/validacao-postgres
fixture_dir=$(mktemp -d "$PWD/.cache/validacao-postgres/fixture.XXXXXXXX")
cluster_dir="$fixture_dir/cluster"
port=$(python3 - <<'PY'
import socket
with socket.socket() as listener:
    listener.bind(("127.0.0.2", 0))
    print(listener.getsockname()[1])
PY
)
printf 'Fixture evidence: %s\n' "$fixture_dir"

umask 077
"$pg_bin/initdb" -D "$cluster_dir" -U linha_fixture --auth=trust --no-locale --encoding=UTF8 \
  > "$fixture_dir/initdb.log" 2>&1
openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 2 \
  -subj '/CN=Linha disposable PostgreSQL' -addext 'subjectAltName=IP:127.0.0.2,DNS:localhost' \
  -addext 'basicConstraints=critical,CA:TRUE' -keyout "$cluster_dir/server.key" \
  -out "$cluster_dir/server.crt" > "$fixture_dir/openssl.log" 2>&1

# The fixture binds only to loopback and never inherits the application's database URL.
cat >> "$cluster_dir/postgresql.conf" <<CONFIG
listen_addresses = '127.0.0.2'
port = $port
unix_socket_directories = ''
ssl = on
log_min_error_statement = error
CONFIG

"$pg_bin/pg_ctl" -D "$cluster_dir" -l "$fixture_dir/postgres.log" -w -t 12 start
trap '"$pg_bin/pg_ctl" -D "$cluster_dir" -m fast -w stop' EXIT
LINHA_PG_FIXTURE_URL="postgres://linha_fixture@127.0.0.2:$port/postgres" \
LINHA_PG_FIXTURE_CA="$cluster_dir/server.crt" \
  node_modules/.bin/vitest run --disableConsoleIntercept src/server/db/public-read-postgres.integration.test.ts \
  2>&1 | tee "$fixture_dir/vitest-postgres.log"
rg -F 'canceling statement due to statement timeout' "$fixture_dir/postgres.log"
rg -F 'linha_fixture_public_read_timeout' "$fixture_dir/postgres.log"
