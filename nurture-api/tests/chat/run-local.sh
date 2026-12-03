#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

# Prerequisites: PostgreSQL 16+ binaries (including citext and vector), Node, and npm ci.
pg_bin="$(pg_config --bindir)"
chat_port="${CHAT_TEST_PORT:-55441}"
chat_tmp="$(mktemp -d "/tmp/nurture-chat-pg.XXXXXX")"
chat_started=false
cleanup() {
  if [ "$chat_started" = true ]; then
    if ! "$pg_bin/pg_ctl" -D "$chat_tmp/data" -m fast -w stop >/dev/null; then
      echo "Could not stop test PostgreSQL; files retained at $chat_tmp" >&2
      return
    fi
  fi
  rm -rf "$chat_tmp"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"$pg_bin/initdb" -D "$chat_tmp/data" -U nurture_chat_test --auth=trust --no-locale --encoding=UTF8 >"$chat_tmp/init.log" 2>&1 || { cat "$chat_tmp/init.log"; exit 1; }
# Short socket path avoids macOS Unix-domain socket path limits.
mkdir "$chat_tmp/socket"
"$pg_bin/pg_ctl" -D "$chat_tmp/data" -l "$chat_tmp/postgres.log" -o "-h 127.0.0.1 -p $chat_port -k $chat_tmp/socket" -w start || { cat "$chat_tmp/postgres.log"; exit 1; }
chat_started=true
"$pg_bin/createdb" -h 127.0.0.1 -p "$chat_port" -U nurture_chat_test nurture_chat_test
CHAT_TEST_DATABASE_URL="postgresql://nurture_chat_test@127.0.0.1:$chat_port/nurture_chat_test" \
  node --test --test-concurrency=1 tests/chat/*.test.cjs
