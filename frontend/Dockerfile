# 프론트 이미지 (ADR 012 ⑥). 빌드 결과(dist)를 nginx로 서빙한다

# 1단계: 빌드. Node 버전은 .nvmrc와 맞춘다
FROM node:24-slim AS build
WORKDIR /workspace

# package*.json이 그대로면 소스를 고쳐도 npm ci 레이어를 다시 쓴다
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Vite 환경변수는 빌드 때 JS에 박힌다. 컨테이너를 띄울 때는 바꿀 수 없다. 빈 값이면 OSM 타일 (ADR 010 ⑦)
ARG VITE_MAP_TILE_URL=
RUN npm run build

# 2단계: 실행. root가 아닌 사용자(uid 101)로 8080에서 듣는 nginx
FROM nginxinc/nginx-unprivileged:1.30-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/dist /usr/share/nginx/html
EXPOSE 8080
