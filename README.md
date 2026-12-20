# dream-apt
아파트 실거래가 트래커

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

## 배포 이미지

main에 머지되고 CI가 성공하면 GitHub Actions가 linux/arm64 이미지 2개를 GHCR에 올린다. 태그는 커밋 SHA 전체(40자)이고 `latest`는 없다.

- `ghcr.io/njs16192-oss/dreamapt-backend:<커밋 SHA>`
- `ghcr.io/njs16192-oss/dreamapt-frontend:<커밋 SHA>`
