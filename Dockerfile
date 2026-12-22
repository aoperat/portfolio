# syntax=docker/dockerfile:1
# 포트폴리오(정적 사이트)를 nginx 로 내보내는 이미지. 사용법은 DOCKER.md 참고.

# ── 1단계: 사이트 파일을 모으고, 필요하면 주소를 바꿔 둔다 ─────────────────────
FROM alpine:3.22 AS build

# BASE_PATH: 사이트를 둘 경로. "/" 면 주소 맨 위(예: http://localhost:8130/),
#            "/portfolio" 면 GitHub Pages 처럼 하위 경로(…/portfolio/)에서 열린다.
# SITE_URL : 검색엔진·공유 미리보기용 대표 주소(canonical, og:url, og:image).
#            비워 두면 원본 그대로(https://aoperat.github.io/portfolio) 둔다.
ARG BASE_PATH=/
ARG SITE_URL=

COPY . /src

RUN set -eu; \
    case "$BASE_PATH" in *[!A-Za-z0-9/_-]*) echo "BASE_PATH 에는 영문, 숫자, / _ - 만 쓸 수 있어요: $BASE_PATH" >&2; exit 1;; esac; \
    case "$SITE_URL" in *[\#\&\\]*) echo "SITE_URL 에 # & \\ 는 쓸 수 없어요: $SITE_URL" >&2; exit 1;; esac; \
    base="$(printf '%s' "$BASE_PATH" | sed 's#^/*##; s#/*$##')"; \
    [ -n "$base" ] && base="/$base"; \
    mv /src/docker /docker; \
    mkdir -p "/out/html$base"; \
    cp -a /src/. "/out/html$base/"; \
    if [ -n "$SITE_URL" ]; then \
      find /out/html -name '*.html' -exec sed -i "s#https://aoperat\.github\.io/portfolio#${SITE_URL%/}#g" {} +; \
    fi; \
    redirect=""; \
    [ -n "$base" ] && redirect="location = / { return 302 $base/; }"; \
    sed "s#__ROOT_REDIRECT__#$redirect#; s#__BASE__#$base#g" /docker/nginx.conf > /out/default.conf

# ── 2단계: nginx 에 결과물만 담는다 ─────────────────────────────────────────────
FROM nginx:stable-alpine

COPY --from=build /out/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /out/html /usr/share/nginx/html

EXPOSE 80
