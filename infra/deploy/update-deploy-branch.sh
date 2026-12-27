#!/usr/bin/env bash
# deploy 브랜치에 배포 커밋 1개를 만든다 (docs/adr/012-deploy.md ⑥, 5절 PR 7a)
#
#   bash infra/deploy/update-deploy-branch.sh <main 커밋 SHA>
#
# - 내용: 그 커밋의 infra/k8s + 이미지 태그. deploy는 main과 이어지지 않은 별도 기록이고 다른 파일은 없다
# - 태그: 지금 배포된 main 커밋과 비교해 backend/, frontend/가 바뀐 앱만 새 SHA로 바꾼다
# - 순서: 이미 배포된 커밋과 같거나 오래된 커밋이면 건너뛴다
# - 동시 실행: force push를 하지 않으므로 다른 실행이 먼저 올리면 push가 거절된다. 처음부터 다시 하고,
#   MAX_ATTEMPTS번 모두 실패하면 0이 아닌 코드로 끝난다
#
# 작업 폴더의 파일은 건드리지 않는다. 시험: bash infra/deploy/test-update-deploy-branch.sh
set -euo pipefail
shopt -s inherit_errexit

REMOTE=${REMOTE:-origin}
BRANCH=${BRANCH:-deploy}
MAX_ATTEMPTS=${MAX_ATTEMPTS:-5}
RETRY_DELAY=${RETRY_DELAY:-3}

MANIFESTS=infra/k8s
KUSTOMIZATION=$MANIFESTS/kustomization.yaml
IMAGE_PREFIX=ghcr.io/njs16192-oss/dreamapt-
APPS=(backend frontend)

die() { echo "오류: $*" >&2; exit 1; }

# kustomization.yaml(stdin)에서 앱의 newTag를 읽는다
read_tag() {
  awk -v name="$IMAGE_PREFIX$1" '
    $1 == "-" && $2 == "name:" { hit = ($3 == name) }
    hit && $1 == "newTag:" { print $2; hit = 0 }'
}

# kustomization.yaml(stdin)에서 앱의 newTag를 바꿔 stdout으로 낸다
write_tag() {
  awk -v name="$IMAGE_PREFIX$1" -v tag="$2" '
    $1 == "-" && $2 == "name:" { hit = ($3 == name) }
    hit && $1 == "newTag:" { sub(/newTag:.*/, "newTag: " tag); hit = 0 }
    { print }'
}

# 두 커밋 사이에 폴더가 바뀌었는가. git diff의 1(바뀜)과 그 밖의 오류를 구분한다
folder_changed() {
  local rc=0
  git diff --quiet "$1" "$2" -- "$3" || rc=$?
  case $rc in
    0) return 1 ;;
    1) return 0 ;;
    *) die "$1..$2 비교 실패 ($3)" ;;
  esac
}

[ $# -eq 1 ] || die "사용법: $0 <main 커밋 SHA>"
cd "$(git rev-parse --show-toplevel)"
[ "$(git rev-parse --is-shallow-repository)" = false ] || die "전체 기록이 필요하다 (checkout의 fetch-depth: 0)"
NEW_SHA=$(git rev-parse --verify "$1^{commit}") || die "커밋이 없다: $1"

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

for ((attempt = 1; attempt <= MAX_ATTEMPTS; attempt++)); do
  echo "[$attempt/$MAX_ATTEMPTS] $NEW_SHA → $BRANCH"

  # --- 지금 배포된 것 읽기 ---
  # 브랜치가 없는 것(2)과 네트워크·권한 오류를 구분한다
  rc=0
  git ls-remote --exit-code --heads "$REMOTE" "refs/heads/$BRANCH" > /dev/null || rc=$?
  parent=
  deployed_sha=
  case $rc in
    0)
      git fetch --quiet --no-tags "$REMOTE" "+refs/heads/$BRANCH:refs/remotes/$REMOTE/$BRANCH"
      parent=$(git rev-parse "refs/remotes/$REMOTE/$BRANCH")
      # Main-SHA가 있는 가장 최근 커밋. git revert로 만든 롤백 커밋에는 이 줄이 없으므로 건너뛰게 된다.
      # 그래서 롤백한 태그는 그 앱의 코드가 main에서 다시 바뀔 때까지 유지된다
      deployed_sha=$(git log --format='%(trailers:key=Main-SHA,valueonly,separator=%x20)' "$parent" |
        awk 'NF && !found { print $1; found = 1 }')
      [[ $deployed_sha =~ ^[0-9a-f]{40}$ ]] || die "$BRANCH 기록에서 Main-SHA를 찾지 못했다"
      git cat-file -e "$deployed_sha^{commit}" || die "Main-SHA 커밋이 없다: $deployed_sha"

      if git merge-base --is-ancestor "$NEW_SHA" "$deployed_sha"; then
        echo "건너뜀: 이미 같거나 새로운 커밋이 배포됐다 ($deployed_sha)"
        exit 0
      fi
      git merge-base --is-ancestor "$deployed_sha" "$NEW_SHA" ||
        die "배포된 커밋 $deployed_sha 뒤에 이어진 커밋이 아니다"
      git show "$parent:$KUSTOMIZATION" > "$WORK/current.yaml"
      ;;
    2)
      echo "$BRANCH 브랜치가 없어 새로 만든다. main에 적힌 태그를 지금 배포된 것으로 본다"
      git show "$NEW_SHA:$KUSTOMIZATION" > "$WORK/current.yaml"
      ;;
    *) die "$REMOTE 에서 $BRANCH 를 확인하지 못했다" ;;
  esac

  # --- 태그 고르기 ---
  git show "$NEW_SHA:$KUSTOMIZATION" > "$WORK/next.yaml"
  changed=()
  summary=
  for app in "${APPS[@]}"; do
    tag=$(read_tag "$app" < "$WORK/current.yaml")
    [[ $tag =~ ^[0-9a-f]{40}$ ]] || die "$app 의 지금 태그가 커밋 SHA 하나가 아니다: '$tag'"
    base=${deployed_sha:-$tag}
    git cat-file -e "$base^{commit}" || die "$app 의 비교 기준 커밋이 없다: $base"
    if folder_changed "$base" "$NEW_SHA" "$app"; then
      tag=$NEW_SHA
      changed+=("$app")
    fi
    write_tag "$app" "$tag" < "$WORK/next.yaml" > "$WORK/tmp.yaml"
    mv "$WORK/tmp.yaml" "$WORK/next.yaml"
    [ "$(read_tag "$app" < "$WORK/next.yaml")" = "$tag" ] || die "$app 태그를 쓰지 못했다"
    summary+="$app: $tag"$'\n'
  done

  # --- 커밋 만들기 (임시 인덱스라 작업 폴더와 무관) ---
  export GIT_INDEX_FILE="$WORK/index"
  rm -f "$GIT_INDEX_FILE"
  git read-tree --prefix="$MANIFESTS/" "$NEW_SHA:$MANIFESTS"
  blob=$(git hash-object -w --stdin < "$WORK/next.yaml")
  git update-index --cacheinfo "100644,$blob,$KUSTOMIZATION"
  tree=$(git write-tree)
  unset GIT_INDEX_FILE

  # push 전에 kustomize 결과의 이미지가 의도한 태그인지 본다
  rm -rf "$WORK/render"
  mkdir "$WORK/render"
  git archive "$tree" | tar -x -C "$WORK/render"
  kubectl kustomize "$WORK/render/$MANIFESTS" > "$WORK/rendered.yaml"
  for app in "${APPS[@]}"; do
    images=$(awk -v p="$IMAGE_PREFIX$app" '
      { for (i = 1; i < NF; i++) if ($i == "image:" && index($(i + 1), p) == 1) print $(i + 1) }' \
      "$WORK/rendered.yaml" | sort -u)
    want=$IMAGE_PREFIX$app:$(read_tag "$app" < "$WORK/next.yaml")
    [ "$images" = "$want" ] || die "kustomize 결과의 $app 이미지가 다르다: '$images' (기대: $want)"
  done

  if [ ${#changed[@]} -gt 0 ]; then
    what="${changed[*]} 이미지"
  elif [ -n "$parent" ] && [ "$tree" = "$(git rev-parse "$parent^{tree}")" ]; then
    # 빈 커밋도 남긴다. Main-SHA가 앞으로 가야 늦게 온 옛 커밋을 가려낼 수 있다
    what="서버 변화 없음"
  else
    what="매니페스트"
  fi
  printf 'deploy: %s (%s)\n\n%s\nMain-SHA: %s\n' "${NEW_SHA:0:7}" "$what" "$summary" "$NEW_SHA" > "$WORK/message"
  commit=$(git commit-tree "$tree" ${parent:+-p "$parent"} -F "$WORK/message")

  # --- push ---
  if git push "$REMOTE" "$commit:refs/heads/$BRANCH"; then
    cat "$WORK/message"
    exit 0
  fi
  echo "push 실패. 그사이 다른 배포가 올라갔을 수 있다"
  if ((attempt < MAX_ATTEMPTS)); then sleep $((RETRY_DELAY * attempt)); fi
done

die "$MAX_ATTEMPTS번 모두 push하지 못했다. $NEW_SHA 는 배포되지 않았다"
