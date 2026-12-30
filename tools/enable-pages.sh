#!/usr/bin/env bash
# 공개본을 main에 올린 뒤 관리자가 로컬에서 한 번 실행한다.
set -euo pipefail

repo=YoondongLEE/ku-sejong-fare-public
export GH_HOST=github.com
metadata=$(gh api "repos/$repo" --jq '[.visibility, .default_branch, .has_pages] | @tsv')
read -r visibility branch enabled <<< "$metadata"
if [[ "$visibility" != public || "$branch" != main ]]; then
  echo "대상 저장소가 공개 상태이고 기본 브랜치가 main인지 확인하세요." >&2
  exit 1
fi

# 배포 파일이 아직 올라오지 않았다면 저장소 설정을 변경하지 않는다.
gh api "repos/$repo/actions/workflows/pages.yml" --silent
if [[ "$enabled" == false ]]; then
  gh api --method POST "repos/$repo/pages" -f build_type=workflow --silent
elif [[ "$enabled" != true ]] || [[ "$(gh api "repos/$repo/pages" --jq .build_type)" != workflow ]]; then
  echo "기존 Pages 설정을 유지했습니다. Settings → Pages에서 배포 방식을 확인하세요." >&2
  exit 1
fi

# 첫 push가 끝난 뒤 Pages를 켜더라도 다음 수정까지 기다리지 않는다.
gh workflow run pages.yml --repo "$repo" --ref main
echo "첫 배포를 요청했습니다. https://github.com/$repo/actions/workflows/pages.yml"
