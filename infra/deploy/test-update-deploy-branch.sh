#!/usr/bin/env bash
# update-deploy-branch.sh 시험. 임시 폴더에 원격·로컬 저장소를 만들어 돌리므로 이 레포와 GitHub는 건드리지 않는다
#
#   bash infra/deploy/test-update-deploy-branch.sh     (git, kubectl 필요)
set -euo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SCRIPT=$HERE/update-deploy-branch.sh
K8S=$HERE/../k8s
ROOT=$(mktemp -d)
trap 'rm -rf "$ROOT"' EXIT

export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.invalid
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.invalid
export RETRY_DELAY=0

fails=0
eq() { # 설명 기대 실제
  if [ "$2" = "$3" ]; then echo "  ok   $1"; else
    echo "  FAIL $1: 기대 '$2', 실제 '$3'"
    fails=$((fails + 1))
  fi
}

# 새 원격 + 로컬. main에 첫 커밋(C0)을 만들고 매니페스트의 태그를 C0으로 둔다
setup() {
  echo "$1"
  DIR=$(mktemp -d "$ROOT/XXXXXX")
  git init -q --bare -b main "$DIR/remote.git"
  git clone -q "$DIR/remote.git" "$DIR/work" 2> /dev/null
  cd "$DIR/work"
  git switch -q -c main 2> /dev/null || true
  mkdir -p backend frontend docs infra
  echo 0 > backend/a; echo 0 > frontend/a; echo 0 > docs/a
  cp -R "$K8S" infra/k8s
  git add -A; git commit -qm C0
  C0=$(git rev-parse HEAD)
  sed -i -E "s/newTag: [0-9a-f]{40}/newTag: $C0/" infra/k8s/kustomization.yaml
  git commit -qam C1
  git push -q origin main
}
change() { # 파일... → 커밋하고 SHA를 HEAD_SHA에
  for f in "$@"; do echo "$RANDOM$RANDOM" >> "$f"; done
  git commit -qam "change $*"
  git push -q origin main
  HEAD_SHA=$(git rev-parse HEAD)
}
run() { # 종료 코드는 RC, 출력은 OUT
  RC=0
  OUT=$(bash "$SCRIPT" "$1" 2>&1) || RC=$?
}
remote() { git --git-dir="$DIR/remote.git" "$@"; }
tag() { remote show "deploy:infra/k8s/kustomization.yaml" | grep -A1 "dreamapt-$1\$" | awk '/newTag/ {print $2}'; }
count() { remote rev-list --count deploy; }
main_sha() { remote log -1 --format='%(trailers:key=Main-SHA,valueonly)' deploy | tr -d '\n'; }
expect() { # backend태그 frontend태그 커밋수
  eq "종료 코드" 0 "$RC"
  eq "backend 태그" "$1" "$(tag backend)"
  eq "frontend 태그" "$2" "$(tag frontend)"
  eq "deploy 커밋 수" "$3" "$(count)"
  if [ "$RC" != 0 ]; then echo "$OUT"; fi
}

# pre-push 훅으로 첫 push 직전에 다른 배포를 끼워 넣어 거절을 항상 일으킨다
race() { # 끼워 넣을 SHA
  git clone -q "$DIR/remote.git" "$DIR/other"
  cat > .git/hooks/pre-push <<HOOK
#!/bin/sh
[ -e "$DIR/raced" ] && exit 0
touch "$DIR/raced"
unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX
cd "$DIR/other" && bash "$SCRIPT" $1 > "$DIR/other.log" 2>&1
HOOK
  chmod +x .git/hooks/pre-push
}

case_01() {
  setup "브랜치 없음: 앱이 안 바뀌었으면 main에 적힌 태그 그대로 만든다"
  change docs/a; run "$HEAD_SHA"
  expect "$C0" "$C0" 1
  eq "Main-SHA" "$HEAD_SHA" "$(main_sha)"
  eq "infra/k8s만 있다" "infra/k8s" "$(remote ls-tree -r --name-only deploy | xargs -n1 dirname | sort -u)"
  eq "작업 폴더를 건드리지 않는다" "" "$(git status --porcelain)"
}

case_02() {
  setup "브랜치 없음: 그사이 backend가 바뀌었으면 backend만 새 태그"
  change backend/a; run "$HEAD_SHA"
  expect "$HEAD_SHA" "$C0" 1
}

case_03() {
  setup "백엔드만 → 프론트만 → 문서만 → 둘 다 → 매니페스트만"
  run HEAD; expect "$C0" "$C0" 1
  change backend/a; B=$HEAD_SHA; run "$B"; expect "$B" "$C0" 2
  change frontend/a; F=$HEAD_SHA; run "$F"; expect "$B" "$F" 3
  change docs/a; run "$HEAD_SHA"; expect "$B" "$F" 4
  eq "문서만: 내용이 같다" "" "$(remote diff --stat deploy~1 deploy)"
  eq "문서만: Main-SHA는 앞으로 간다" "$HEAD_SHA" "$(main_sha)"
  change backend/a frontend/a; A=$HEAD_SHA; run "$A"; expect "$A" "$A" 5
  echo "# 시험" >> infra/k8s/namespace.yaml; git commit -qam manifest; git push -q origin main; run HEAD; expect "$A" "$A" 6
  eq "매니페스트가 main과 같다" "$(git rev-parse HEAD:infra/k8s/namespace.yaml)" "$(remote rev-parse deploy:infra/k8s/namespace.yaml)"
}

case_04() {
  setup "배포하지 못한 커밋의 변경도 다음 배포에 들어간다"
  run HEAD
  change backend/a; change docs/a; run "$HEAD_SHA"
  expect "$HEAD_SHA" "$C0" 2
}

case_05() {
  setup "순서 뒤집힘과 같은 커밋 다시 실행: 건너뛴다"
  run HEAD
  change backend/a; OLD=$HEAD_SHA; change frontend/a; NEW=$HEAD_SHA
  run "$NEW"; expect "$NEW" "$NEW" 2
  run "$OLD"; expect "$NEW" "$NEW" 2
  run "$NEW"; expect "$NEW" "$NEW" 2
}

case_06() {
  setup "순서 뒤집힘: 바꿨다가 되돌린 변경을 늦게 온 옛 커밋이 되살리지 않는다"
  run HEAD
  change backend/a; OLD=$HEAD_SHA
  git revert --no-edit HEAD > /dev/null; git push -q origin main; NEW=$(git rev-parse HEAD)
  run "$NEW"; expect "$C0" "$C0" 2
  run "$OLD"; expect "$C0" "$C0" 2
}

case_07() {
  setup "롤백: 최신 커밋이 git revert여도 Main-SHA를 읽고 되돌린 태그를 지킨다"
  run HEAD
  change backend/a; BAD=$HEAD_SHA; run "$BAD"; expect "$BAD" "$C0" 2
  git clone -q -b deploy "$DIR/remote.git" "$DIR/rollback"
  git -C "$DIR/rollback" revert --no-edit HEAD > /dev/null
  git -C "$DIR/rollback" push -q origin deploy
  eq "되돌린 backend 태그" "$C0" "$(tag backend)"
  eq "revert 커밋에는 Main-SHA가 없다" "" "$(main_sha)"
  run "$BAD"; expect "$C0" "$C0" 3
  change frontend/a; F=$HEAD_SHA; run "$F"; expect "$C0" "$F" 4
  change docs/a; run "$HEAD_SHA"; expect "$C0" "$F" 5
  change backend/a; FIX=$HEAD_SHA; run "$FIX"; expect "$FIX" "$F" 6
}

case_08() {
  setup "동시 push: 옛 커밋이 먼저 올라가면 다시 계산해서 그 위에 올린다"
  run HEAD
  change backend/a; OLD=$HEAD_SHA; change frontend/a; NEW=$HEAD_SHA
  race "$OLD"; run "$NEW"
  eq "한 번 거절됨" 1 "$(grep -c 'push 실패' <<< "$OUT")"
  expect "$OLD" "$NEW" 3
}

case_09() {
  setup "동시 push: 새 커밋이 먼저 올라가면 건너뛴다"
  run HEAD
  change backend/a; OLD=$HEAD_SHA; change frontend/a; NEW=$HEAD_SHA
  race "$NEW"; run "$OLD"
  eq "한 번 거절됨" 1 "$(grep -c 'push 실패' <<< "$OUT")"
  expect "$NEW" "$NEW" 2
}

case_10() {
  setup "동시 push: 브랜치를 둘이 함께 만들어도 하나로 이어진다"
  change backend/a; OLD=$HEAD_SHA; change frontend/a; NEW=$HEAD_SHA
  race "$OLD"; run "$NEW"
  eq "한 번 거절됨" 1 "$(grep -c 'push 실패' <<< "$OUT")"
  expect "$OLD" "$NEW" 2
}

case_11() {
  setup "계속 거절되면 5번 뒤 실패로 끝난다"
  printf '#!/bin/sh\nexit 1\n' > "$DIR/remote.git/hooks/pre-receive"
  chmod +x "$DIR/remote.git/hooks/pre-receive"
  run HEAD
  eq "종료 코드" 1 "$RC"
  eq "시도 횟수" 5 "$(grep -c 'push 실패' <<< "$OUT")"
}

case_12() {
  setup "원격을 읽지 못하면 브랜치 없음으로 보지 않고 실패한다"
  git remote set-url origin "$DIR/none.git"
  run HEAD
  eq "종료 코드" 1 "$RC"
  eq "이유" 1 "$(grep -c '확인하지 못했다' <<< "$OUT")"
}

case_13() {
  setup "기록이 잘린 checkout이면 실패한다"
  git clone -q --depth 1 "file://$DIR/remote.git" "$DIR/shallow"
  cd "$DIR/shallow"
  run HEAD
  eq "종료 코드" 1 "$RC"
  eq "이유" 1 "$(grep -c 'fetch-depth' <<< "$OUT")"
}

case_14() {
  setup "깨진 매니페스트는 배포하지 않는다"
  run HEAD
  printf 'x\n' >> infra/k8s/namespace.yaml
  git commit -qam broken; git push -q origin main
  run HEAD
  eq "종료 코드" 1 "$RC"
  eq "deploy 커밋 수" 1 "$(count)"
}

# 시나리오는 저마다 임시 폴더를 따로 쓰므로 JOBS개씩 동시에 돌린다. 하나가 중간에 멈춰도 실패로 센다
JOBS=${JOBS:-6}
mapfile -t cases < <(compgen -A function case_)
for c in "${cases[@]}"; do
  while (($(jobs -rp | wc -l) >= JOBS)); do wait -n || true; done
  (
    "$c"
    [ "$fails" -eq 0 ] && touch "$ROOT/$c.ok"
  ) > "$ROOT/$c.log" 2>&1 &
done
wait || true

failed=0
for c in "${cases[@]}"; do
  cat "$ROOT/$c.log"
  if [ ! -e "$ROOT/$c.ok" ]; then
    echo "  ^^ 실패한 시나리오"
    failed=$((failed + 1))
  fi
done
echo
if ((failed > 0)); then echo "시나리오 ${#cases[@]}개 중 $failed개 실패"; exit 1; fi
echo "시나리오 ${#cases[@]}개 모두 통과"
