#!/bin/bash
set -eu
cd "$(dirname "$0")"
echo 'bash <<'\''FARE_SHELL'\'''
echo 'set -eu; dir=$(mktemp -d); cd "$dir"'
for f in service.py Dockerfile; do
  echo "cat > $f <<'END_FILE'"
  cat "$f"
  echo END_FILE
done
if [ "${1:-}" = "--update" ]; then
  echo 'update_only=1'
fi
# The operational deployment script is private. Export only the application sources.
echo FARE_SHELL
