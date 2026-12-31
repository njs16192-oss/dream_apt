# 012. 배포: Oracle Cloud 단일 노드 k3s + 같은 도메인 + GitOps(ArgoCD) + 로그인 횟수 제한

- 상태: 확정
- 날짜: 2026-12-07
- 관련: [ADR 006](006-batch-execution.md) (batch 프로필·CronJob·종료 코드·`COLLECT_STALE_RUNNING_AFTER`), [ADR 009](009-ci.md) (CI), [ADR 011](011-auth-watchlist-alerts.md) (세션 쿠키·CSRF·Secure)

## 결정 요약

| 항목 | 결정 |
|---|---|
| 서버 | Oracle Cloud Always Free, Japan Central(Osaka), ARM `VM.Standard.A1.Flex` 2 OCPU · 12 GB, Ubuntu 24.04, 부트 볼륨 100 GB. 계정은 PAYG로 전환해 유휴 회수를 막는다 (무료 한도 안이면 0원). 자리가 없으면 Hetzner CAX21 (arm64라 이미지를 그대로 씀). **실제 VM은 1 OCPU · 6 GB다** (5절 자원) |
| 도메인 | 직접 구매해서 Cloudflare DNS에 연결. A 레코드 → VM 공인 IP. 이름은 구현 때 정해 5절에 기록 |
| 클러스터 | 단일 노드 k3s. 기본 Traefik을 Ingress로 쓰고, HTTPS는 cert-manager + Let's Encrypt |
| 경로 공개 | Ingress 하나에서 `/api` → 백엔드, 나머지 → 프론트(nginx, SPA fallback). 80으로 오면 443으로 넘긴다. `/api/admin/**`과 `/actuator/health`는 Ingress 경로를 만들지 않는다. 관리 작업은 `kubectl port-forward`로 하고, health는 probe 전용. Swagger UI와 public API 문서는 지금처럼 공개 |
| 열린 포트 | 바깥에 여는 포트는 22·80·443뿐. k8s API(6443)는 열지 않고 PC에서 SSH 터널로 `kubectl`을 쓴다 |
| DB | 클러스터 안 PostGIS StatefulSet(`postgis/postgis:17-3.5`, 로컬과 같은 이미지) + PVC. 초기 데이터는 로컬 DB를 `pg_dump`로 떠서 복원 (API 한도 절약) |
| 백업 | 매일 `pg_dump` CronJob으로 7일치 보관, 주 1회 PC로 내려받기 |
| 비밀값 | 서버에서 `kubectl create secret`으로 직접 만들고, Git에는 Secret 이름만 둔다 |
| 이미지 | backend(JRE 17), frontend(nginx) 2개. arm64, GHCR, 태그 = 커밋 SHA. GitHub Actions ARM 러너에서 빌드 (공개 레포 무료) |
| 배포 | ArgoCD가 레포의 `infra/k8s`(kustomize)를 감시. main 머지 → 이미지 빌드 → CI가 `infra/k8s`의 이미지 태그를 **`deploy` 브랜치**에 커밋 → ArgoCD가 `deploy`를 보고 반영 (main은 보호돼 있어 CI가 커밋할 수 없다, 5절 PR 7a) |
| 수집 배치 | ADR 006 그대로 같은 이미지를 batch 프로필로 CronJob 실행. daily는 매일 새벽, weekly는 일요일 새벽. `timeZone: Asia/Seoul`, `concurrencyPolicy: Forbid`, `backoffLimit: 0`, `activeDeadlineSeconds` < `COLLECT_STALE_RUNNING_AFTER`(2h) |
| 횟수 제한 | 앱 안 필터 + Bucket4j(메모리). 로그인: IP당 1분 10회, 이메일당 15분 실패 5회 (성공하면 그 이메일의 실패 카운트를 초기화). 가입: IP당 1시간 5회. 넘으면 429 ProblemDetail + `Retry-After` |
| 프록시 뒤 설정 | `server.forward-headers-strategy: framework` (클라이언트 IP 판단, https 주소 생성) |
| 자원 | 모든 Pod에 메모리 한도. 백엔드는 768 MiB + `-XX:MaxRAMPercentage=75`, 1개만 띄운다 (Flyway는 지금처럼 앱 시작 때 실행) |

---

## 1. 배경

지금은 로컬에서 수집·조회·인증·관심단지·알림이 모두 돈다. 8단계는 이것을 인터넷에 올린다. 5단계 리뷰에서 "배포 전 필수"로 남긴 항목이 하나 있다. 로그인·가입 횟수 제한이다 (ADR 011 3절 한계: 비밀번호 대입 공격을 막지 못한다).

원칙은 세 가지다.
- **한 사람이 서버 비용 0원(도메인만 유료)으로 운영할 수 있어야 한다.** 포트폴리오라 트래픽은 적고, 매달 돈이 나가면 오래 켜 두기 어렵다
- **로컬과 같은 이미지·같은 설정 방식을 쓴다.** DB 이미지, batch 프로필, `${ENV_NAME:기본값}` 설정을 그대로 쓴다
- **기술 스택에 예정으로 적은 k3s·ArgoCD를 실제로 써 본다.** 학습 목적도 있다

정할 것은 다음과 같다.
- 어디에 띄우나 (서버, 클러스터)
- 무엇을 바깥에 여나 (도메인, 경로, 포트)
- DB와 백업, 비밀값
- 코드가 서버까지 가는 길 (이미지, 배포)
- 수집 배치를 어떻게 돌리나
- 로그인·가입 횟수 제한

## 2. 결정 근거

### ① 서버: Oracle Cloud Always Free (PAYG 전환)

| 후보 | 장점 | 단점 |
|---|---|---|
| **Oracle Cloud Always Free, ARM** (선택) | 2 OCPU · 12 GB가 무료다. k3s + PostGIS + 백엔드(JVM)를 한 대에 올릴 수 있는 크기다 | 원하는 리전에 ARM 자리가 없을 때가 많다. 무료 계정은 유휴로 판단되면 회수될 수 있다 → PAYG로 전환해 막는다 (무료 한도 안이면 0원). 정책이 바뀐 적이 있다 (아래) |
| Hetzner CAX21 (대안) | 자리를 구하기 쉽고 안정적이다. arm64라 같은 이미지를 그대로 쓴다 | 매달 비용이 든다 |
| 관리형 PaaS (Render, Fly.io 등) | 서버 관리가 없다 | 무료 등급은 메모리가 작아 JVM + PostGIS가 어렵다. k3s·ArgoCD를 써 볼 수 없다 |

- **리전은 Japan Central(Osaka)다.** 한국 사용자에게 가깝다
- **2026-06-15에 Always Free ARM 한도가 4 OCPU · 24 GB에서 2 OCPU · 12 GB로 줄었다.** 그래서 한도를 꽉 채운 2 OCPU · 12 GB 한 대로 정한다. 무료 정책은 또 바뀔 수 있다 (3절)
- **같은 이미지가 Hetzner에서도 돈다.** 이미지를 arm64로 만들고 설정을 모두 k8s 매니페스트에 두므로, 서버를 옮겨도 k3s 설치 → ArgoCD 연결 → DB 복원만 하면 된다

### ② 클러스터: 단일 노드 k3s

| 후보 | 장점 | 단점 |
|---|---|---|
| **k3s 단일 노드** (선택) | 가벼운 k8s다. Ingress(Traefik)와 로드밸런서가 기본으로 들어 있다. CronJob·probe·메모리 한도·ArgoCD를 k8s 방식 그대로 쓴다 | docker compose보다 배울 것이 많다. 컨트롤 플레인이 메모리를 조금 쓴다 |
| docker compose | 로컬과 거의 같고 단순하다 | 스케줄 실행(cron), 재시작 정책, 무중단 교체, GitOps를 따로 만들어야 한다 |
| 관리형 k8s (OKE 등) | 컨트롤 플레인을 관리해 준다 | 무료 한도 밖의 비용이 생기거나 노드가 더 필요하다 |

- **Ingress는 k3s 기본 Traefik을 그대로 쓴다.** 따로 nginx-ingress를 설치하지 않는다
- **HTTPS는 cert-manager + Let's Encrypt다.** 인증서 발급과 갱신을 클러스터가 알아서 한다
- **바깥에 여는 포트는 22(SSH)·80·443뿐이다.** k8s API(6443)는 열지 않는다. PC에서는 SSH 터널(`ssh -L 6443:localhost:6443`)로 `kubectl`을 쓴다. API 서버를 인터넷에 열어 두면 인증 취약점이 곧 클러스터 전체의 위험이 된다
- **Oracle은 두 군데를 다 열어야 한다.** 클라우드 쪽 보안 목록(Security List)과 VM 안 Ubuntu 방화벽(iptables)이다. Oracle의 Ubuntu 이미지는 iptables에 22 말고는 막는 규칙이 들어 있다. 그래서 보안 목록만 열면 80·443이 계속 막힌다

### ③ 같은 도메인과 경로 공개 범위

| 후보 | 장점 | 단점 |
|---|---|---|
| **같은 도메인, 경로로 나누기** (선택) | 브라우저 입장에서 같은 출처라 CORS가 없다. ADR 011의 쿠키(SameSite=Lax, Secure)와 CSRF 쿠키가 그대로 동작한다. 로컬 Vite 프록시(`/api` → 8080)와 같은 모양이다 | 프론트와 백엔드가 같은 Ingress를 나눠 쓴다 |
| 하위 도메인 나누기 (`api.` + `www.`) | 각각 따로 둘 수 있다 | CORS 설정이 필요하다. 쿠키 도메인과 SameSite를 다시 따져야 한다 |

- **도메인은 직접 사서 Cloudflare DNS에 연결한다.** A 레코드가 VM 공인 IP를 가리킨다. 도메인 이름은 구현 때 정해 5절에 적는다
- **Ingress 하나에서 `/api` → 백엔드, 나머지 → 프론트(nginx)다.** nginx는 없는 경로를 `index.html`로 돌려준다 (SPA fallback). 그래야 `/complexes/…` 같은 주소로 바로 들어오거나 새로고침해도 화면이 뜬다
- **80으로 오면 443으로 넘긴다.** ADR 011의 세션 쿠키는 Secure라서 HTTPS에서만 실린다. HTTP로 들어온 사용자는 로그인해도 쿠키가 실리지 않아 로그인이 안 된 것처럼 보인다
- **`/api/admin/**`은 Ingress에 경로를 만들지 않는다.** 앱이 이미 ADMIN만 허용하지만(ADR 011), 관리 API는 바깥에서 쓸 일이 없으므로 한 겹 더 막는다. 관리 작업(수집 실행, 지오코딩)은 `kubectl port-forward`로 백엔드에 직접 붙어서 한다
- **`/actuator/health`도 바깥에 열지 않는다.** k8s probe는 Pod IP로 직접 묻기 때문에 Ingress가 필요 없다
- **Swagger UI와 public API 문서는 지금처럼 공개한다.** 포트폴리오로 보여 주려는 것이다. admin 그룹 문서는 운영에서 꺼져 있다 (`API_DOCS_ADMIN_ENABLED` 기본 false)

### ④ DB: 클러스터 안 PostGIS StatefulSet

| 후보 | 장점 | 단점 |
|---|---|---|
| **클러스터 안 StatefulSet + PVC** (선택) | 로컬과 같은 이미지(`postgis/postgis:17-3.5`)라 확장·버전 차이가 없다. 추가 비용이 없다 | 백업·업그레이드를 직접 한다. 서버와 운명을 같이한다 |
| 관리형 DB (Oracle Autonomous 등) | 백업·패치를 관리해 준다 | PostGIS를 그대로 쓸 수 없거나 무료 한도 밖이다 |
| VM에 직접 설치 (apt) | k8s를 거치지 않아 단순하다 | 배포·설정이 k8s 매니페스트 밖으로 빠진다. 서버를 옮길 때 따로 챙겨야 한다 |

- **StatefulSet + PVC다.** k3s 기본 local-path 저장소를 쓰므로 데이터는 VM 부트 볼륨(100 GB)에 있다
- **초기 데이터는 로컬 DB를 `pg_dump`로 떠서 복원한다.** 2020-01부터 다시 수집하면 공공데이터 API 일일 한도를 며칠 동안 다 쓴다. 로컬 DB에는 이미 수집·지오코딩이 끝난 데이터가 있다
- **백업은 매일 `pg_dump` CronJob이다.** 7일치를 보관하고 오래된 것은 지운다. 주 1회 PC로 내려받아 서버 밖에 사본을 둔다

### ⑤ 비밀값: `kubectl create secret`

| 후보 | 장점 | 단점 |
|---|---|---|
| **서버에서 `kubectl create secret`** (선택) | 비밀값이 Git에 아예 들어가지 않는다. 도구가 필요 없다 | 서버를 새로 만들면 손으로 다시 넣어야 한다. GitOps로 관리되지 않는다 |
| Sealed Secrets / SOPS | 암호화한 비밀값을 Git에 두고 GitOps로 관리한다 | 컨트롤러·키 관리가 늘어난다. 비밀값이 몇 개(DB 비밀번호, API 키 3개)뿐이라 아직 이득이 적다 |

- Git의 매니페스트에는 Secret **이름**과 키만 적고 (`envFrom`/`secretKeyRef`), 값은 서버에서 만든다
- ArgoCD가 이 Secret을 관리하지 않게 한다 (Git에 없으므로 지우지도 않는다)

### ⑥ 이미지와 배포 (GitOps)

**이미지**
- backend(JRE 17)와 frontend(빌드 결과를 담은 nginx) 2개다. 백엔드 이미지 하나로 웹 앱과 수집 배치를 모두 돌린다 (⑦)
- arm64로 만든다. 서버가 ARM이다. GitHub Actions의 ARM 러너는 공개 레포에서 무료라 에뮬레이션(QEMU) 없이 빠르게 만든다
- 레지스트리는 GHCR이다. 레포와 권한이 묶여 있어 따로 계정이 필요 없다
- 태그는 커밋 SHA다. `latest`는 어떤 코드인지 알 수 없고, 같은 태그로 다시 올리면 k8s가 바뀐 것을 모른다

**배포 흐름**

| 후보 | 장점 | 단점 |
|---|---|---|
| **CI가 `infra/k8s` 이미지 태그를 커밋** (선택) | Git 기록만 보면 언제 무엇이 배포됐는지 안다. 도구가 늘지 않는다 | CI가 main에 커밋해야 한다. 브랜치 보호와 부딪힐 수 있다 |
| ArgoCD Image Updater | 레지스트리를 보고 태그를 알아서 바꾼다. CI가 커밋하지 않는다 | 컨트롤러가 하나 더 생긴다. 배포 기록이 Git 밖에 남을 수 있다 |
| CI가 `kubectl apply` (push 방식) | 단순하다 | 클러스터 접근 권한을 CI에 줘야 한다 (6443을 열거나 터널이 필요). 클러스터 상태와 Git이 어긋나도 모른다 |

- ArgoCD가 레포의 `infra/k8s`(kustomize)를 감시한다. main 머지 → CI가 이미지를 빌드해 GHCR에 올림 → CI가 kustomize의 이미지 태그를 새 SHA로 바꿔 커밋 → ArgoCD가 바뀐 것을 보고 반영한다
- ArgoCD는 클러스터 안에서 Git을 **가져가는**(pull) 방식이라 바깥에서 클러스터로 들어오는 길이 필요 없다. 6443을 닫아 둘 수 있는 이유다
- **커밋하는 곳은 main이 아니라 `deploy` 브랜치다 (2026-12-27 바꿈).** main은 ruleset 때문에 PR과 필수 체크 없이 커밋할 수 없다. 처음에는 막히면 Image Updater로 바꾸려 했지만, 보호되지 않은 브랜치를 따로 두면 도구를 늘리지 않고 위 선택을 그대로 지킬 수 있다. 비교와 동작은 5절 PR 7a

### ⑦ 수집 배치: CronJob

ADR 006의 결정(같은 이미지를 batch 프로필로 실행, 종료 코드로 성공·실패 구분)을 k8s CronJob으로 옮긴다.

| 설정 | 값 | 이유 |
|---|---|---|
| 일정 | daily 매일 새벽, weekly 일요일 새벽 | 정확한 시각은 구현 때 정해 5절에 적는다 |
| `timeZone` | `Asia/Seoul` | 기본은 UTC다. Job의 `baseDate` 기본값도 서울 기준 오늘이라 맞춘다 |
| `concurrencyPolicy` | `Forbid` | 앞 실행이 끝나지 않았으면 다음 실행을 건너뛴다. 같은 구·월을 동시에 대조하지 않게 한다 |
| `backoffLimit` | 0 | 실패하면 다시 돌리지 않는다. 한도 초과 같은 실패는 다시 돌려도 같다. 다음 일정에서 같은 범위를 다시 본다 (ADR 006) |
| `activeDeadlineSeconds` | `COLLECT_STALE_RUNNING_AFTER`(2h)보다 짧게 | Pod가 강제로 끝나면 Batch 메타 테이블에 `STARTED` 기록이 남는다. 앱은 2시간이 지난 `STARTED`를 실행 중으로 보지 않는다 (ADR 006). k8s가 먼저 끊어야, 다음 실행이 "이미 실행 중"으로 막히는 시간이 길어지지 않는다 |

웹 앱에서는 Job이 자동 실행되지 않으므로(ADR 006) 웹 앱 Deployment와 CronJob이 서로 부딪히지 않는다.

### ⑧ 로그인·가입 횟수 제한: 앱 안 필터 + Bucket4j

| 후보 | 장점 | 단점 |
|---|---|---|
| **앱 안 필터 + Bucket4j (메모리)** (선택) | 요청 본문의 이메일로 셀 수 있다. 로그인 성공·실패를 알 수 있다. MockMvc로 테스트할 수 있다. 응답을 다른 API처럼 ProblemDetail로 준다 | 카운터가 메모리라 재시작하면 0이고, 백엔드가 여러 개면 각자 센다 (3절) |
| Traefik RateLimit 미들웨어 | 앱 코드가 없다 | IP 단위만 된다. 본문(이메일)을 읽지 못하고 성공·실패를 구분하지 못한다. 로컬·CI에서 테스트할 수 없다 |
| Bucket4j + Redis | 재시작·여러 백엔드에도 카운터가 유지된다 | Redis를 띄워야 한다. 백엔드 1개에서는 이득이 없다 |

| 대상 | 기준 | 한도 |
|---|---|---|
| 로그인 | IP | 1분에 10회 |
| 로그인 | 이메일 (실패만) | 15분에 5회. 성공하면 그 이메일의 실패 카운트를 초기화 |
| 가입 | IP | 1시간에 5회 |

- **IP 기준은 여러 계정을 돌아가며 찌르는 공격을, 이메일 기준은 한 계정을 여러 IP로 찌르는 공격을 막는다.** 이메일 기준은 실패만 세므로 정상 사용자가 여러 번 로그인해도 막히지 않는다
- **넘으면 429 ProblemDetail + `Retry-After`(초)다.** 화면은 몇 초 뒤에 다시 하라고 안내할 수 있다
- 이메일 기준은 ADR 011처럼 소문자로 바꿔서 센다 (`A@x.com`과 `a@x.com`이 따로 세어지지 않게)

### ⑨ 프록시 뒤 설정과 자원

- **`server.forward-headers-strategy: framework`.** 앱 앞에 Traefik이 있으므로 앱이 보는 접속 IP는 Traefik이고, 요청은 http다. 이 설정을 켜면 `X-Forwarded-For`·`X-Forwarded-Proto`를 읽는다(표준 `Forwarded` 헤더가 있으면 그쪽을 먼저 읽는다. Traefik에서 지운다, 5절 PR 2 기록). 그래야 ⑧의 IP 기준이 실제 사용자 IP로 세고, 앱이 만드는 주소(Swagger 서버 주소 등)가 https가 된다
- **모든 Pod에 메모리 한도를 둔다.** 한 대(계획은 12 GB, 실제는 6 GB)에 k3s, ArgoCD, cert-manager, PostGIS, 백엔드, 프론트, 배치가 함께 있다. 한 Pod가 메모리를 다 쓰면 노드 전체가 흔들린다
- **백엔드는 768 MiB + `-XX:MaxRAMPercentage=75`다.** JVM 힙을 컨테이너 한도의 75%로 맞추고 나머지는 메타스페이스·스레드 등에 남긴다. 한도를 넘으면 k8s가 Pod를 죽이므로(OOMKilled) 힙을 한도보다 작게 둔다
- **백엔드는 1개만 띄운다.** Flyway 마이그레이션은 지금처럼 앱 시작 때 돈다. 하나뿐이라 여러 Pod가 동시에 마이그레이션하는 일이 없고, ⑧의 메모리 카운터도 하나다

## 3. 한계

- **횟수 제한 카운터는 메모리에 있다.** 백엔드가 재시작하면 0이 되고, 백엔드를 2개 이상 띄우면 각자 센다. 백엔드를 1개만 띄우고 재시작은 배포 때뿐이므로 받아들인다. 여러 개로 늘리면 Redis로 옮긴다
- **남이 내 이메일로 일부러 5번 틀리면 나도 잠깐 막힌다 (계정 잠그기 공격).** 고르게 채우기(refillGreedy)라 3분마다 1번씩 풀리므로 받아들인다
- **카운터 수에 상한(종류별 10만 키)이 있다.** 넘으면 오래 안 쓴 키부터 지워지므로, 아주 많은 이메일로 밀어내면 특정 이메일의 실패 카운트가 초기화될 수 있다. IP 한도(1분 10회) 때문에 IP가 아주 많아야 가능하므로 받아들인다
- **서버가 한 대다.** 서버가 죽으면 서비스도 멈춘다. DB 백업은 같은 디스크에 있고, 주 1회 PC에 사본을 둔다. 그래서 디스크를 잃으면 최대 1주일치 사용자 데이터(가입·관심단지·알림)를 잃을 수 있다. 거래 데이터는 다시 수집할 수 있다
- **무료 계정 정책이 바뀔 수 있다.** 실제로 2026-06에 ARM 한도가 절반으로 줄었다. 이미지가 arm64이고 설정이 모두 매니페스트에 있으므로 Hetzner 등으로 옮길 수 있게 둔다
- **비밀값은 서버에만 있다.** 서버를 새로 만들면 Secret을 손으로 다시 만들어야 한다

## 4. 범위 밖

| 항목 | 언제 |
|---|---|
| 모니터링 (지표·로그·알림) | 9단계 |
| 여러 노드, 여러 백엔드 (횟수 제한 카운터 공유 포함) | 트래픽이 늘면 |
| 무중단 DB 업그레이드 | 필요할 때. 지금은 백업 → 교체 → 복원 |
| Sealed Secrets / SOPS | 비밀값이 늘거나 서버를 자주 새로 만들 때 |
| 프론트 코드 분할 | 필요할 때 |
| 6단계 시뮬레이터 | 6단계 |

## 5. 구현 기록

### 횟수 제한과 프록시 뒤 설정 (PR 2)

- **필터 대신 `AuthController`가 부르는 서비스(`AuthRateLimiter`)로 했다.** 필터에서 이메일로 세려면 요청 본문(JSON)을 감싸서 두 번 읽어야 하고, 성공·실패도 응답 상태 코드로 짐작해야 한다. 컨트롤러는 이미 파싱된 `LoginRequest`와 인증 결과(`AuthenticationException`)를 알고 있다. 결정 근거(이메일로 세기, 성공·실패 구분, MockMvc 테스트, ProblemDetail 응답)는 그대로다
- **순서: IP 1회 소비 → 이메일 남은 실패 횟수 확인(소비 안 함) → 인증 → 실패면 이메일 1회 소비, 성공이면 이메일 카운트 제거.** 막힌 요청은 비밀번호 해시 비교까지 가지 않는다
- **IP와 이메일이 둘 다 막히면 `Retry-After`는 둘 중 긴 쪽이다.** 짧은 쪽만큼 기다렸다 다시 하면 또 막히기 때문이다
- **`refillGreedy`(고르게 채우기)다.** 평균 속도는 한꺼번에 채우기(`refillIntervally`)와 같지만, 막힌 사람이 기간 전체가 아니라 다음 1회가 찰 때까지만 기다린다 (로그인 IP 6초, 이메일 3분, 가입 12분)
- **버킷은 Caffeine 캐시에 종류별로 둔다** (`expireAfterAccess` = 기간, `maximumSize` = 10만). 기간 동안 쓰이지 않은 버킷은 이미 가득 찬 상태라 지워도 결과가 같다
- **`@Valid` 검사에 걸린 요청(400)은 세지 않는다.** 메서드 본문 전에 끝나기 때문이다. 가입의 중복 이메일(409)은 센다
- **시간은 Bucket4j `TimeMeter`로 받는다.** 운영은 `SYSTEM_NANOTIME`, 테스트는 직접 움직이는 시계다. 날짜용 `Clock` 빈 대신 경과 시간(나노초)을 바로 주는 쪽을 골랐다
- **테스트 격리: 테스트용 `application.properties`에서 한도를 1만으로 올린다.** 통합 테스트들은 한 컨텍스트에서 같은 IP(127.0.0.1)로 가입·로그인을 반복한다. 한도 동작은 `AuthRateLimiterTest`(단위)와 `AuthRateLimitControllerTest`(MockMvc)가 ADR 숫자를 직접 넣어 검사한다
- **`forward-headers-strategy: framework`는 `X-Forwarded-For`를 믿는다.** 앱에 Traefik을 거치지 않고 닿을 수 있으면 헤더를 꾸며 IP 한도를 피할 수 있다. 백엔드 Service는 ClusterIP라 Traefik만 닿고, Traefik은 믿지 않는 곳에서 온 `X-Forwarded-*`를 자기 값으로 덮는다
  - **표준 `Forwarded` 헤더는 Traefik이 지우지 않는다 (PR 6c에서 보완).** Spring의 `ForwardedHeaderFilter`는 `Forwarded: for=...`를 `X-Forwarded-For`보다 먼저 읽는다(`ForwardedHeaderUtils.parseForwardedFor`). 그런데 Traefik v3.7.19는 바깥에서 온 `X-Forwarded-*`·`X-Real-Ip`만 지우거나 덮고 `Forwarded`는 그대로 넘긴다(`pkg/middlewares/forwardedheaders/forwarded_header.go`). 그래서 `Forwarded: for=` 값을 매번 바꾸면 IP 한도를 피할 수 있다. 서버에서 실제로 확인했다: IP 한도에 걸려 429가 나는 상태에서 `Forwarded`를 바꿔 보낸 5번이 모두 401이었다
  - **Traefik Middleware `strip-forwarded`(`headers.customRequestHeaders.Forwarded: ""`, 빈 값 = 삭제)를 공개 Ingress에 붙여 지운다.** 앱 코드와 이미지는 그대로다. 앱에서 `Forwarded`를 무시하게 고치는 방법도 있지만, 바깥 헤더를 정리하는 일은 프록시 경계에서 하는 편이 맞고 이미지를 다시 만들 필요도 없다. 막는 Ingress는 403으로 끝나 앱에 닿지 않으므로 붙이지 않았다
  - **로컬 docker에서 Traefik v3.7.19 + `traefik/whoami`로 확인했다.** 미들웨어가 없으면 `Forwarded`가 그대로 도착하고(대소문자를 바꾼 것, 여러 줄인 것 포함), 붙이면 모두 지워진다. 바깥에서 보낸 `X-Forwarded-For`·`X-Real-Ip`·`X-Forwarded-Host`·`X-Forwarded-Proto`는 Traefik 값으로 바뀌고, `X-Forwarded-Prefix`는 지워진다. 서버 확인 방법은 `docs/deploy.md` 6-1
- **배포 때 확인할 것: k3s 기본 ServiceLB를 거치면 Traefik이 사용자 IP 대신 노드 IP를 볼 수 있다.** 그러면 모든 사용자가 같은 IP로 세어진다. Traefik Service의 `externalTrafficPolicy: Local` 필요 여부를 매니페스트 PR에서 확인한다

### 이미지와 로컬 전체 compose (PR 4)

- **`infra/docker-compose.full.yml`로 같은 도메인 구조를 로컬에서 먼저 확인했다.** Ingress 역할은 nginx 하나가 한다. 경로 규칙과 헤더만 보면 되므로 설정이 짧은 쪽을 골랐다. Ingress 리소스·인증서·ServiceLB 뒤의 실제 IP는 k3s에서 확인한다 (PR 6)
- **Swagger UI를 공개하려면 `/api`만으로는 모자란다.** `/swagger-ui.html`, `/swagger-ui/`, `/v3/api-docs`도 백엔드로 보내야 한다. 빼면 프론트의 SPA fallback이 `index.html`을 준다. Ingress(PR 6)에도 같은 세 경로를 넣는다
- **막는 경로는 "경로를 안 만드는 것"만으로 막히지 않는다.** `/api/admin`은 `/api` 규칙에 걸려 백엔드로 가고, `/actuator`는 프론트로 가서 200 HTML이 나온다. 로컬 프록시는 둘 다 404로 끝낸다. Ingress에서도 `/api/admin`을 따로 처리해야 한다 (PR 6)
- **`postgis/postgis:17-3.5`에는 arm64 이미지가 없다 (amd64뿐).** ④의 "로컬과 같은 이미지"는 ARM 서버에서 그대로 쓸 수 없다. 어떤 이미지로 바꿀지는 PR 6 전에 정한다

### 이미지 빌드와 GHCR (PR 5)

- **`release-images.yml`은 `workflow_run`으로 main의 CI가 성공한 뒤에만 돈다.** `push`로 돌리면 같은 테스트를 한 번 더 돌리거나, 테스트에 실패한 커밋도 이미지가 된다. 수동 실행(`workflow_dispatch`)은 main에서만 되고 CI 결과를 보지 않으므로 재빌드용이다
- **`workflow_run`은 `head_sha`로 checkout한다.** `github.sha`는 그 시점 main의 최신 커밋이라, 연달아 머지하면 CI가 검사하지 않은 커밋을 빌드할 수 있다
- **`workflow_run`은 PR의 CI 뒤에도 이 레포의 쓰기 권한으로 돈다.** 그래서 CI 성공, `event == 'push'`, main 브랜치, 같은 레포에서 온 커밋인지를 모두 확인한다
- **태그는 커밋 SHA 40자 하나다.** 한쪽만 바뀌어도 backend·frontend를 같은 SHA로 올린다. (PR 7a부터 매니페스트의 태그는 바뀐 앱만 올리므로 둘이 다를 수 있다)
- **이미지 빌드 파일이 바뀐 PR에서는 빌드만 해 본다.** 로그인과 push는 하지 않는다
- **GHCR 패키지는 처음 올리면 비공개다.** k3s가 비밀값 없이 받도록 첫 실행 뒤 한 번만 공개로 바꾼다: GitHub 프로필 → Packages → `dreamapt-backend` → Package settings → Change visibility → Public. `dreamapt-frontend`도 같다. 다시 비공개로 되돌릴 수 없다

### DB 이미지 (PR 6a)

- **`postgis/postgis:17-3.5`를 `imresamu/postgis:17-3.5`로 바꿨다 (2026-12-20 결정).** 앞 이미지는 amd64뿐이라 ARM 서버에서 돌지 않는다 (PR 4). `imresamu/postgis`는 PostGIS Docker 이미지 관리자가 따로 올리는 멀티 아키텍처 이미지로, amd64·arm64가 같은 태그에 있다. 로컬·CI·Testcontainers·k8s가 모두 이 이미지를 써서 ④의 "로컬과 같은 이미지"를 지킨다
- **태그 대신 digest로 받는다 (`17-3.5@sha256:35fe7dce…`).** 개인이 관리하는 커뮤니티 이미지라, 같은 태그에 다른 내용이 올라와도 모르고 받게 되는 일을 막는다. digest는 amd64·arm64를 묶은 목록(manifest list)의 것이라 두 아키텍처에 같은 값을 쓴다. 태그는 사람이 읽으라고 남긴다
- **Testcontainers는 `이름:태그@digest` 형식을 받지 않아서(`not a valid Docker image name`) `imresamu/postgis@sha256:…`로 적는다**
- **한계: 이 저장소는 Debian 태그를 다시 빌드하지 않는다.** 2026-12-26 기준 `17-3.5`의 마지막 갱신은 2025-09-01(PostgreSQL 17.6, PostGIS 3.5.3, Debian 12)이고, 계속 갱신되는 것은 alpine 태그뿐이다. alpine은 musl이라 glibc와 문자열 정렬이 달라서 고르지 않았다. DB는 ClusterIP로 클러스터 안에서만 닿으므로 PostgreSQL 마이너 패치가 늦는 것은 받아들인다. 패치가 필요해지면 공식 `postgres:17-bookworm`(멀티 아키텍처)에 `postgresql-17-postgis-3`를 설치한 이미지를 직접 만들어 GHCR에 올린다
- **digest를 바꿀 때는** `docker buildx imagetools inspect imresamu/postgis:<태그>`의 맨 위 `Digest`를 docker-compose 2개, `ci.yml`, `TestcontainersConfiguration`, `infra/k8s`에 함께 넣는다

**로컬 DB 전환.** 두 이미지는 PostgreSQL 메이저 버전(17)이 같아 데이터 디렉터리를 그대로 쓰지만, 베이스 OS가 다르다.

| | 이전 `postgis/postgis:17-3.5` | 이후 `imresamu/postgis:17-3.5` |
|---|---|---|
| OS / glibc | Debian 11 / 2.31 | Debian 12 / 2.36 |
| PostgreSQL / PostGIS | 17.5 / 3.5.2 | 17.6 / 3.5.3 |

- **glibc가 바뀌면 문자열 정렬 규칙 버전이 바뀐다.** PostgreSQL의 기본 정렬(`en_US.utf8`)은 glibc가 정한다. 정렬 순서가 달라지면 텍스트 btree 인덱스가 실제 순서와 어긋나 조회가 틀릴 수 있다. 새 이미지로 띄우면 PostgreSQL이 `collation version mismatch` 경고를 낸다
- **postgis 이미지는 첫 시작 때 PostGIS·topology·tiger_geocoder를 `POSTGRES_DB`와 `template_postgis` DB에 함께 설치한다.** postgis 하나만 올리면 나머지가 3.5.2로 남으므로 `postgis_extensions_upgrade()`로 설치된 것을 함께 올린다

2026-12-26에 로컬 개발 DB(볼륨 `infra_pgdata`)를 이렇게 옮겼다.
1. 백엔드와 다른 접속이 없는지 확인 (`pg_stat_activity`, 8080)
2. 옛 이미지로 `pg_dump -Fc` → `C:\dreamapt-backup\dreamapt-local-20261226.dump` (레포 밖). 새 이미지의 임시 컨테이너에 복원해 행 수가 같은지 먼저 확인했다
3. 이미지만 바꿔 `docker compose up -d` (볼륨 유지)
4. DB 4개(`dreamapt`, `postgres`, `template1`, `template_postgis`)마다 `REINDEX DATABASE` → `ALTER DATABASE … REFRESH COLLATION VERSION` (2.31 → 2.36)
5. `dreamapt`, `template_postgis`에서 `SELECT postgis_extensions_upgrade()` → 확장 3개 3.5.3

결과: 테이블 10개(apt_complex 8,600, apt_trade 375,520, 유효 거래 357,769, new_high_event 2,390 등)의 행 수가 전환 전과 같다. public 인덱스 31개 모두 유효하고, 공간 쿼리가 GiST 인덱스를 탄다.

**되돌리기: 옛 이미지로 바꾸기만 하면 안 된다.** 볼륨의 인덱스는 glibc 2.36 정렬로 다시 만들어졌고, 확장 카탈로그는 3.5.3이다. 옛 이미지(glibc 2.31, PostGIS 3.5.2 라이브러리)로 띄우면 인덱스 순서가 어긋나고 확장 버전이 라이브러리와 맞지 않는다. 그래서 백업을 새 볼륨에 복원한다.
1. 지금 볼륨도 필요하면 먼저 `pg_dump`로 떠 둔다 (전환 뒤 쌓인 데이터)
2. `docker-compose.yml`의 이미지를 옛 값으로 되돌리고 `docker compose -f infra/docker-compose.yml down` → `docker volume rm infra_pgdata` → `up -d` (빈 DB로 초기화)
3. 이미지가 미리 만든 tiger·topology 스키마와 겹치므로 `DROP DATABASE dreamapt` → `CREATE DATABASE dreamapt TEMPLATE template0 OWNER dreamapt`
4. `docker cp`로 덤프를 넣고 `pg_restore -U dreamapt -d dreamapt --no-owner --exit-on-error` → 행 수 비교

### probe 경로 (PR 6 health-probes)

- **k8s probe용으로 `/actuator/health/liveness`와 `/actuator/health/readiness`를 연다.** 지금까지 연 것은 `/actuator/health` 하나였고, 이 경로는 DB 상태를 포함한다. 이것을 liveness로 쓰면 DB가 잠깐 죽을 때 k8s가 백엔드까지 재시작한다. 재시작해도 DB가 살아나지는 않고, 시작이 느린 1 OCPU 노드에서는 오히려 복구가 늦어진다

| probe | 경로 | 보는 것 | 실패하면 |
|---|---|---|---|
| startup | `/actuator/health/liveness` | JVM이 떴는지 | 시작 시간을 넉넉히 기다린다 (매니페스트 PR) |
| liveness | `/actuator/health/liveness` | `livenessState`만 | 재시작 |
| readiness | `/actuator/health/readiness` | `readinessState` + `db` | 트래픽만 뺀다 (Traefik이 503) |

- **`management.endpoint.health.probes.enabled: true`를 명시한다.** Boot는 k8s 안에서만 두 경로를 저절로 만든다. 명시해야 로컬·CI·테스트에서도 같은 경로가 있다
- **readiness 그룹만 `include: readinessState,db`로 바꾸고 liveness 그룹에는 아무 속성도 적지 않는다.** `group.liveness.*` 속성을 하나라도 적으면(예: `show-components`) Boot가 자동으로 만든 그룹 대신 사용자 정의 그룹이 되어 include 기본값이 `*`가 된다. 그러면 liveness에 DB가 들어간다 (테스트로 확인)
- **SecurityConfig는 두 경로만 정확히 연다** (`/actuator/health/**`가 아니다). `/actuator/health/db` 같은 구성 요소별 경로는 계속 막힌다. 응답은 지금처럼 상태만 담는다 (`show-details: never`)
- **`/actuator/health`는 그대로 DB를 포함한다.** CI(api-schema)가 이 경로로 백엔드 준비를 기다린다
- **이 PR을 매니페스트보다 먼저 머지한다.** `283b6ce` 이미지는 k8s 안에서 Boot가 두 경로를 만들어도 SecurityConfig가 막아서 probe 요청이 401로 끝난다. 그 태그로 probe를 걸면 백엔드가 계속 재시작된다. 매니페스트의 이미지 태그는 이 PR이 머지된 뒤 GHCR에 올라간 SHA로 쓴다
- 테스트: `SecurityRulesIntegrationTest`(두 경로는 비로그인 200, `/actuator/health/db`·`ping`·POST는 막힘), `HealthProbeIntegrationTest`(DB health를 DOWN으로 바꿔 liveness는 200 UP, readiness와 `/actuator/health`는 503)

### k8s 매니페스트 (PR 6b)

`infra/k8s`(kustomize)와 적용 순서 문서 [`docs/deploy.md`](../deploy.md).

- **도메인은 `dreamapt.dev`다 (2026-12-26).** `infra/k8s/domain.yaml` 한 곳에만 적고 kustomize `replacements`로 Ingress 두 개의 host·tls.hosts에 넣는다. 이 파일은 `local-config`라 클러스터에 적용되지 않는다. **`.dev`는 HSTS preload 도메인이라** 브라우저가 https만 쓰고 인증서 경고를 넘어갈 수 없다. 그래서 staging 인증서 확인은 `curl -k`로 한다
- **폴더는 평면(`infra/k8s/*.yaml`)이고 네임스페이스는 파일마다 적는다.** kustomize `namespace` 필드를 쓰면 `kube-system`에 있어야 하는 Traefik `HelmChartConfig`까지 `dreamapt`로 바뀐다
- **이미지 태그와 digest는 `kustomization.yaml`의 `images` 한 곳에 있다.** backend·frontend는 커밋 SHA(첫 값은 #43 머지 `be6e962`), PostGIS는 digest. PR 7에서 CI나 ArgoCD가 바꿀 곳도 여기다
- **처음 적용은 라벨(`app.kubernetes.io/name`)로 나눠서 한다** (`kubectl apply -k infra/k8s -l ...`). postgres만 먼저 띄워 복원하고, 그다음 backend·frontend·Ingress, 마지막에 CronJob. digest를 kustomize가 넣으므로 `-f`로 파일 하나만 적용하면 태그로 받게 된다

**경로 막기**
- **표준 Ingress + Traefik Middleware로 했다.** IngressRoute(Traefik CRD)는 우선순위를 직접 정할 수 있지만, cert-manager가 Ingress 주석만 보고 인증서를 만드는 기능을 못 쓰고 Certificate를 따로 만들어야 한다
- 막는 Ingress `dreamapt-blocked`가 `/api/admin`·`/actuator`(Prefix)를 잡아 `deny-all`(ipAllowList 127.0.0.1/32 → 모두 403)로 끝낸다. Traefik은 규칙이 긴 쪽을 먼저 고르므로 `/api/admin`이 `/api`보다 앞선다. 단일 노드 + `externalTrafficPolicy: Local`이라 출발지가 127.0.0.1일 수 없다
- **막는 Ingress에도 같은 tls를 적었다.** https 요청에서도 이 규칙이 먼저 걸리게 하려는 것이다. cert-manager 주석은 공개 Ingress에만 있고, 인증서 Secret(`dreamapt-tls`)을 같이 쓴다. http·https 둘 다 확인하는 curl은 deploy.md 6-1에 있다
- **80 → 443은 공개 Ingress에 `redirectScheme` Middleware로 붙였다.** Traefik 전체에 리다이렉트를 걸면 cert-manager가 만드는 HTTP-01 검증 Ingress에도 걸린다
- `/api/%61dmin`, `/api//admin` 같은 표기를 Traefik이 어떻게 정리하는지는 버전마다 다를 수 있어서, 서버에서 확인하는 항목으로 남긴다 (deploy.md 6-1)

**Pod**
- **backend는 `strategy: Recreate`다.** RollingUpdate면 768Mi Pod가 잠깐 둘이 되고, 새 Pod의 Flyway가 바꾼 스키마로 옛 코드가 도는 시간이 생긴다. 대신 배포 때 1~2분 멈춘다. 세션은 JDBC라 유지된다. frontend는 가벼워서 RollingUpdate
- **probe**: startup·liveness는 `/actuator/health/liveness`(시작은 10초 × 30회 = 5분까지), readiness는 `/actuator/health/readiness` (위 "probe 경로"). postgres는 TCP `pg_isready`
- **root로 돌지 않는다.** 네임스페이스에 Pod Security `restricted`를 걸었다. backend 10001, frontend 101, postgres·백업 999. 모두 `allowPrivilegeEscalation: false`, capability 전부 제거, seccomp `RuntimeDefault`. backend·frontend·백업은 루트 파일시스템도 읽기 전용이고 `/tmp`만 emptyDir이다
- **postgres는 root 없이 시작한다.** 공식 entrypoint는 root가 아니면 권한 변경을 건너뛴다. local-path가 만드는 디렉터리는 0777이라 그 아래 `PGDATA`(`…/data/pgdata`)를 999가 0700으로 만든다. local-path는 `fsGroup`을 적용하지 않으므로 하위 폴더가 필요하다
- **`enableServiceLinks: false`.** Service 이름이 `postgres`라서, 켜 두면 `POSTGRES_PORT=tcp://…` 같은 환경변수가 모든 Pod에 들어간다
- **`TZ=Asia/Seoul`**을 backend와 수집 CronJob이 함께 쓰는 ConfigMap(`backend-env`)에 둔다. `BATCH_*` 시각이 JVM 시간대로 기록된다 (ADR 006). 힙 비율(`JAVA_TOOL_OPTIONS`)도 여기 두어 OOMKilled가 나면 한 줄로 낮춘다
- **CPU 한도는 두지 않는다.** 1 OCPU에서 한도를 걸면 JVM 시작이 크게 느려진다. 메모리 한도만 둔다

**자원.** 지금 VM은 1 OCPU · 6 GB다 (①의 2 OCPU · 12 GB와 다르다). 실측은 2026-12-27 18:23에 서버에서 잰 값이다 (k3s v1.37.3+k3s1, ArgoCD 설치 약 30분 뒤, 수집·백업이 돌지 않을 때). ArgoCD 설치 전에 노드 2070Mi가 35%였으므로 쓸 수 있는 메모리는 약 5.8Gi(5914Mi)다.

| 항목 | request | limit | 실측 |
|---|---|---|---|
| OS + k3s + coredns·metrics-server·local-path 등 | | | 2008Mi (노드 합계에서 아래 Pod를 뺀 값) |
| Traefik | | 없음 | 57Mi |
| cert-manager (3개) | | 없음 | 70Mi |
| postgres (`shared_buffers=256MB`) | 512Mi | 1Gi | 234Mi |
| backend | 768Mi | 768Mi | 307Mi |
| frontend | 32Mi | 64Mi | 8Mi |
| ArgoCD 4개 (PR 7b) | 512Mi | 1152Mi | 221Mi (controller 92, repo-server 64, server 59, redis 6) |
| **노드 합계** | | | **2905Mi (49%)** |
| 비교: ArgoCD 전 노드 합계 | | | 2070Mi (35%) |
| 수집 CronJob | 512Mi | 768Mi | |
| 백업 CronJob | 64Mi | 256Mi | |

- 설치 직후에는 노드 3033Mi, ArgoCD 312Mi(controller 196)였다
- 노드는 835Mi 늘었는데 ArgoCD Pod는 221Mi다. 나머지의 원인은 확인하지 않았다 (추정: 페이지 캐시, CRD가 늘어난 k3s). 같은 때 `free -m`의 available은 3281MB였다

limit이 있는 Pod가 모두 한도까지 쓴다고 보면 (limit이 없는 것은 실측값으로):

| 경우 | 합계 | 5.8Gi 안인가 |
|---|---|---|
| 평소 | 5143Mi (~5.0Gi) | 예 |
| 수집 하나 | 5911Mi (~5.8Gi) | 한계와 거의 같음 |
| 수집 하나 + 백업 | 6167Mi (~6.0Gi) | **아니오** |
| daily + weekly + 백업이 모두 겹침 | 6935Mi (~6.8Gi) | **아니오** |

- 이 표는 모든 Pod가 동시에 한도까지 쓰는 가장 나쁜 경우다. 평소 실측은 위 표의 2905Mi다
- 그래서 시각을 나눴다: **백업 03:00, daily 06:00, weekly 일요일 07:00 (KST, ADR 005).** 앱의 중복 실행 막기는 같은 mode끼리만이라, daily와 weekly가 겹치는 것은 시각으로 피한다
- 세 작업이 겹치지 않아 첫 실행(2026-12-27)은 OOM 없이 끝났다. 다만 ArgoCD 설치 전이었으므로, 설치 뒤 첫 수집은 2026-12-28에 확인한다
- 메모리가 빠듯해지면 ArgoCD를 화면 없는 core 모드로 줄인다
- **힙 75%면 768Mi 중 힙 밖이 192Mi뿐이다.** 배포 뒤 OOMKilled를 확인하고, 나면 비율을 65%로 낮춘다 (deploy.md 8)

**그 밖**
- **Traefik `externalTrafficPolicy: Local`은 필요하다** (PR 2에서 남긴 확인 항목). `HelmChartConfig`로 k3s 기본 Traefik 값을 덮는다. 단일 노드라 Local의 단점(다른 노드로 보내지 못함)이 없다. **Cloudflare는 DNS only로 둔다.** 프록시를 켜면 모든 요청이 Cloudflare IP로 보인다
- **ClusterIssuer는 staging·production 두 개이고 ACME email이 없다.** 공개 레포라 개인 이메일을 남기지 않는다. 만료 안내 메일을 받지 못하므로 cert-manager 자동 갱신과 배포 뒤 확인에 맡긴다
- **복원은 전체 덤프(스키마 + `flyway_schema_history`)를 빈 DB에 한다.** 회원 관련 4종은 `--exclude-table-data`로 행만 뺀다. postgis 이미지가 첫 시작 때 만드는 `tiger`·`topology` 스키마와 겹치므로 DB를 지우고 `template0`으로 다시 만든 뒤 복원한다. Flyway 기록이 이미지보다 새롭지 않으면 백엔드가 뒤 버전만 적용한다
- **수집은 CronJob 두 개(`collect-daily` 매일 06:00, `collect-weekly` 일요일 07:00)다.** 같은 backend 이미지에 `--spring.profiles.active=batch --mode=…`를 주고, ConfigMap·Secret은 웹 앱과 같이 쓴다. ⑦대로 `Forbid`, `backoffLimit: 0`이고, `activeDeadlineSeconds`는 5400(90분)으로 `COLLECT_STALE_RUNNING_AFTER`(2시간)보다 짧다. daily는 재승이 썼고 weekly는 같은 모양에서 이름·일정·mode만 바꿨다
- **백업은 pg_dump를 `.tmp`로 쓴 뒤 이름을 바꾼다.** 중간에 끊긴 파일이 정상 백업처럼 보이지 않게 한다. 보관은 `find -mtime +6 -delete`(7일)

**로컬에서 확인한 것 (2026-12-26).** 서버 적용 결과는 머지 뒤 재승이 확인한다.
- `kubectl kustomize infra/k8s`, kubeconform v0.7.0 `-strict`(CRD 스키마는 datreeio CRDs-catalog): 19개 리소스 모두 통과
- 같은 보안 설정으로 docker에서 실행: postgres(uid 999, capability 없음, `PGDATA` 하위 폴더) 초기화 성공. backend·frontend는 읽기 전용 루트 + `/tmp`만으로 정상 동작
- 복원 절차: 로컬 DB를 회원 데이터 없이 덤프 → DROP·template0 → `pg_restore --exit-on-error` 성공, 행 수 같음, 회원 0
- 배포할 `be6e962` arm64 이미지(에뮬레이션, 768m 한도): 복원한 V15 DB에 V16만 적용, liveness·readiness 200, `/actuator/health/db`·`/api/admin` 401, 시작 직후 메모리 454MiB
- 백업 스크립트(uid 999, 읽기 전용 루트): KST 이름으로 덤프 생성, 8일 지난 파일과 `.tmp` 삭제

### deploy 브랜치 (PR 7a)

`release-images.yml`의 `deploy` job과 [`infra/deploy/update-deploy-branch.sh`](../../infra/deploy/update-deploy-branch.sh).

| 후보 | 고른 이유 / 고르지 않은 이유 |
|---|---|
| **CI가 `deploy` 브랜치에 커밋** (선택) | main 보호를 그대로 둔다. `GITHUB_TOKEN`만으로 된다. 배포 기록이 Git에 남는다. 대신 배포된 태그를 보려면 main이 아니라 `deploy`를 봐야 한다 |
| ruleset 우회 대상에 CI 추가 | main 보호가 약해진다 |
| CI가 태그 PR을 만들고 자동 머지 | `GITHUB_TOKEN`으로 만든 PR은 CI를 돌리지 않아 필수 체크가 끝나지 않는다. PAT나 GitHub App이 필요하다 |
| ArgoCD Image Updater | 컨트롤러가 하나 더 필요하고(6 GB 노드), 배포 기록이 Git 밖에 남을 수 있다 |

- **main의 이미지 태그는 이제 기준이 아니다.** 실제 배포 태그는 `deploy`의 `infra/k8s/kustomization.yaml`에 있다. main의 값은 `deploy`를 처음 만들 때의 시작값(`be6e962`)으로만 쓴다. ArgoCD를 연결하기 전(PR 7b)까지 서버에는 지금처럼 main 기준으로 손으로 적용한다
- **`deploy`에는 `infra/k8s`만 있고 main과 기록이 이어지지 않는다.** 내용은 그 main 커밋의 `infra/k8s` + 태그다. 매니페스트는 늘 main에서 고친다
- **머지 1번 = 커밋 1개이고, 메시지 끝에 `Main-SHA: <main 커밋>`을 적는다.** 문서만 고친 머지도 빈 커밋을 남긴다. 매니페스트가 같아 서버에는 변화가 없고, `Main-SHA`가 앞으로 가야 늦게 도착한 옛 커밋을 가려낼 수 있다
- **바뀐 앱의 태그만 바꾼다.** 마지막 `Main-SHA`와 새 커밋 사이에 `backend/`가 바뀌었으면 backend만, `frontend/`가 바뀌었으면 frontend만. backend는 Recreate라 태그가 바뀔 때마다 1~2분 멈추기 때문이다. 배포하지 못하고 지나간 커밋의 변경도 이 비교에 들어간다
- **`Main-SHA`를 파일이 아니라 커밋 메시지에 둔 것은 롤백 때문이다.** `deploy`에서 `git revert`하면 태그는 돌아가지만 revert 커밋에는 이 줄이 없어서 그 전 커밋의 값을 읽는다. 그래서 상관없는 머지가 되돌린 태그를 다시 올리지 않고, 그 앱의 코드가 main에서 바뀔 때 새 태그가 된다. 파일에 두면 함께 되돌아가서 다음 머지가 문제의 이미지를 다시 배포한다
- **`concurrency` 대신 push 재시도로 순서를 지킨다.** concurrency는 대기 중인 실행을 하나만 남겨서, 늦게 끝난 옛 커밋이 새 커밋의 배포를 취소할 수 있다. force push를 하지 않으므로 다른 실행이 먼저 올리면 push가 거절되고, 그때 처음부터 다시 계산한다. 이미 배포된 커밋과 같거나 오래됐으면 건너뛴다. **5번 모두 실패하면 job이 실패로 끝난다**
- **push 권한(`contents: write`)은 `deploy` job에만 있다.** 이미지를 만드는 job은 계속 읽기 권한이고 checkout에 토큰을 남기지 않는다
- 시험: `bash infra/deploy/test-update-deploy-branch.sh` (임시 Git 저장소를 쓰므로 GitHub는 건드리지 않는다)

### ArgoCD (PR 7b)

[`infra/argocd`](../../infra/argocd)와 [`docs/deploy.md`](../deploy.md) 9단계·운영 메모.

- **공식 `install.yaml` v3.6.7을 URL로 고정하고 kustomize로 덧댄다.** 매니페스트가 3만 줄이 넘어 레포에 복사하지 않는다. 지원 표에 k8s 1.34~1.37이 있어 서버의 v1.37.3과 맞다
- **6 GB에 맞춰 줄였다.** dex·notifications·applicationset은 replicas 0. 나머지 4개에 메모리 requests/limits를 주고(공식에는 없음) 동시 처리 수를 낮췄다
- **화면은 Ingress로 열지 않고 port-forward로만 본다.** ArgoCD는 클러스터의 모든 권한을 가진다
- **ArgoCD 자신과 Application은 손으로 적용한다.** ArgoCD가 자기 자신을 관리하게 하면(app of apps) 잘못된 커밋이 ArgoCD까지 망가뜨릴 수 있고, 하나뿐인 앱에는 이득이 적다
- **자동 동기화 + `selfHeal: true`** (재승 결정). 옛 습관대로 main을 apply해 옛 태그로 돌아가는 실수를 바로잡는다. 대신 DB 복원처럼 손으로 내려야 할 때는 자동 동기화를 먼저 끈다
- **`prune: false`로 시작한다.** Git에서 파일을 지워도 서버 것은 남고 OutOfSync로 보인다
- **지우면 데이터를 잃는 것(Namespace, postgres StatefulSet, 백업 PVC)에는 `Prune=false,Delete=false`를 붙였다.** Application에는 하위 리소스를 함께 지우는 finalizer를 넣지 않는다. postgres 데이터 PVC는 StatefulSet이 만든 것이라 Git에 없다. 이 주석은 ArgoCD만 막고 `kubectl delete`는 막지 못한다
- **Secret(`dreamapt-db`, `dreamapt-api-keys`)은 Git에 없어서 ArgoCD가 건드리지 않는다**
- **한계: `deploy`에 push할 수 있으면 클러스터를 바꿀 수 있다.** 기본 프로젝트(`default`)는 리소스 종류를 제한하지 않는다. `deploy`에는 PR 검사가 없으므로 삭제·force push만이라도 ruleset으로 막는 것을 권한다

**로컬에서 확인한 것 (2026-12-27).** 서버와 같은 k3s v1.37.3(docker, amd64)에 main을 손으로 적용한 뒤 ArgoCD를 붙였다.
- 리소스 20개 모두 `Synced`. HelmChartConfig(kube-system)·ClusterIssuer·`volumeClaimTemplates`도 OutOfSync로 남지 않아 `ignoreDifferences`가 필요 없다. 연결할 때와 보호 주석이 추가될 때 Pod가 다시 뜨지 않았다
- selfHeal: `scale 0`과 이미지 변경이 몇 초 만에 되돌아왔다. `enabled: false`로 끄면 그대로 유지됐고, `application.yaml`을 다시 apply해도 켜지지 않았다 (patch로 켠다)
- 삭제: prune을 켠 수동 Sync와 finalizer를 붙인 삭제에도 보호한 3개와 DB 데이터는 남았다. finalizer 없이 Application과 ArgoCD를 지우면 앱 리소스와 Pod가 그대로다
- 메모리(현재 / 최고): controller 213 / 227Mi, repo-server 36 / 46Mi, server 43 / 49Mi, redis 6 / 11Mi
- 로컬에서 확인하지 못한 것: 앱 이미지가 arm64뿐이라 로컬에서는 backend·frontend가 뜨지 않는다. cert-manager는 운영 도메인의 발급 한도를 쓰지 않으려고 CRD만 넣었다. 둘은 아래처럼 서버에서 확인했다

**서버에서 확인한 것 (2026-12-27).**
- 연결한 뒤 backend·frontend와 cert-manager까지 `Synced` / `Healthy`이고, 기존 Pod는 재시작하지 않았다
- 그 뒤 #48을 머지하자 frontend만 새 이미지로 교체됐다

### 보안 헤더

프론트 응답에는 보안 헤더가 없었다. [`frontend/nginx.conf`](../../frontend/nginx.conf)의 `server`에서 붙인다. `/api` 응답은 Spring Security 기본값(`nosniff`, `X-Frame-Options: DENY` 등)이 이미 붙어서 그대로 둔다.

| 헤더 | 값 | 이유 |
|---|---|---|
| `Content-Security-Policy` | 기본 `'self'`, 이미지만 `data:`와 `https://tile.openstreetmap.org` 추가, `object-src`·`frame-ancestors`는 `'none'` | 다른 곳의 스크립트와 인라인 스크립트를 막아 XSS 피해를 줄인다. 남의 사이트가 iframe으로 감싸지 못한다 |
| `X-Frame-Options` | `DENY` | `frame-ancestors`를 모르는 옛 브라우저용 |
| `X-Content-Type-Options` | `nosniff` | 브라우저가 파일 종류를 추측하지 않게 한다 |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | OSM 타일 이용 정책이 Referer를 요구해서 `no-referrer`는 쓸 수 없다. 다른 사이트에는 도메인만 간다 |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | 쓰지 않는 기능을 끈다. "내 위치" 기능을 만들면 `geolocation`을 연다 |

- **타일 주소(`VITE_MAP_TILE_URL`)를 바꾸면 CSP의 `img-src`도 같이 고친다.** 안 고치면 브라우저가 타일을 막아 지도 배경이 비어 보인다. `npm run dev`에는 이 헤더가 없어서 드러나지 않는다. 전체 compose로 확인한다
- **`add_header_inherit merge`를 쓴다 (nginx 1.29.3부터, 이미지는 1.30).** `location`에 `add_header`가 하나라도 있으면 원래는 `server`의 것이 모두 무시되는데, 두 `location` 모두 `Cache-Control`을 붙인다. 헤더를 별도 파일에 모아 `location`마다 include하는 방법도 있지만, 새 `location`에서 빠뜨리면 헤더가 조용히 사라진다. `merge`는 자동으로 붙고, 지원하지 않는 버전이면 nginx가 시작하지 못해 바로 드러난다
- **`always`를 붙였다.** 없으면 404 같은 오류 응답에는 헤더가 빠진다
- **`'unsafe-inline'`은 어디에도 넣지 않았다.** React의 `style`, Leaflet, Recharts는 JS로 스타일 값을 바꾸는 방식이라 `style-src 'self'`에 걸리지 않는다. 나중에 걸리는 라이브러리를 넣더라도 `script-src`에는 넣지 않는다
- **HSTS는 넣지 않았다.** `.dev`는 최상위 도메인 전체가 브라우저의 HSTS preload 목록에 있어 이미 https로만 접속한다. 다른 도메인으로 옮기면 다시 정한다

**로컬 전체 compose에서 확인한 것 (2026-12-31).**
- `/`, `/complexes/x`(SPA fallback), `/assets/*.js`, 없는 `/assets/x.js`(404)에 다섯 헤더가 모두 붙고 `Cache-Control`은 전과 같다
- Edge로 첫 화면·검색·단지 상세·구별 거래량·처리방침·가입·로그인·관심단지·알림·내 계정을 열어 CSP 위반 0건. 타일은 모두 200이고 Referer에는 도메인만 있었다. 일부러 넣은 인라인 스크립트는 막혔다
