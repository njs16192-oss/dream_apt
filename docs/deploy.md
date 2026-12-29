# 서버 배포 순서 (k3s, dreamapt.dev)

처음 한 번 서버에 올리는 순서다. 구조와 이유는 [ADR 012](adr/012-deploy.md), 매니페스트는 [`infra/k8s`](../infra/k8s)에 있다.
**평소 배포는 손으로 하지 않는다.** main에 머지하면 CI가 `deploy` 브랜치에 이미지 태그를 커밋하고 ArgoCD가 서버에 반영한다 ([배포 확인](#배포-확인)). 아래 1~9단계는 서버를 처음 만들거나 새로 만들 때만 쓴다. 이미 앱이 돌고 있는 서버에 ArgoCD만 붙일 때는 9단계만 한다.

> **`kubectl apply -k infra/k8s`를 쓰지 않는다.** main의 이미지 태그는 갱신되지 않아서(ADR 012 5절 PR 7a) 옛 이미지로 돌아간다. 손으로 적용할 때는 늘 `deploy` 브랜치 기준의 `$K`를 쓴다.
> ```bash
> K='https://github.com/njs16192-oss/dream_apt//infra/k8s?ref=deploy'
> ```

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
| 9 | ArgoCD 설치와 연결 |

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

이 파일은 이미지가 없어서 kustomize를 거치지 않아도 되고, main의 것을 그대로 써도 된다 (3단계의 `namespace.yaml`도 같다).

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
K='https://github.com/njs16192-oss/dream_apt//infra/k8s?ref=deploy'
kubectl apply -k "$K" -l app.kubernetes.io/name=postgres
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
# staging 인증서로 먼저 확인하려고 issuer만 바꿔서 적용한다 (6-2에서 production으로)
kubectl kustomize "$K" | sed 's/cluster-issuer: letsencrypt-production/cluster-issuer: letsencrypt-staging/' |
  kubectl apply -l 'app.kubernetes.io/name in (backend,frontend,ingress,letsencrypt)' -f -
kubectl -n dreamapt rollout status deploy/backend --timeout=6m
kubectl -n dreamapt logs deploy/backend | grep -E "Migrating|Successfully applied|up to date|Started"
kubectl -n dreamapt get certificate,ingress
```

- 백엔드는 시작이 느리다 (JVM + Flyway, 1 OCPU). startup probe가 5분까지 기다린다
- 인증서는 staging으로 먼저 받는다. Git의 파일은 production이라 위 명령이 적용할 때만 바꾼다. `kubectl -n dreamapt get certificate dreamapt-tls`가 `READY True`가 될 때까지 1~2분. 안 되면 `kubectl -n dreamapt describe certificaterequest,order,challenge`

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

staging 확인이 끝나면 Git에 있는 그대로(production) 다시 적용한다.

```bash
kubectl apply -k "$K" -l app.kubernetes.io/name=ingress
# staging 인증서를 지워야 새로 받는다
kubectl -n dreamapt delete secret dreamapt-tls
kubectl -n dreamapt get certificate dreamapt-tls -w   # READY True
curl -sv https://$H/ -o /dev/null 2>&1 | grep -i issuer   # Let's Encrypt (STAGING 없음)
```

이제 브라우저로 `https://dreamapt.dev`를 연다. 가입·로그인·관심단지까지 해 본다 (Secure 쿠키는 https에서만 실린다).

## 7. CronJob

```bash
kubectl apply -k "$K" -l 'app.kubernetes.io/name in (backup,collect-daily,collect-weekly)'
kubectl -n dreamapt get cronjob

# 백업을 바로 한 번 돌려 본다
kubectl -n dreamapt create job backup-manual-$(date +%s) --from=cronjob/postgres-backup
kubectl -n dreamapt logs -l app.kubernetes.io/name=backup --tail=5   # 새 dreamapt-YYYYMMDD-HHMM.dump

# 마지막으로 전체를 한 번 적용하고 차이가 없는지 본다
kubectl apply -k "$K"
kubectl diff -k "$K"   # 출력 없음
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
  `LAST`가 `OOMKilled`면 `infra/k8s/backend-env.yaml`의 `JAVA_TOOL_OPTIONS`를 `-XX:MaxRAMPercentage=65`로 낮추는 PR을 머지한다 (수집 CronJob도 같은 ConfigMap을 쓴다). ConfigMap만 바뀌면 Pod가 다시 뜨지 않으므로, 반영된 뒤 `kubectl -n dreamapt rollout restart deploy/backend`를 한다. 낮춰도 나면 힙 사용량을 보고 한도를 다시 정한다
- [ ] **메모리 합계가 표 안이다.** `kubectl top pods -A`, 노드에서 `free -m`. ADR 012 5절 표와 다르면 표를 실제 값으로 고친다
- [ ] **재시작 0.** `kubectl -n dreamapt get pods`의 RESTARTS. backend가 재시작했으면 `kubectl -n dreamapt describe pod -l app.kubernetes.io/name=backend`에서 probe 실패인지 본다
- [ ] **첫 daily 수집 뒤** Job 종료 코드(`kubectl -n dreamapt get jobs`)와 `BATCH_JOB_EXECUTION`의 시작 시각이 KST인지
- [ ] **인증서 만료일.** ACME email을 적지 않아 만료 안내 메일이 오지 않는다. `kubectl -n dreamapt get certificate dreamapt-tls -o jsonpath='{.status.notAfter}'`. cert-manager가 만료 30일 전에 갱신한다

## 9. ArgoCD 설치와 연결

앱이 떠 있는 상태에서 붙인다. ArgoCD는 이미 있는 리소스를 다시 만들지 않고 이어받는다. 연결할 때 `deploy`의 태그가 서버의 태그와 같으면 Pod도 다시 뜨지 않는다 (로컬 k3s에서 확인).

```bash
# 0) 연결하면 바뀔 내용. 주석(annotation)만 다르거나 출력이 없어야 한다. 이미지 태그가 다르면 연결할 때 그 앱이 다시 뜬다
K='https://github.com/njs16192-oss/dream_apt//infra/k8s?ref=deploy'
kubectl diff -k "$K"

# 1) 설치 (v3.6.7). 일반 apply는 ApplicationSet CRD가 커서 실패하므로 --server-side를 쓴다
kubectl apply -k infra/argocd --server-side --force-conflicts
kubectl -n argocd rollout status deploy/argocd-server --timeout=5m
kubectl -n argocd rollout status deploy/argocd-repo-server --timeout=5m
kubectl -n argocd rollout status sts/argocd-application-controller --timeout=5m
kubectl -n argocd get pods   # 4개 Running (dex·notifications·applicationset은 0개로 꺼 둠)

# 2) 메모리를 보고 여유가 있으면 연결한다
kubectl top node; kubectl -n argocd top pods

# 3) 연결. 적용하면 바로 자동 동기화가 시작된다
kubectl apply -f infra/argocd/application.yaml
kubectl -n argocd get app dreamapt -w   # Synced / Healthy
```

- `Synced`인데 `Progressing`이 오래 가면 아직 준비되지 않은 리소스가 있는 것이다. 백업 PVC는 백업이 한 번 돌 때까지 `Pending`이라 그렇게 보일 수 있다

### 화면(UI)과 첫 비밀번호

Ingress로 열지 않는다. port-forward로만 본다.

```bash
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d; echo
kubectl -n argocd port-forward svc/argocd-server 18443:443
# 다른 창에서 https://localhost:18443 (자체 서명 인증서라 브라우저 경고를 넘어간다). 사용자 admin
```

첫 로그인 뒤 User Info → Update Password에서 비밀번호를 바꾸고, 첫 비밀번호 Secret을 지운다.

```bash
kubectl -n argocd delete secret argocd-initial-admin-secret
```

---

## 운영 메모

### 배포 확인

main 머지 → CI → `Release images`(이미지 2개 → `deploy` 커밋) → ArgoCD가 2~3분 안에 반영한다. backend 태그가 바뀐 배포는 1~2분 멈춘다 (Recreate).

```bash
git fetch origin deploy && git log -3 origin/deploy          # 무엇이 배포됐나 (Main-SHA, 앱별 태그)
kubectl -n argocd get app dreamapt                            # Synced / Healthy
kubectl -n argocd get app dreamapt -o jsonpath='{.status.sync.revision}'; echo   # origin/deploy와 같은 커밋
kubectl -n dreamapt get deploy -o wide                        # 실제 이미지

# 기다리지 않고 바로 Git을 보게 하기
kubectl -n argocd annotate app dreamapt argocd.argoproj.io/refresh=normal --overwrite
```

- 서버에서 손으로 바꾼 것(`scale`, `edit`, 옛 태그 apply)은 몇 초 안에 Git대로 되돌아간다 (`selfHeal: true`). 바꾸고 싶으면 main에 PR로 고친다. `rollout restart`는 되돌리지 않는다
- **Git에서 매니페스트를 지워도 서버 것은 남고 `OutOfSync`로 보인다** (`prune: false`). 확인한 뒤 `kubectl delete`로 직접 지운다
- 메모리·이미지 받기 실패 같은 것은 `kubectl -n dreamapt describe pod`로 본다. ArgoCD는 적용까지만 한다
- 배포가 안 올라오면 GitHub Actions `Release images`의 `deploy` job부터 본다. push가 5번 모두 거절되면 job이 실패로 끝난다

### 롤백

`deploy` 브랜치의 태그를 되돌린다. ArgoCD 화면의 Rollback은 자동 동기화가 켜져 있으면 쓸 수 없다.

```bash
git fetch origin deploy
git worktree add ../dreamapt-deploy deploy     # deploy를 옆 폴더에 꺼낸다
cd ../dreamapt-deploy && git pull

# 태그나 매니페스트가 바뀐 커밋만 본다. 문서만 고친 머지는 빈 커밋이라 되돌릴 것이 없다
git log --oneline -5 -- infra/k8s
git revert --no-edit <문제가 된 커밋>
# 그 뒤의 배포와 충돌하면 git revert --abort 하고, infra/k8s/kustomization.yaml의 그 앱 newTag를 옛 SHA로 고쳐 커밋한다
#   (메시지에 Main-SHA는 적지 않는다)

git push origin deploy
cd - && git worktree remove ../dreamapt-deploy
```

**다음 머지 때 어떻게 되나**
- **이미지 태그**: 되돌린 앱의 코드가 main에서 다시 바뀔 때까지 옛 태그가 유지된다. 다른 앱이나 문서만 바뀐 머지는 건드리지 않는다. 그 앱의 코드가 바뀌면 새 태그가 되므로, **고치는 커밋을 먼저 머지해야 한다.** 문제의 코드가 남은 채 그 앱의 다른 곳을 고치면 문제도 다시 배포된다
- **매니페스트**: 매번 main의 `infra/k8s`로 덮인다. 매니페스트가 문제였으면 main에서도 되돌려야 한다
- **DB**: 되돌아가지 않는다. 문제의 배포에 Flyway 마이그레이션이 있었으면 옛 코드가 새 스키마에서 도는지 먼저 본다

### ArgoCD 잠시 끄기

DB 복원처럼 손으로 바꾼 상태를 유지해야 할 때 쓴다. 끄지 않으면 `scale --replicas=0`이 몇 초 만에 되돌아간다.

```bash
# 끄기
kubectl -n argocd patch app dreamapt --type merge -p '{"spec":{"syncPolicy":{"automated":{"enabled":false}}}}'
# 지금 상태
kubectl -n argocd get app dreamapt -o jsonpath='{.spec.syncPolicy.automated}'; echo
# 다시 켜기. 그동안 손으로 바꾼 것은 Git대로 돌아간다
kubectl -n argocd patch app dreamapt --type merge -p '{"spec":{"syncPolicy":{"automated":{"enabled":true}}}}'
```

**`kubectl apply -f infra/argocd/application.yaml`로는 다시 켜지지 않는다.** 파일에 `enabled`가 없어서 `false`가 그대로 남는다. 꺼 둔 동안에는 머지해도 배포되지 않으니 켜는 것을 잊지 않는다.

### ArgoCD 지우기 (서비스는 그대로)

Application을 **먼저** 지우고 ArgoCD를 지운다.

```bash
# finalizer가 없어야 한다 (출력 없음). 있으면 하위 리소스까지 지워진다
kubectl -n argocd get app dreamapt -o jsonpath='{.metadata.finalizers}'; echo
kubectl -n argocd delete app dreamapt
kubectl -n dreamapt get pods                  # 그대로 있다
kubectl delete -k infra/argocd                # argocd 네임스페이스와 CRD까지
```

- **화면에서 지울 때는 꼭 Non-cascading을 고른다.** 다른 방식은 finalizer를 붙여 backend·frontend·Ingress까지 지운다. 명령으로 지우는 쪽을 권한다
- 잘못 지워도 Namespace, postgres StatefulSet, 백업 PVC는 `Delete=false` 주석 때문에 남는다. postgres 데이터 PVC(`data-postgres-0`)는 StatefulSet이 만든 것이라 Git에도 ArgoCD 관리 대상에도 없고, 역시 남는다
- **`kubectl delete ns dreamapt`는 이 주석으로 막지 못한다.** 데이터 PVC와 백업 PVC가 함께 지워지고, local-path는 노드의 파일까지 지운다
- 지운 뒤에는 자동 배포가 없다. 손으로 적용할 때는 `kubectl apply -k "$K"`(deploy 기준)를 쓴다

### 프론트 nginx 오류 원인 찾기

요청 오류 로그는 개인정보 때문에 꺼 두었다(`error_log ... emerg`, ADR 011 개인정보 처리방침). 먼저 같은 이미지를 로컬에서 띄워 재현하고, 서버에서만 나는 오류면 `frontend/nginx.conf`의 `emerg`를 `error`로 바꾸는 PR을 머지했다가 원인을 찾으면 바로 되돌린다. 그동안은 로그에 이메일이 든 주소가 남을 수 있다.

### 주 1회 백업 내려받기

백업 PVC는 노드 디스크(local-path)에 있다. 서버 디스크를 잃으면 같이 잃으므로 PC로 사본을 받는다.
k3s local-path 폴더는 root만 들어갈 수 있어서 ubuntu 계정의 `scp`로는 읽지 못한다. `ssh`로 `sudo cat`을 실행해 출력을 PC 파일로 받는다.

```bash
# 1) 백업 PVC의 노드 경로
PV=$(kubectl -n dreamapt get pvc postgres-backup -o jsonpath='{.spec.volumeName}')
kubectl get pv "$PV" -o jsonpath='{.spec.hostPath.path}{.spec.local.path}'; echo

# 2) PC(Git Bash)에서: 최신 백업을 받는다
export MSYS_NO_PATHCONV=1
vm() { /c/Windows/System32/OpenSSH/ssh.exe -i '<SSH 개인 키 경로, C:/... 형식>' ubuntu@'<서버 IP>' "$@"; }
B='<위 경로>'
F=$(vm "sudo ls '$B'" | grep '^dreamapt-.*\.dump$' | sort | tail -1); echo "$F"   # 이름순 마지막 = 최신. 만드는 중인 .tmp는 빠진다. 비어 있으면 멈춘다
mkdir -p /c/dreamapt-backup/server
vm "sudo cat '$B/$F'" > "/c/dreamapt-backup/server/$F"

# 3) 온전한지 확인
vm "sudo sha256sum '$B/$F'"; sha256sum "/c/dreamapt-backup/server/$F"   # 두 값이 같아야 한다
docker exec -i dreamapt-postgres pg_restore -f /dev/null < "/c/dreamapt-backup/server/$F" && echo OK   # 끝까지 읽힌다
docker exec -i dreamapt-postgres pg_restore -l < "/c/dreamapt-backup/server/$F" | head -8         # 만든 시각·DB 이름
```
- `vm`은 Windows의 `ssh.exe`를 부른다. Git Bash의 `ssh`는 PowerShell과 `known_hosts`가 달라 호스트 키를 다시 물을 수 있다
- **백업에는 회원 이메일과 비밀번호 해시가 들어 있다.** 레포나 공유 폴더에 두지 않는다
- `ssh -t`는 쓰지 않는다. 터미널이 붙으면 줄바꿈이 바뀌어 바이너리 파일이 깨진다
- 서버의 `sudo`가 비밀번호를 물으면 2)가 멈춘다. 그때는 서버에서 `sudo install -m 600 -o ubuntu "$B/$F" ~/"$F"`로 홈에 복사하고 `scp <서버>:"$F" ...`로 받은 뒤 서버의 사본을 지운다
- `pg_restore -l`은 앞쪽 목차만 읽으므로 잘린 파일도 통과한다. 잘렸는지는 `sha256sum`과 `-f /dev/null`(전체 읽기)로 본다. 로컬 compose DB 컨테이너가 떠 있어야 하고, 서버와 같은 이미지(PostgreSQL 17)라 형식이 맞는다

**오래된 사본 지우기.** PC 사본은 30일이 지나면 지운다. 탈퇴한 회원의 정보가 사본에 남기 때문이다. 처리방침(`/privacy`)에는 최대 60일로 적었다. 매주 받을 때 하고, 몇 주 걸러도 60일은 넘기지 않는다.
방금 받은 파일이 위 3)을 통과한 뒤에 한다. 가장 최근 파일 하나는 항상 남기므로, 그 파일이 깨졌으면 쓸 수 있는 사본이 없어진다.

```bash
# 파일 이름의 날짜 기준. server 폴더의 dreamapt-YYYYMMDD-HHMM.dump만 본다 (위 폴더와 하위 폴더는 보지 않는다)
old_dumps() {
  local cutoff f d
  cutoff=$(date -d '30 days ago' +%Y%m%d)
  find /c/dreamapt-backup/server -maxdepth 1 -type f -name 'dreamapt-*.dump' \
    | grep -E '/dreamapt-[0-9]{8}-[0-9]{4}\.dump$' | sort | sed '$d' \
    | while IFS= read -r f; do   # sed '$d': 가장 최근 파일은 뺀다
        d=${f##*/dreamapt-}; d=${d%%-*}
        if [ "$d" -lt "$cutoff" ]; then echo "$f"; fi
      done
}

# 1) 지울 목록을 본다. 아무것도 안 나오면 지울 것이 없다
old_dumps

# 2) 목록이 맞으면 지운다
old_dumps | while IFS= read -r f; do rm -v -- "$f"; done
```
- 60일 가까이 새 백업을 받지 못하면 남겨 둔 마지막 파일이 약속한 기간을 넘긴다. 그 전에 새로 받거나 그 파일도 지운다

**되살려 보기.** 받은 파일이 실제로 복원되는지 로컬 컨테이너의 임시 DB `restore_test`에서 본다. 로컬 `dreamapt` DB는 건드리지 않는다. 위 2)와 같은 창에서 한다 (`$F`와 `MSYS_NO_PATHCONV`를 이어서 쓴다).

```bash
docker exec dreamapt-postgres psql -U dreamapt -d postgres -c "CREATE DATABASE restore_test TEMPLATE template0"
docker exec -i dreamapt-postgres pg_restore -U dreamapt -d restore_test --no-owner --exit-on-error < "/c/dreamapt-backup/server/$F" && echo OK
docker exec dreamapt-postgres psql -U dreamapt -d restore_test -c "select (select count(*) from apt_complex) complex, (select count(*) from apt_trade) trade, (select count(*) from new_high_event) new_high, (select max(version::int) from flyway_schema_history) flyway"
# 끝나면 restore_test만 지운다
docker exec dreamapt-postgres psql -U dreamapt -d postgres -c "DROP DATABASE restore_test"
```
- 백업(03:00)이 수집(06:00)보다 앞이라, 오늘 백업의 거래 수는 지금 서버보다 적은 것이 정상이다

### 관리 API

Ingress에서 막혀 있으므로 port-forward로 백엔드에 직접 붙는다.

```bash
kubectl -n dreamapt port-forward svc/backend 18080:8080
# 다른 창에서 http://localhost:18080 (관리자 지정은 CLAUDE.md의 psql 명령을 postgres-0에서)
```

### 백업에서 복원

1. **ArgoCD 자동 동기화를 끈다** ([ArgoCD 잠시 끄기](#argocd-잠시-끄기)). 끄지 않으면 복원 중에 backend가 다시 뜬다
2. backend를 내린다: `kubectl -n dreamapt scale deploy/backend --replicas=0`. 수집·백업 CronJob 시각(03:00, 06:00, 일요일 07:00)도 피한다
3. 5-2대로 복원한다. 덤프 파일만 서버 백업으로 바꾼다
4. 행 수를 확인한 뒤 자동 동기화를 다시 켠다. backend는 ArgoCD가 1개로 되돌린다
