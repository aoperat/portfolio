# 방문자 활동 기록 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 방문 한 건마다 구간별 머문 시간, 누른 것, 나간 곳을 이 PC 에 기록하고 `http://localhost:8132/` 에서 본다.

**Architecture:** `track` 컨테이너(Node 24, SQLite 파일 하나)가 기록을 받고 보는 화면을 내보낸다. `web`(nginx)은 `__BASE__/t.js` 와 `__BASE__/t` 두 주소만 `track` 으로 넘기고, 스크립트를 페이지 끝에 끼워 넣는다. 저장소 HTML 은 고치지 않는다.

**Tech Stack:** Node 24 (`node:http`, `node:sqlite`, `node:test`), 라이브러리 없음. nginx, Docker Compose, PowerShell(백업).

**Spec:** `docs/superpowers/specs/2026-12-24-visitor-activity-design.md`

## Global Constraints

- 외부 라이브러리 없음. `tools/track/` 에 `package.json` 을 두지 않는다.
- IP 원본을 저장하지 않는다.
- 요청 하나 16KB, 이벤트 50개까지. 방문 한 건 이벤트 2,000개까지. 같은 해시에서 1분에 120번 넘으면 버린다.
- 누른 것의 글자는 60자까지.
- 보는 화면에 내보내는 모든 글자는 HTML 로 바꿔 적는다.
- 보는 화면 포트는 `127.0.0.1:${PORTFOLIO_TRACK_PORT:-8132}`. nginx 는 보는 화면을 넘기지 않는다.
- `track` 이 꺼져 있어도 사이트는 200 으로 뜬다.
- 주석과 문서는 기존 파일처럼 한국어로, 쉬운 말로 적는다.

## Review Focus

1. 방문자가 보낸 글자에 `<script>` 가 들어 있다 → 보는 화면에서 글자로만 보인다. (Task 3 테스트)
2. JSON 이 아니거나 모양이 틀린 요청 → 204 로 조용히 버리고 서버가 죽지 않는다. (Task 2 테스트)
3. `enter` 없이 다른 이벤트만 먼저 도착(15초 묶음이 먼저 옴, 서버 재시작 뒤) → 방문 줄을 만들어 받는다. (Task 2 테스트)
4. 같은 묶음이 두 번 도착(`sendBeacon` 재전송) → 구간 시간이 두 배가 되지 않는다. (Task 2 테스트)
5. 공개 주소 `/portfolio/` 의 보는 화면 주소(`/portfolio/t/`, `/portfolio/visits`)를 밖에서 열어 본다 → 404. (Task 5 확인)

---

### Task 1: 저장소 (`store.mjs`)

**Files:**
- Create: `tools/track/store.mjs`
- Test: `tools/track/store.test.mjs`

**Interfaces:**
- Produces:
  - `openStore(path: string): Store` (`':memory:'` 가능)
  - `store.ingest(batch, meta: {vhash: string, ua: string, now: number}): number` 받은 이벤트 수
  - `store.listVisits({days: number, path?: string, own: boolean}): Visit[]`
  - `store.getVisit(id: string): {visit: Visit, events: Event[]} | null`
  - `store.summary({days, path?, own}): {visits: number, medianMs: number, sections: {name, reached, medianMs, exits}[], clicks: {label, n}[], paths: string[]}`
  - `batch` 모양: `{v: string(8~40자 [A-Za-z0-9_-]), g: string(묶음 번호, 같은 규칙), seq: number, own: boolean, events: [{t: number(ms, 방문 시작부터), k: 'enter'|'sec'|'click'|'video'|'dialog'|'lang'|'leave', s?: string, l?: string, h?: string, n?: number, d?: object}]}`
  - `enter` 의 `d`: `{path, ref, from, lang, w, h, dev: 'pc'|'mobile'}`. `leave` 의 `d`: `{ms, scroll}`.
  - `Visit`: `{id, grp, started, last, path, ref, from, lang, dev, w, h, ua, vhash, own, ms, scroll, exit}`

- [ ] **Step 1: 실패하는 테스트 작성** — `node:test` 로:
  - `enter` + `sec` 두 개 + `leave` 를 넣으면 `listVisits` 에 한 줄, `ms`·`scroll`·`exit`(마지막 `sec` 의 구간)이 채워진다.
  - `enter` 없이 `sec` 만 넣어도 방문 줄이 생긴다.
  - 같은 `(v, seq)` 를 두 번 넣으면 두 번째는 0 을 돌려주고 이벤트 수가 늘지 않는다.
  - 이벤트 51개짜리 묶음은 50개만 받는다. 방문 한 건에 2,000개를 넘기면 더 받지 않는다.
  - `k` 가 목록에 없거나 `v` 가 규칙에 안 맞으면 0.
  - `l` 은 60자, `s` 는 40자, `h`·`path` 는 300자에서 잘린다.
  - `own: true` 방문은 `listVisits({own:false})` 에 없다.
  - `summary`: 방문 3건(구간 도달이 서로 다름)으로 `reached`, `exits`, `medianMs` 값을 확인한다.
- [ ] **Step 2: 실패 확인** — `node --test tools/track/` → `Cannot find module`
- [ ] **Step 3: 구현** — 테이블 `visits`, `events(visit_id, seq, t, k, s, l, h, n)`, `batches(visit_id, seq)` 기본키로 중복 묶음 차단. `sec` 는 같은 구간이 여러 번 올 수 있고 합쳐서 계산한다. WAL 모드.
- [ ] **Step 4: 통과 확인** — `node --test tools/track/`
- [ ] **Step 5: 커밋**

### Task 2: 받는 서버 (`server.mjs`)

**Files:**
- Create: `tools/track/server.mjs`
- Test: `tools/track/server.test.mjs`

**Interfaces:**
- Consumes: Task 1 의 `openStore`, Task 3 의 `renderList`, `renderVisit`
- Produces: `createServer({store, salt?: () => string, clientJs: string}): http.Server`
  - `POST /t` → 항상 204 (틀린 요청도). 본문은 `text/plain` 또는 `application/json` 의 JSON.
  - `GET /t.js` → `clientJs`, `Cache-Control: public, max-age=600`
  - `GET /status` → 200 `ok`
  - `GET /`, `GET /visit/<id>` → 보는 화면. **`X-Pf-Public: 1` 머리말이 있으면 404** (nginx 가 넘긴 요청에 붙인다. 설정 실수로 넘어와도 안 보이게 하는 두 번째 자물쇠).
  - `vhash` = sha256(`그날 임의 값 + IP + UA`) 앞 12자. IP 는 `X-Real-IP`, 없으면 소켓 주소. 임의 값은 메모리에만 두고 날짜가 바뀌면 새로 만든다.
  - 직접 실행하면 `PORT`(기본 8080), `DB`(기본 `/data/track.sqlite3`) 로 뜬다.

- [ ] **Step 1: 실패하는 테스트 작성** — 임의 포트에 띄우고 `fetch` 로:
  - 올바른 묶음 → 204, 저장됨.
  - `not json`, `[]`, `{"v":1}` → 204, 저장 안 됨, 다음 요청도 정상.
  - 16KB 넘는 본문 → 204 또는 연결 끊김, 저장 안 됨, 서버는 살아 있음.
  - 같은 IP 로 121번 → 121번째는 저장 안 됨.
  - `GET /` 에 `X-Pf-Public: 1` → 404. 머리말 없으면 200.
  - `GET /t.js` → 200, `clientJs` 그대로.
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋**

### Task 3: 보는 화면 (`view.mjs`)

**Files:**
- Create: `tools/track/view.mjs`
- Test: `tools/track/view.test.mjs`

**Interfaces:**
- Produces: `renderList({summary, visits, query: {days, path, own}}): string`, `renderVisit({visit, events}): string`, `esc(s): string`
- 화면 글자는 한국어. 모양은 spec 의 "보는 화면" 그림을 따른다. 기간 선택지는 7, 30, 90, 365일(기본 30).

- [ ] **Step 1: 실패하는 테스트 작성**
  - `l: '<script>alert(1)</script>'`, `path: '"><img onerror=x>'` 인 방문을 그리면 결과에 `<script>alert` 와 `<img onerror` 가 없고 `&lt;script&gt;` 가 있다.
  - 방문 0건이면 "아직 기록된 방문이 없어요" 가 나온다.
  - 130000ms 는 `2분 10초`, 8000ms 는 `8초` 로 적힌다.
- [ ] **Step 2~5:** 실패 확인 → 구현 → 통과 확인 → 커밋

### Task 4: 방문자 쪽 스크립트 (`client.js`)

**Files:**
- Create: `tools/track/client.js`

**Interfaces:**
- Consumes: `POST <스크립트 주소에서 .js 를 뗀 주소>` 에 Task 1 의 `batch` 모양으로 보낸다. 보낼 주소는 `document.currentScript.src` 에서 얻는다.
- 정한 것:
  - 방문 번호 `v` 는 페이지를 열 때마다 새로, 묶음 번호 `g` 는 `sessionStorage['pf-g']`.
  - `own` = 주소가 `localhost`/`127.0.0.1` 이거나 `localStorage['pf-own'] === '1'`. `?own=1` 이면 표시를 남기고 `?own=0` 이면 지운다.
  - `navigator.webdriver` 이거나 UA 가 `/bot|crawl|spider|headless|lighthouse|preview/i` 면 아무것도 하지 않는다. 단 `own` 이면 보낸다(이 PC 에서 자동 브라우저로 시험할 수 있게).
  - 구간 = `section[id], section[data-cbstage]`. 이름은 `id`, 없으면 `stage-<data-cbstage 값 + 1>`. 화면 가운데 줄(높이의 50%)을 덮고 있는 가장 안쪽 구간 하나가 "지금 보는 구간"이다. 구간이 바뀌거나 탭이 가려질 때 그때까지의 시간을 `sec` 으로 적는다. 1초 미만은 버린다.
  - 누름: `a, button, summary, [role=button]` 에 대한 `click`. 글자는 `aria-label` 또는 보이는 글자, 공백을 한 칸으로 줄여 60자. `h` 는 `a` 의 `href`(같은 사이트면 경로만).
  - 영상: `play` 이벤트(캡처 단계). 영상마다 한 번만. `l` 은 `currentSrc` 또는 `poster` 의 파일 이름.
  - 팝업: `dialog` 의 `open` 속성이 생기는 것을 `MutationObserver` 로 본다.
  - 언어 전환: `[data-lang-set]` 을 누르면 `lang`.
  - 15초마다, `visibilitychange`(hidden), `pagehide` 때 `navigator.sendBeacon`(없으면 `fetch keepalive`)으로 보낸다. `leave` 는 가려질 때마다 최신 값으로 다시 보낸다(서버는 마지막 값을 쓴다).
  - 어떤 오류도 페이지로 새어 나가지 않게 전체를 `try` 로 감싼다.

- [ ] **Step 1: 구현**
- [ ] **Step 2: 문법 확인** — `node --check tools/track/client.js`
- [ ] **Step 3: 커밋** (동작 확인은 Task 5 에서 실제 브라우저로 한다)

### Task 5: 컨테이너와 nginx 연결

**Files:**
- Create: `tools/track/Dockerfile`
- Modify: `compose.yaml`, `docker/nginx.conf`

**정한 것:**
- `tools/track/Dockerfile`: `node:24-alpine`, `USER node`(uid 1000), `/data` 를 node 소유로, `CMD ["node","server.mjs"]`. 테스트 파일은 이미지에 넣지 않는다.
- `compose.yaml` 의 `track`: `build: ./tools/track`, `image: portfolio-track:local`, `container_name: portfolio-track`, `restart: unless-stopped`, `mem_limit: 128m`, 포트 `127.0.0.1:${PORTFOLIO_TRACK_PORT:-8132}:8080`, 볼륨 `track-data:/data`, `read_only: true`, `no-new-privileges`, 헬스체크 `/status`.
- `nginx.conf`: `location ~ ^__BASE__/t(\.js)?$` 를 `count` 와 같은 방식(변수 주소, `resolver 127.0.0.11`)으로 `http://track:8080` 에 넘긴다. `X-Real-IP $pf_client_ip`, `X-Pf-Public 1` 을 붙인다. `client_max_body_size 16k`. `sub_filter` 한 줄에 두 스크립트를 같이 넣는다.

- [ ] **Step 1:** 파일 작성
- [ ] **Step 2:** `docker compose up -d --build` → 셋 다 `healthy`
- [ ] **Step 3: 확인**
  - `curl http://localhost:8130/portfolio/t.js` → 200
  - `curl -X POST http://localhost:8130/portfolio/t -d '{}'` → 204
  - `curl https://iftwice.com/portfolio/t/`, `/portfolio/visit/x`, `/portfolio/visits` → 404
  - `docker compose stop track` 뒤 `curl http://localhost:8130/portfolio/` → 200, 다시 `start`
  - 브라우저로 `http://localhost:8130/portfolio/` 를 열어 내려가고, 영상 하나와 링크 하나를 누른 뒤 `http://localhost:8132/?own=1` 에서 그 방문과 구간·누름 기록이 보이는지 확인
  - 공개 주소 `https://iftwice.com/portfolio/?own=1` 로 한 번 열어 기록이 들어오는지 확인
- [ ] **Step 4: 커밋**

### Task 6: 백업과 문서

**Files:**
- Modify: `tools/backup/backup.ps1`, `tools/backup/backup.config.psd1`, `tools/backup/restore-test.ps1`(필요하면), `DOCKER.md`, `.env` 안내가 있으면 그 표

**정한 것:**
- `backup.config.psd1` 에 `TrackVolume = 'portfolio_track-data'` 추가. 비우면 건너뛴다.
- `backup.ps1`: 통계를 뜬 뒤 같은 방식으로 `/data/track.sqlite3` 를 `track-YYYYMMDD-HHMM.sqlite3` 로 뜬다. 로그 한 줄에 `방문 기록 N 건`. 통계와 방문 기록 중 한쪽이 실패해도 다른 쪽은 뜨고, 하나라도 실패하면 종료 코드 1. 오래된 파일 지우기와 외장 디스크 사본도 `track-*.sqlite3` 에 똑같이 적용한다.
- `DOCKER.md`: 맨 위 표에 `track` 줄, "방문자 활동 기록" 절(무엇을 기록하는지, 보는 주소, 내 방문 표시 `?own=1`, 기록하지 않는 것), 백업 절과 "바꿀 수 있는 값" 표(`PORTFOLIO_TRACK_PORT`), "파일" 목록 갱신.

- [ ] **Step 1:** 수정
- [ ] **Step 2:** `pwsh -NoProfile -File tools\backup\backup.ps1` → `backup.log` 에 통계와 방문 기록 `OK` 두 줄(사본까지 네 줄), 파일 두 개 생성
- [ ] **Step 3: 커밋**
