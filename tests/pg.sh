#!/bin/sh
set -eu
umask 077

# 각 시나리오가 역할과 스키마를 처음부터 생성하므로 클러스터도 별도로 만든다.
# TCP를 열지 않고 현재 사용자 전용 임시 디렉터리의 소켓만 사용한다.
for suite in db funding taxi; do
  (
    dir=$(mktemp -d /tmp/ku-fare.XXXXXX)
    initdb -A trust -U fare_test -D "$dir/db" -E UTF8 --locale=C >/dev/null
    pg_ctl -D "$dir/db" -l "$dir/log" -o "-k $dir -h '' -p 55037" -w start
    trap 'pg_ctl -D "$dir/db" -m fast -w stop && rm -rf "$dir"' EXIT
    FARE_TEST_SOCKET="$dir" node --test "tests/$suite.test.mjs"
  )
done
