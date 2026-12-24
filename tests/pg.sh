#!/bin/sh
set -eu
dir=$(mktemp -d /private/tmp/ku-fare.XXXXXX)
initdb -A trust -D "$dir/db" -E UTF8 --locale=C >/dev/null
pg_ctl -D "$dir/db" -l "$dir/log" -o "-k $dir -h '' -p 55037" -w start
trap 'pg_ctl -D "$dir/db" -m fast -w stop' EXIT
PGHOST="$dir" PGPORT=55037 PGDATABASE=postgres node --test tests/db.test.mjs
