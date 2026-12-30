#!/bin/bash
set -eu
cd "$(dirname "$0")"
echo 'bash <<'\''FARE_SHELL'\'''
echo 'set -eu; dir=$(mktemp -d); cd "$dir"'
# 판독 모듈도 배포 입력에 포함한다. 캐시나 증빙 파일은 복사하지 않는다.
echo 'mkdir recognition'
for f in service.py Dockerfile recognition/*.py; do
  echo "cat > $f <<'END_FILE'"
  cat "$f"
  echo END_FILE
done
if [ "${1:-}" = "--update" ]; then
  echo 'update_only=1'
fi
# The operational deployment script is private. Export only the application sources.
echo FARE_SHELL
