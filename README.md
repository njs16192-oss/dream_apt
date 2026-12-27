# Dream APT

서울 25개 구의 아파트 매매 실거래가를 매일 수집해 가격 추이, 지도 반경 검색, 관심단지 신고가 알림을 보여 주는 서비스입니다.

- 서비스: https://dreamapt.dev
- 데이터: 거래 약 38만 건 (2026-12-27, 해제된 거래 포함), 2020년 1월 계약분부터
- 개인 프로젝트

## 화면

| 단지 상세: 면적별 가격 추이 | 지도: 반경 안의 단지 |
|---|---|
| ![단지 상세 화면. 면적별 카드와 월별 중앙값 차트](docs/images/complex-detail.png) | ![지도 화면. 반경 1km 원 안의 단지 마커와 목록](docs/images/map.png) |

## 주요 기능

- **가격 추이**: 단지의 면적별 월 중앙값과 거래 목록
- **구 월별 거래량**: 구마다 월별 거래 건수
- **지도 반경 검색**: 고른 위치에서 500m~3km 안의 단지
- **관심단지와 신고가 알림**: 최대 50개를 등록하고, 신고가가 나오면 화면 안 알림으로 확인
- **자동 수집**: 매일 06:00에 최근 6개월, 매주 일요일에 그 이전 6개월을 다시 수집해 늦은 신고와 해제를 반영

## 구조

### 서비스

```mermaid
flowchart LR
    user["브라우저<br/>React"] -->|HTTPS| traefik["Traefik"]
    subgraph k3s["k3s (단일 노드)"]
        traefik -->|"/"| front["프론트<br/>nginx + React 빌드 결과"]
        traefik -->|"/api"| api["웹 API<br/>Spring Boot"]
        api --> db[("PostgreSQL<br/>+ PostGIS")]
        batch["수집 배치<br/>Spring Batch, CronJob"] --> db
    end
    molit["국토교통부 API<br/>실거래가"] --> batch
    juso["행정안전부 API<br/>주소 좌표"] --> batch
```

### 배포

```mermaid
flowchart LR
    merge["main 머지"] --> ci["GitHub Actions<br/>CI"]
    ci --> build["GitHub Actions<br/>arm64 이미지 빌드"]
    build -->|"이미지"| ghcr["GHCR"]
    build -->|"이미지 태그 커밋"| deploy["deploy 브랜치"]
    deploy -->|"변경 감지"| argocd["ArgoCD"]
    argocd -->|"동기화"| k3s["k3s"]
    ghcr -->|"이미지 받기"| k3s
```

## 해결한 문제

### 1. 거래 고유 ID가 없어 일부 거래가 합쳐짐

- **문제**: 4개 구 × 3개월 표본 3,818건을 분석하니 220건(5.8%)이 다른 거래에 합쳐져 저장되지 않았습니다.
- **원인**: API가 거래 ID를 주지 않아 단지·계약일·면적·층·금액을 unique 키로 썼는데, 일괄 매매나 해제 후 재신고는 이 값이 모두 같았습니다.
- **해결**: unique 제약을 없애고, 구×월 단위로 원본과 DB의 건수와 상태를 대조합니다. 원본에서 사라진 거래는 지우지 않고 표시합니다.
- 근거: [ADR 004](docs/adr/004-trade-reconcile.md), [키 충돌 분석](docs/analysis/2026-10-key-collision.md)

### 2. 수집 배치가 동시에 돌 때의 중복 저장

- **문제**: 같은 구×월을 두 배치가 동시에 저장하면 같은 거래가 두 번 들어갈 수 있습니다. 실제 사고가 아니라 설계 때 막은 문제입니다.
- **원인**: 1번에서 unique 제약을 없앴기 때문에 DB가 중복을 막아 주지 않습니다.
- **해결**: 저장 트랜잭션마다 구×월 단위 PostgreSQL advisory lock을 잡습니다. 같은 모드의 배치가 겹쳐 실행되는 것도 따로 막습니다.
- 근거: [ADR 004 ④](docs/adr/004-trade-reconcile.md), [ADR 006 ⑦](docs/adr/006-batch-execution.md)

### 3. 구 월별 거래량 쿼리 약 300ms → 67ms

- **문제**: 조회용 뷰의 초안에서 구 하나의 전 기간 거래량 쿼리가 약 300ms 걸렸습니다.
- **원인**: 구 조건이 윈도 함수 뒤에 적용되어, 유효 거래 355,502건 전체를 계산한 뒤 걸러 냈습니다.
- **해결**: `PARTITION BY`에 구 코드를 넣어 조건이 먼저 적용되게 했고, 같은 쿼리가 최대 67ms로 줄었습니다. 구현 전에 로컬 DB에서 뷰 초안과 최종안을 비교한 쿼리 실행 시간입니다(2026-10-25).
- 근거: [ADR 007](docs/adr/007-view-criteria.md)

### 4. `Forwarded` 헤더로 로그인 횟수 제한 우회

- **문제**: 로그인은 IP당 1분에 10회로 제한합니다. 공개 직전 점검에서 `Forwarded` 헤더 값을 바꿔 보낸 요청 5번이 모두 제한을 통과했습니다.
- **원인**: Spring은 `Forwarded`를 `X-Forwarded-For`보다 먼저 믿는데, Traefik은 바깥에서 온 `Forwarded`를 지우지 않았습니다.
- **해결**: Traefik 미들웨어가 이 헤더를 지운 뒤 앱에 넘기게 했습니다.
- 근거: [ADR 012](docs/adr/012-deploy.md), [PR #45](https://github.com/njs16192-oss/dream_apt/pull/45)

## 기술 스택

| 구분 | 기술 |
|---|---|
| 백엔드 | Java 17, Spring Boot 4.1.1 (Web MVC, Data JPA, Security, Session JDBC, Batch), Flyway, Bucket4j |
| 프론트엔드 | React 19.3, TypeScript 6.0, Vite 8.3, TanStack Query 5, Tailwind CSS 4, Recharts 3, Leaflet 1.9 |
| DB | PostgreSQL 17, PostGIS 3.5 |
| 테스트 | JUnit, Testcontainers, Vitest, Testing Library |
| 배포 | Docker, GitHub Actions, GHCR, k3s v1.37.3, Traefik v3, cert-manager, ArgoCD v3.6.7 |

## 설계 기록

기술 결정마다 검토한 대안과 이유를 ADR로 남겼습니다.

- [001](docs/adr/001-tech-stack.md): 기술 스택 선정
- [002](docs/adr/002-trade-data-schema.md): 실거래가 테이블 설계
- [003](docs/adr/003-upsert-with-jdbc-template.md): 수집 데이터를 JdbcTemplate batch로 저장
- [004](docs/adr/004-trade-reconcile.md): 거래를 구×월 단위로 대조
- [005](docs/adr/005-collect-schedule.md): 수집 주기와 다시 수집할 기간
- [006](docs/adr/006-batch-execution.md): 수집 배치를 별도 프로세스로 실행
- [007](docs/adr/007-view-criteria.md): 면적 그룹, 일괄 거래 등 조회 기준
- [008](docs/adr/008-frontend-structure.md): 프론트엔드 구성과 API 타입 생성
- [009](docs/adr/009-ci.md): PR마다 도는 CI 검사
- [010](docs/adr/010-geocoding.md): 단지 좌표 변환과 지도
- [011](docs/adr/011-auth-watchlist-alerts.md): 인증, 관심단지, 신고가 알림
- [012](docs/adr/012-deploy.md): k3s 배포 구조와 로그인 횟수 제한

## 작업 방식

계획을 먼저 검토하고, 구현에는 Claude Code를 활용했습니다. 아래는 직접 작성한 부분입니다.

- 일일 수집 CronJob ([PR #44](https://github.com/njs16192-oss/dream_apt/pull/44))
- 로그인 횟수 확인 로직 `checkLogin` ([PR #38](https://github.com/njs16192-oss/dream_apt/pull/38))
- 관심단지 화면의 추가·해제 요청 ([PR #33](https://github.com/njs16192-oss/dream_apt/pull/33))
- 가입([PR #25](https://github.com/njs16192-oss/dream_apt/pull/25)), 세션 저장([PR #27](https://github.com/njs16192-oss/dream_apt/pull/27)), 관심단지 추가·해제 서비스([PR #28](https://github.com/njs16192-oss/dream_apt/pull/28))의 초기 구현

## 로컬에서 이미지로 띄우기

배포에 쓰는 이미지로 DB·백엔드·프론트·프록시를 한 번에 띄운다. 개발용 DB(`infra/docker-compose.yml`)와는 컨테이너·볼륨이 따로라 동시에 띄워도 된다.

```bash
cp infra/.env.example infra/.env    # 선택. 수집·지오코딩을 할 때만 API 키를 채운다
docker compose -f infra/docker-compose.full.yml up --build -d
# http://localhost:8000 (API 문서: /swagger-ui.html)
docker compose -f infra/docker-compose.full.yml down    # DB까지 지우려면 -v
```

처음에는 DB가 비어 있다. 개발용 DB에 수집한 데이터가 있으면 단지·거래만 복사한다 (빈 DB에 한 번만, Git Bash 기준. Windows PowerShell의 파이프는 한글을 깨뜨릴 수 있다).

```bash
docker exec dreamapt-postgres pg_dump -U dreamapt --data-only -t apt_complex -t apt_trade dreamapt \
  | docker compose -f infra/docker-compose.full.yml exec -T postgres psql -U dreamapt -q -v ON_ERROR_STOP=1
# last_value가 max보다 작으면 수집 때 id가 겹친다. 그때는 setval('apt_trade_id_seq', <max>)로 맞춘다
docker compose -f infra/docker-compose.full.yml exec -T postgres \
  psql -U dreamapt -c "SELECT last_value, (SELECT max(id) FROM apt_trade) FROM apt_trade_id_seq"
```

## 테스트

백엔드 394개, 프론트엔드 391개가 모두 통과했습니다 (2026-12-27, 로컬 실행). 백엔드 통합 테스트는 Testcontainers로 DB를 띄우므로 Docker가 필요합니다.

```bash
cd backend && ./gradlew test
cd frontend && npm ci && npm test    # 레포 루트에서
```

## 배포 이미지

main에 머지되고 CI가 성공하면 GitHub Actions가 linux/arm64 이미지 2개를 GHCR에 올린다. 태그는 커밋 SHA 전체(40자)이고 `latest`는 없다.

- `ghcr.io/njs16192-oss/dreamapt-backend:<커밋 SHA>`
- `ghcr.io/njs16192-oss/dreamapt-frontend:<커밋 SHA>`
