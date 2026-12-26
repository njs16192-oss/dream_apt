# 서버 배포 순서 (k3s, dreamapt.dev)

처음 한 번 서버에 올리는 순서다. 구조와 이유는 [ADR 012](adr/012-deploy.md), 매니페스트는 [`infra/k8s`](../infra/k8s)에 있다.
ArgoCD를 붙이기 전(PR 7)까지는 아래 명령으로 직접 적용한다.

| 단계 | 내용 |
|---|---|
| 0 | 전제 확인 (DNS, 방화벽, kubectl, Traefik 버전) |
| 1 | cert-manager 설치 |
| 2 | Traefik 설정 (`externalTrafficPolicy: Local`) |
| 3 | 네임스페이스 + Secret |
| 4 | postgres만 먼저 |
| 5 | 로컬 DB 덤프 → 서버에 복원 |
| 6 | backend · frontend · Ingress → staging 인증서로 확인 → production |
| 7 | CronJob (백업, 수집) |
| 8 | 배포 뒤 확인 |

명령은 PC의 Git Bash 기준이다. 컨테이너 안 경로(`/tmp/...`)를 쓰는 명령은 Git Bash가 Windows 경로로 바꾸지 않게 먼저 `export MSYS_NO_PATHCONV=1`을 한다.

---

## 0. 전제

- **DNS**: Cloudflare에 `dreamapt.dev` A 레코드 → VM 공인 IP. **프록시는 끈다 (DNS only, 회색 구름).** 켜면 모든 요청이 Cloudflare IP에서 온 것으로 보여 로그인 IP 횟수 제한이 사용자 전체에 한 번에 걸린다. HTTP-01 인증서 검증도 Cloudflare를 거치지 않아야 단순하다
- **방화벽**: 바깥에 22·80·443만 연다. Oracle 보안 목록과 VM 안 iptables 둘 다 (ADR 012 ②)
- **kubectl**: PC에서 SSH 터널로 쓴다. `ssh -L 6443:localhost:6443 <서버>` 뒤 kubeconfig의 server를 `https://127.0.0.1:6443`으로. kubeconfig는 레포 밖에 둔다
- **Traefik 버전**: Middleware가 Traefik v3 문법(`traefik.io/v1alpha1`, `ipAllowList`)이다
  ```bash
  kubectl -n kube-system get deploy traefik -o jsonpath='{.spec.template.spec.containers[0].image}'; echo
  ```
  `…traefik:3.x`가 아니면(v2) `middlewares.yaml`을 `traefik.containo.us/v1alpha1`, `ipWhiteList`로 바꿔야 한다
- **`.dev`는 HSTS preload 도메인이다.** 브라우저는 처음부터 https로만 가고 인증서 경고를 넘어갈 수 없다. 그래서 staging 인증서 단계는 브라우저 대신 `curl -k`로 확인한다. curl은 preload 목록을 쓰지 않으므로 http 확인도 curl로 한다

## 1. cert-manager 설치

ClusterIssuer는 cert-manager의 CRD라서, cert-manager가 없으면 `infra/k8s` 적용이 `no matches for kind "ClusterIssuer"`로 실패한다. 그래서 가장 먼저 설치한다.

```bash
# 버전은 https://github.com/cert-manager/cert-manager/releases 의 최신 v1.x
CM_VERSION=v1.x.y
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/$CM_VERSION/cert-manager.yaml
kubectl -n cert-manager rollout status deploy/cert-manager-webhook --timeout=5m
kubectl get crd clusterissuers.cert-manager.io
```

webhook이 준비되기 전에 ClusterIssuer를 넣으면 `failed calling webhook` 오류가 난다. 위 `rollout status`가 끝난 뒤에 다음 단계로 간다.

## 2. Traefik 설정

```bash
kubectl apply -f infra/k8s/traefik-config.yaml
# k3s가 Traefik을 다시 배포한다. 잠시 뒤
kubectl -n kube-system get svc traefik -o jsonpath='{.spec.externalTrafficPolicy}'; echo   # Local
```

이 파일은 이미지가 없어서 kustomize를 거치지 않아도 된다.

## 3. 네임스페이스 + Secret

매니페스트에는 Secret 이름과 키만 있다. 값은 여기서 직접 넣고 Git에는 남기지 않는다.
`read -s`로 받아서 값이 화면과 셸 기록에 남지 않게 한다.

```bash
kubectl apply -f infra/k8s/namespace.yaml

# DB 비밀번호. 앱 기본값(dreamapt)은 쓰지 않는다. 예: openssl rand -base64 24 | tr -d '/+='
read -rs -p 'DB password: ' DB_PASSWORD; echo
kubectl -n dreamapt create secret generic dreamapt-db --from-literal=password="$DB_PASSWORD"
unset DB_PASSWORD

# 공공데이터포털(Decoding 키), 도로명주소 검색·좌표
read -rs -p 'DATA_GO_KR_API_KEY: ' K1; echo
read -rs -p 'JUSO_SEARCH_API_KEY: ' K2; echo
read -rs -p 'JUSO_COORD_API_KEY: ' K3; echo
kubectl -n dreamapt create secret generic dreamapt-api-keys \
  --from-literal=DATA_GO_KR_API_KEY="$K1" \
  --from-literal=JUSO_SEARCH_API_KEY="$K2" \
  --from-literal=JUSO_COORD_API_KEY="$K3"
unset K1 K2 K3
```

- `POSTGRES_PASSWORD`는 **DB를 처음 만들 때만** 쓰인다. 나중에 Secret만 바꾸면 DB 비밀번호는 그대로라 백엔드 접속이 실패한다. 바꿀 때는 `ALTER USER dreamapt PASSWORD '...'`와 Secret을 함께 바꾼다
- 비밀번호는 PC의 비밀번호 관리자 같은 레포 밖 장소에도 적어 둔다. 서버를 새로 만들면 다시 넣어야 한다 (ADR 012 3절)

## 4. postgres만 먼저

이미지 digest는 kustomize가 넣으므로 `-f`가 아니라 `-k`에 라벨로 골라서 적용한다.

```bash
kubectl apply -k infra/k8s -l app.kubernetes.io/name=postgres
kubectl -n dreamapt rollout status sts/postgres --timeout=5m
kubectl -n dreamapt logs postgres-0 | tail -5   # database system is ready to accept connections
```

## 5. 로컬 DB 덤프 → 서버에 복원

**옮기지 않는 것**: 로컬 테스트 회원 데이터(`member`, `watchlist`, `notification`, `spring_session*`). 테이블 구조는 옮기고 행만 뺀다.

**Flyway와 맞추는 방법**: 스키마까지 들어간 전체 덤프를 빈 DB에 복원한다. `flyway_schema_history`도 함께 옮겨지므로, 백엔드가 뜰 때 Flyway는 이미 적용된 버전을 건너뛰고 그 뒤 버전만 적용한다. 조건은 하나다: **덤프의 Flyway 기록이 배포할 이미지의 마이그레이션보다 새롭지 않을 것.** (2026-12-26 확인: 로컬 V15 덤프를 복원하고 `be6e962` 이미지를 띄우니 V16만 적용됨)

### 5-1. 로컬에서 덤프

```bash
export MSYS_NO_PATHCONV=1
# 로컬 백엔드(bootRun)를 끈 상태에서. 행 수를 적어 둔다
docker exec dreamapt-postgres psql -U dreamapt -d dreamapt -c "select (select count(*) from apt_complex) complex, (select count(*) from apt_trade) trade, (select count(*) from valid_apt_trade) valid, (select count(*) from new_high_event) new_high, (select max(version::int) from flyway_schema_history) flyway"

F=dreamapt-deploy-$(date +%Y%m%d).dump
docker exec dreamapt-postgres pg_dump -U dreamapt -d dreamapt -Fc \
  --exclude-table-data=member --exclude-table-data=watchlist \
  --exclude-table-data=notification --exclude-table-data='spring_session*' \
  -f /tmp/$F
docker cp dreamapt-postgres:/tmp/$F C:/dreamapt-backup/$F
docker exec dreamapt-postgres rm /tmp/$F
```

- 덤프는 레포 밖 `C:\dreamapt-backup\`에 둔다 (사용자 폴더는 경로에 한글이 있어 도구가 실패한 적이 있다)
- PowerShell에서 `>`로 받지 않는다. 5.1은 UTF-16 텍스트로 바꿔 덤프가 깨진다

### 5-2. 서버에 복원

postgis 이미지는 처음 뜰 때 `dreamapt` DB에 `tiger`·`topology` 스키마와 확장을 미리 만든다. 그대로 `pg_restore --exit-on-error`를 하면 `schema "tiger" already exists`에서 멈춘다. 그래서 **DB를 지우고 `template0`으로 빈 DB를 새로 만든 뒤** 복원한다. 이 단계에서는 백엔드가 아직 없으므로 DB를 지워도 된다.

```bash
export MSYS_NO_PATHCONV=1
# kubectl cp는 "C:" 의 콜론을 Pod 이름으로 읽는다. 폴더로 이동해서 상대 경로로 보낸다
cd /c/dreamapt-backup
kubectl -n dreamapt cp "$F" postgres-0:/tmp/restore.dump

kubectl -n dreamapt exec postgres-0 -- psql -U dreamapt -d postgres -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE dreamapt" \
  -c "CREATE DATABASE dreamapt TEMPLATE template0 OWNER dreamapt"
kubectl -n dreamapt exec postgres-0 -- pg_restore -U dreamapt -d dreamapt --no-owner --exit-on-error /tmp/restore.dump
kubectl -n dreamapt exec postgres-0 -- psql -U dreamapt -d dreamapt -c "ANALYZE" \
  -c "select (select count(*) from apt_complex) complex, (select count(*) from apt_trade) trade, (select count(*) from valid_apt_trade) valid, (select count(*) from new_high_event) new_high, (select count(*) from member) member, (select max(version::int) from flyway_schema_history) flyway"
kubectl -n dreamapt exec postgres-0 -- rm /tmp/restore.dump
```

5-1에서 적은 행 수와 같은지, `member`가 0인지 본다. 다르면 여기서 멈춘다.

## 6. backend · frontend · Ingress

```bash
kubectl apply -k infra/k8s -l 'app.kubernetes.io/name in (backend,frontend,ingress,letsencrypt)'
kubectl -n dreamapt rollout status deploy/backend --timeout=6m
kubectl -n dreamapt logs deploy/backend | grep -E "Migrating|Successfully applied|up to date|Started"
kubectl -n dreamapt get certificate,ingress
```

- 백엔드는 시작이 느리다 (JVM + Flyway, 1 OCPU). startup probe가 5분까지 기다린다
- 인증서는 staging으로 먼저 받는다(지금 파일은 production이다. 6-2의 메모 참고). `kubectl -n dreamapt get certificate dreamapt-tls`가 `READY True`가 될 때까지 1~2분. 안 되면 `kubectl -n dreamapt describe certificaterequest,order,challenge`

### 6-1. 확인 (staging, curl -k)

```bash
H=dreamapt.dev

# 인증서: issuer에 (STAGING)이 보이면 정상
curl -skv https://$H/ -o /dev/null 2>&1 | grep -i issuer

# 80 → 443 (308, Location: https://...)
curl -sI http://$H/ | grep -iE '^HTTP|^location'

# 공개 경로: 200 (swagger-ui.html은 302일 수 있다)
for p in / /complexes/x /api/ping /swagger-ui.html /v3/api-docs/public; do
  printf '%-25s ' "$p"; curl -sk -o /dev/null -w '%{http_code}\n' "https://$H$p"
done

# 막는 경로: http와 https 둘 다
for s in http https; do
  for p in /api/admin/collect/jobs/1 /api/%61dmin/collect/jobs/1 /api//admin/collect/jobs/1 \
           /api/./admin/collect/jobs/1 /api/%2e/admin/collect/jobs/1 \
           /actuator/health /actuator/health/liveness /actuator/env; do
    printf '%-5s %-34s ' "$s" "$p"
    curl -sk --path-as-is -o /dev/null -w '%{http_code}\n' "$s://$H$p"
  done
done
```

**막는 경로의 판정**
- 기대: Traefik이 주는 **403** (본문이 평문 `Forbidden`). Traefik이 경로를 거부하는 400도 앱에 닿지 않은 것이라 괜찮다
- 실패: 본문이 JSON ProblemDetail(`"status":401` 등)이면 Spring까지 간 것이다. 200 HTML이면 프론트로 간 것이다
- 403이 아닌 줄이 있으면 본문을 직접 본다: `curl -sk --path-as-is "https://$H/api/%61dmin/collect/jobs/1"`
- https 줄이 http와 다르면 막는 Ingress가 https에서 안 걸린 것이다 (`dreamapt-blocked`의 tls 확인)

**사용자 IP가 그대로 보이는지** (`externalTrafficPolicy: Local`과 Cloudflare DNS only)
```bash
# PC에서: 이메일을 바꿔 가며 11번 로그인 실패 → 11번째가 429 (IP당 1분 10회)
J=$(mktemp); curl -sk -c "$J" https://$H/api/ping -o /dev/null
T=$(awk '$6=="XSRF-TOKEN"{print $7}' "$J")
for i in $(seq 11); do
  curl -sk -b "$J" -c "$J" -H "X-XSRF-TOKEN: $T" -H 'Content-Type: application/json' \
    -d "{\"email\":\"ip-check-$i@example.com\",\"password\":\"wrong-password\"}" \
    -o /dev/null -w '%{http_code} ' https://$H/api/auth/login
done; echo
```
그 1분 안에 **다른 네트워크(휴대폰 LTE 등)**에서 같은 요청을 하면 401이어야 한다. 429면 모든 사용자가 같은 IP로 세어지는 것이다 → 2단계의 Traefik Service와 Cloudflare 프록시를 다시 본다.

**IP를 꾸미는 헤더로 한도를 피할 수 없는지** (`strip-forwarded` Middleware, ADR 012 5절 PR 2 기록)

앱은 `Forwarded: for=...`를 `X-Forwarded-For`보다 먼저 믿는다. 바깥에서 보낸 두 헤더가 앱까지 가지 않아야 한다.
두 확인 모두 **시작 전에 1분 넘게 기다린다.** 바로 앞 확인이 같은 IP 한도를 썼고, 다 차기까지 1분이 걸린다(6초에 1회씩).

```bash
# (a) 1분 넘게 기다린 뒤: 매번 다른 Forwarded → 11번째가 429
sleep 70
for i in $(seq 11); do
  curl -sk -b "$J" -c "$J" -H "X-XSRF-TOKEN: $T" -H 'Content-Type: application/json' \
    -H "Forwarded: for=203.0.113.$i" \
    -d "{\"email\":\"fwd-check-$i@example.com\",\"password\":\"wrong-password\"}" \
    -o /dev/null -w '%{http_code} ' https://$H/api/auth/login
done; echo

# (b) 다시 1분 넘게 기다린 뒤: 매번 다른 X-Forwarded-For → 11번째가 429
sleep 70
for i in $(seq 11); do
  curl -sk -b "$J" -c "$J" -H "X-XSRF-TOKEN: $T" -H 'Content-Type: application/json' \
    -H "X-Forwarded-For: 203.0.113.$i" \
    -d "{\"email\":\"xff-check-$i@example.com\",\"password\":\"wrong-password\"}" \
    -o /dev/null -w '%{http_code} ' https://$H/api/auth/login
done; echo
```
- 기대: 두 줄 모두 `401 ×10, 429`
- 실패: 11번 모두 401이면 꾸민 헤더가 앱까지 가서 요청마다 다른 IP로 세어진 것이다. (a)면 공개 Ingress의 `router.middlewares`에 `dreamapt-strip-forwarded@kubernetescrd`가 있는지와 Middleware가 있는지(`kubectl -n dreamapt get middleware`) 본다. (b)면 Traefik entryPoint에 `forwardedHeaders.trustedIPs`·`insecure`가 설정됐는지 본다
- 첫 줄부터 429가 섞이면 1분을 덜 기다린 것이다. 1분 넘게 기다렸다 다시 한다

### 6-2. production 인증서로 바꾸기

staging 확인이 끝나면 `infra/k8s/ingress.yaml`의 `cert-manager.io/cluster-issuer`를 `letsencrypt-production`으로 바꾸는 PR을 머지한 뒤:
(이 전환은 PR 6c에서 했다. 같은 PR의 `strip-forwarded` Middleware도 아래 apply로 함께 올라가므로, 인증서를 확인한 뒤 6-1의 "IP를 꾸미는 헤더" 확인 (a)·(b)를 한다.
서버를 처음부터 다시 만들 때는 파일이 이미 production이다. 6단계에서 staging으로 먼저 보려면 apply 전에 이 주석만 잠시 `letsencrypt-staging`으로 바꾼다)

```bash
kubectl apply -k infra/k8s -l app.kubernetes.io/name=ingress
# staging 인증서를 지워야 새로 받는다
kubectl -n dreamapt delete secret dreamapt-tls
kubectl -n dreamapt get certificate dreamapt-tls -w   # READY True
curl -sv https://$H/ -o /dev/null 2>&1 | grep -i issuer   # Let's Encrypt (STAGING 없음)
```

이제 브라우저로 `https://dreamapt.dev`를 연다. 가입·로그인·관심단지까지 해 본다 (Secure 쿠키는 https에서만 실린다).

## 7. CronJob

```bash
kubectl apply -k infra/k8s -l 'app.kubernetes.io/name in (backup,collect-daily,collect-weekly)'
kubectl -n dreamapt get cronjob

# 백업을 바로 한 번 돌려 본다
kubectl -n dreamapt create job backup-manual-$(date +%s) --from=cronjob/postgres-backup
kubectl -n dreamapt logs -l app.kubernetes.io/name=backup --tail=5   # 새 dreamapt-YYYYMMDD-HHMM.dump

# 마지막으로 전체를 한 번 적용하고 차이가 없는지 본다
kubectl apply -k infra/k8s
kubectl diff -k infra/k8s   # 출력 없음
```

| CronJob | 시각 (KST) | 비고 |
|---|---|---|
| `postgres-backup` | 매일 03:00 | 7일치 보관 |
| `collect-daily` | 매일 06:00 | ADR 005 |
| `collect-weekly` | 일요일 07:00 | ADR 005 |

시각을 나눈 것은 메모리 때문이다 (ADR 012 5절 메모리 표). 수집을 수동으로 돌려 보면 공공데이터 API 한도를 쓴다 (daily 약 150회).

## 8. 배포 뒤 확인

- [ ] **OOMKilled가 없다.** 백엔드는 768Mi 한도에 힙 75%(576Mi)라 힙 밖(메타스페이스·스레드·코드 캐시 등)이 192Mi뿐이다
  ```bash
  kubectl -n dreamapt get pods -o custom-columns='NAME:.metadata.name,RESTARTS:.status.containerStatuses[0].restartCount,LAST:.status.containerStatuses[0].lastState.terminated.reason'
  # 노드에서: 커널이 죽인 프로세스 (CronJob Pod처럼 이미 지워진 것도 남는다)
  sudo dmesg -T | grep -iE 'oom-kill|killed process'
  ```
  `LAST`가 `OOMKilled`면 `infra/k8s/backend-env.yaml`의 `JAVA_TOOL_OPTIONS`를 `-XX:MaxRAMPercentage=65`로 낮춘다 (수집 CronJob도 같은 ConfigMap을 쓴다). 낮춰도 나면 힙 사용량을 보고 한도를 다시 정한다
- [ ] **메모리 합계가 표 안이다.** `kubectl top pods -A`, 노드에서 `free -m`. ADR 012 5절 표와 다르면 표를 실제 값으로 고친다
- [ ] **재시작 0.** `kubectl -n dreamapt get pods`의 RESTARTS. backend가 재시작했으면 `kubectl -n dreamapt describe pod -l app.kubernetes.io/name=backend`에서 probe 실패인지 본다
- [ ] **첫 daily 수집 뒤** Job 종료 코드(`kubectl -n dreamapt get jobs`)와 `BATCH_JOB_EXECUTION`의 시작 시각이 KST인지
- [ ] **인증서 만료일.** ACME email을 적지 않아 만료 안내 메일이 오지 않는다. `kubectl -n dreamapt get certificate dreamapt-tls -o jsonpath='{.status.notAfter}'`. cert-manager가 만료 30일 전에 갱신한다

---

## 운영 메모

### 주 1회 백업 내려받기

백업 PVC는 노드 디스크(local-path)에 있다. 서버 디스크를 잃으면 같이 잃으므로 PC로 사본을 받는다.
k3s local-path 폴더는 root만 들어갈 수 있어서 ubuntu 계정의 `scp`로는 읽지 못한다. `ssh`로 `sudo cat`을 실행해 출력을 PC 파일로 받는다.

```bash
# 1) 백업 PVC의 노드 경로
PV=$(kubectl -n dreamapt get pvc postgres-backup -o jsonpath='{.spec.volumeName}')
kubectl get pv "$PV" -o jsonpath='{.spec.hostPath.path}{.spec.local.path}'; echo

# 2) PC(Git Bash)에서: 파일 이름을 보고 최신 것을 받는다
B='<위 경로>'
ssh <서버> "sudo ls -l '$B'"                 # dreamapt-YYYYMMDD-HHMM.dump (.tmp는 만드는 중인 것이라 받지 않는다)
F='dreamapt-YYYYMMDD-HHMM.dump'
mkdir -p /c/dreamapt-backup/server
ssh <서버> "sudo cat '$B/$F'" > "/c/dreamapt-backup/server/$F"

# 3) 온전한지 확인
ssh <서버> "sudo sha256sum '$B/$F'"; sha256sum "/c/dreamapt-backup/server/$F"   # 두 값이 같아야 한다
docker exec -i dreamapt-postgres pg_restore -f /dev/null < "/c/dreamapt-backup/server/$F" && echo OK   # 끝까지 읽힌다
docker exec -i dreamapt-postgres pg_restore -l < "/c/dreamapt-backup/server/$F" | head -8         # 만든 시각·DB 이름
```
- `ssh -t`는 쓰지 않는다. 터미널이 붙으면 줄바꿈이 바뀌어 바이너리 파일이 깨진다
- 서버의 `sudo`가 비밀번호를 물으면 2)가 멈춘다. 그때는 서버에서 `sudo install -m 600 -o ubuntu "$B/$F" ~/"$F"`로 홈에 복사하고 `scp <서버>:"$F" ...`로 받은 뒤 서버의 사본을 지운다
- `pg_restore -l`은 앞쪽 목차만 읽으므로 잘린 파일도 통과한다. 잘렸는지는 `sha256sum`과 `-f /dev/null`(전체 읽기)로 본다. 로컬 compose DB 컨테이너가 떠 있어야 하고, 서버와 같은 이미지(PostgreSQL 17)라 형식이 맞는다

### 관리 API

Ingress에서 막혀 있으므로 port-forward로 백엔드에 직접 붙는다.

```bash
kubectl -n dreamapt port-forward svc/backend 18080:8080
# 다른 창에서 http://localhost:18080 (관리자 지정은 CLAUDE.md의 psql 명령을 postgres-0에서)
```

### 백업에서 복원

5-2와 같다. 덤프 파일만 서버 백업으로 바꾼다. 복원 전에 `kubectl -n dreamapt scale deploy/backend --replicas=0`으로 백엔드를 내리고, 끝나면 1로 올린다.
