# Docker 로 포트폴리오 운영하기

> **2027-01-01 부터 운영은 집 서버(homelab1)에서 돌아요.** 이 PC 의 컨테이너 셋은 멈춰 두었고 다시 켜지 않아요(방문 기록이 둘로 갈라져요).
>
> - 운영 위치: 서버의 `/srv/portfolio` (`compose.yaml` 사본, 데이터 볼륨 `portfolio_stats-data`·`portfolio_track-data`)
> - **내보내기**: 커밋해서 `main` 에 push → 배포 태그 push (`git tag deploy-YYYYMMDD-N && git push origin deploy-YYYYMMDD-N`) 또는 `gh workflow run deploy-prod.yml`. GitHub Actions 가 이미지를 만들어 GHCR 에 올리면 5분 안에 서버가 받아 다시 켜요. `main` 에 push 만 해서는 운영이 바뀌지 않아요.
> - **방문 현황 화면과 통계 화면**은 서버 안에서만 열려요. 이 PC 에서 보려면 `ssh -L 8132:127.0.0.1:8132 -L 8131:127.0.0.1:8131 homelab1` 을 켜 둔 채 <http://localhost:8132/>, <http://localhost:8131/>.
> - **백업**: 서버의 `/srv/portfolio/backup.sh` 가 매일 04:30(한국 시간)에 `/mnt/data/backup/portfolio/` 로 떠요(7일 보관). 이 PC 의 예약 작업 `portfolio-stats-backup` 은 꺼 두었어요.
> - 밖에서 들어오는 길: 서버의 터널(`/srv/tunnel`)이 iftwice.com, dolparo.com 의 `/portfolio` 를 서버의 127.0.0.1:8130 으로 넘겨요.
> - 아래 본문의 `docker compose ...` 명령과 `localhost:813x` 주소는 **서버에서**(`ssh homelab1`, `cd /srv/portfolio`, `sudo docker compose ...`) 쓰는 것으로 읽어 주세요. "갱신"과 `--build` 로 다시 만드는 방법, "통계 백업"·"복원하기"의 Windows 경로는 옛 방식이라 그대로는 맞지 않아요.


이 저장소는 빌드 과정이 없는 정적 사이트예요(HTML, CSS, JS, 영상 파일 그대로).
Docker 묶음에는 세 가지가 들어 있어요.

| 이름 | 하는 일 | 이 PC 에서 여는 주소 | 공개 주소 |
| --- | --- | --- | --- |
| `web` | 사이트를 내보내는 웹 서버(nginx) | <http://localhost:8130/portfolio/> (영문은 뒤에 `?lang=en`) | <https://iftwice.com/portfolio/> |
| `track` | **방문 현황 화면.** 방문 수, 들어온 곳, 방문자 활동(구간별 머문 시간, 누른 것), 피드백 답변 | <http://localhost:8132/> | 없음(이 PC 에서만) |
| `stats` | 예전 방문 통계(GoatCounter). 새 화면 숫자와 견줘 보려고 당분간 같이 돌려요 | <http://localhost:8131/> | 없음(이 PC 에서만) |

- 사이트는 **<https://iftwice.com/portfolio/> 로 공개 중**이에요. 운영 폴더는 `C:\WorkSpaces\portfolio` 예요.
- 컨테이너 자체는 셋 다 `127.0.0.1` 에만 묶여 있어요. 밖에서 들어오는 길은 iftwice.com 쪽에서 `web` 으로 넘겨 주는 것 하나뿐이고, 통계 화면과 활동 기록 화면은 밖에서 열리지 않아요.
- 공개 주소가 `https://iftwice.com/portfolio` 라서, 사이트는 하위 경로 `/portfolio/` 아래에서 열리게 만들어져요.
- 운영 폴더에서 `web` 을 다시 만들면(`up -d --build`) 공개 사이트가 바로 바뀌어요.
- 옛 주소인 GitHub Pages(<https://aoperat.github.io/portfolio/>)는 끄지 않고 **새 주소로 넘겨 주는 역할**로 남겨 뒀어요(아래 "옛 주소에서 넘어오기").

## 명령

모두 이 저장소 폴더(`compose.yaml` 이 있는 곳)에서 실행해요.

| 하고 싶은 일 | 명령 | 풀어서 |
| --- | --- | --- |
| 켜기 | `docker compose up -d --build` | 이미지를 만들고(`--build`) 뒤에서 계속 돌게(`-d`) 켜요 |
| 끄기 | `docker compose down` | 컨테이너를 멈추고 지워요. 이미지와 통계·활동 기록 데이터는 남아요 |
| 잠깐 멈춤 / 다시 시작 | `docker compose stop` / `docker compose start` | 지우지 않고 멈췄다 켜요 |
| 상태 보기 | `docker compose ps` | 셋 다 `healthy` 라고 나오면 정상이에요 |
| 접속 기록 보기 | `docker compose logs -f web` | 누가 어떤 주소를 열었는지 실시간으로 보여 줘요. `Ctrl+C` 로 빠져나와요 |
| 갱신 | `git pull` 후 `docker compose up -d --build` | 새 내용을 받아서 이미지를 다시 만들고 바꿔 끼워요 |

- `restart: unless-stopped` 라서 PC 를 다시 켜도(Docker Desktop 이 뜨면) 자동으로 올라와요. `stop` 이나 `down` 으로 직접 끈 경우만 꺼진 채로 있어요.
- 사이트 파일은 이미지 **안에** 복사돼요. 그래서 파일을 고친 뒤에는 꼭 `--build` 를 붙여 다시 만들어야 반영돼요.
- **`docker compose down -v` 는 쓰지 마세요.** `-v` 는 통계와 활동 기록 데이터가 든 저장 공간(볼륨)까지 지워요.

## 방문 통계 (예전 화면)

평소에는 아래 "방문 현황과 방문자 활동 기록"의 화면(<http://localhost:8132/>) 하나만 보면 돼요. 방문 수와 들어온 곳도 거기에 나와요.
이 통계는 새 화면의 숫자가 맞는지 견줘 보려고 당분간 같이 돌려 둔 거예요. 나라별 방문은 여기에만 있어요.

[GoatCounter](https://www.goatcounter.com/) 를 써요. 프로그램 하나와 파일 하나(SQLite)로 돌아서 메모리를 40MB 쯤만 써요. 쿠키를 쓰지 않아요.

- 통계 화면: <http://localhost:8131/> (이 PC 에서만 열려요)
- 볼 수 있는 것: 주소별 방문 수(Pages), 날짜·시간별 추이(위쪽 그래프), 유입 경로(Top referrers, Campaigns), 브라우저, 나라
- 어떻게 세나요: `web` 이 모든 페이지 끝에 집계 스크립트 한 줄을 끼워 넣어요. 저장소의 HTML 은 그대로예요.
- `localhost` 로 연 방문은 세지 않아요(내가 확인하느라 연 것이 섞이지 않게). 공개 주소로 들어온 방문만 세요.
- 내 방문을 빼고 싶으면: 통계 화면 Settings 의 "Ignore IPs" 에 내 IP 를 적어요.
- 데이터는 `portfolio_stats-data` 라는 볼륨에 있어서 컨테이너를 지웠다 만들어도 남아요. 매일 백업도 떠요(아래 "통계 백업").

### 처음 한 번: 통계 계정 만들기

볼륨이 새것일 때(처음 켰거나 볼륨을 지운 뒤) 한 번만 해요.

```
docker compose exec stats goatcounter db create site -vhost portfolio-stats.localhost -user.email admin@portfolio.local
```

- 풀어서: 돌고 있는 `stats` 컨테이너 안에서 "통계 사이트 하나와 로그인 계정 하나를 만들어라"는 명령이에요. 실행하면 비밀번호를 물어봐요.
- `admin@portfolio.local` 은 로그인 이름일 뿐이라 실제 메일 주소가 아니어도 돼요.
- 비밀번호 바꾸기: 통계 화면 오른쪽 위 User 메뉴에서 해요.

## 방문 현황과 방문자 활동 기록

**방문 한 건마다 안에서 무엇을 했는지**를 적고, 그걸 모아 방문 수와 고칠 곳을 한 화면에 보여 줘요.

- 보는 화면: <http://localhost:8132/> (이 PC 에서만 열려요. 로그인은 없어요)
- 화면은 위에서부터 이렇게 돼 있어요.
  - **먼저 볼 것**: 기록에서 뽑은 고칠 곳. 가장 많이 나가는 구간, 10초 안에 나가는 방문이 많은지, 휴대폰 방문이 유독 짧은지, 피드백에서 겹치는 이유. 잘 되는 것도 같이 나와요.
    방문이 10건보다 적으면 짚지 않아요(몇 건으로 판단하면 틀리기 쉬워서). 피드백은 2건이 같은 이유를 고르면 나와요.
  - **어디까지 읽고, 어디서 나갔나**: 구간마다 본 방문 수, 머문 시간(가운데값), 읽다가(90% 못 내려가고) 거기서 나간 방문 수
  - 머문 시간이 0초로 남은 방문(기록이 끊겼거나 브라우저가 미리 불러오기만 한 것)은 시간 계산에서 빼요
  - **날마다 방문**: 기간이 90일을 넘으면 7일씩 묶어요
  - **방문자가 한 말**: 피드백 답변
  - **방문 한 건씩**: 한 줄이 방문 한 건. 띠는 본 구간 순서와 머문 시간이에요. 시각을 누르면 그 방문의 시간순 기록이 나와요
  - **숫자**: 어디서 왔나, 기기, 많이 누른 것
- "하루 기준 방문자"는 같은 날 같은 사람을 한 명으로 센 거예요. 같은 사람이 다른 날 또 오면 다시 세요(아래 "적지 않는 것" 참고).
- "끝까지 내려갔어요"는 페이지의 90% 넘게 내려간 방문이에요.
- 구간 이름은 `tools/track/labels.mjs` 에서 사람이 읽는 말로 바꿔요. 사이트에 구간을 새로 만들면 거기에 한 줄 더하면 돼요(안 더하면 `id` 가 그대로 보여요).

| 적는 것 | 내용 |
| --- | --- |
| 들어옴 | 주소, `?ref=` 값, 어디서 왔는지(사이트 이름만), 언어, 화면 크기, PC/휴대폰 |
| 구간 | 화면 가운데에 걸려 있던 구간과 그 시간. 구간은 `id` 가 붙은 `section` 과 `article` 이에요 |
| 누름 | 링크·버튼의 글자와 주소 |
| 영상 | 방문자가 눌러서 재생한 영상의 파일 이름(저절로 도는 영상은 적지 않아요) |
| 팝업, 언어 전환 | 열린 팝업의 이름, 바꾼 언어 |
| 나감 | 화면이 보인 총 시간, 가장 멀리 내려간 위치(%) |

- **적지 않는 것**: 입력 내용, 마우스 움직임, 화면 녹화, 쿠키, IP.
  - 방문자 구분은 "그날의 임의 값 + IP + 브라우저 종류"를 섞은 짧은 글자로만 해요. 같은 날 같은 사람이 다시 온 것만 알아볼 수 있고, 날이 바뀌거나 `track` 을 다시 켜면 이어지지 않아요.
- 탭이 가려져 있는 동안은 시간을 세지 않아요.
- 어떻게 적나요: `web` 이 모든 페이지 끝에 스크립트 한 줄(`t.js`)을 끼워 넣고, 공개 주소의 `/portfolio/t.js`, `/portfolio/t`, `/portfolio/f`(피드백 답변) 세 주소만 `track` 으로 넘겨요. 저장소의 HTML 은 그대로예요.
- `track` 이 꺼져 있어도 사이트는 그대로 떠요. 그동안 기록만 빠져요.
- 스크립트(`t.js`)는 브라우저가 열 때마다 바뀌었는지 확인해요. 그래서 고쳐서 다시 띄우면 바로 퍼져요.
- 데이터는 `portfolio_track-data` 볼륨의 SQLite 파일 하나예요(피드백 답변도 여기 들어 있어요). 통계와 같이 매일 백업돼요.

### 피드백 질문

연락처 구간(`#contact`)이 있는 페이지의 맨 끝에 "이 포트폴리오, 어땠나요?" 를 한 번 물어요. 본문과 `/for/<이름>/` 전용 페이지에 나와요.

- 묻는 순서: ① 좋았어요 / 보통이에요 / 아쉬웠어요 중 하나 → ② 이유(여러 개 고를 수 있고 안 골라도 됨) → ③ 한마디(선택) → 보내기
- ①을 누르는 순간 저장돼요. ②③은 "보내기"를 눌러야 덧붙어요. 방문 한 건에 답 하나예요.
- 이름이나 연락처는 묻지 않아요. 답한 뒤에는 같은 탭에서 다시 묻지 않아요.
- 답은 보는 화면(<http://localhost:8132/>)의 "방문자가 한 말"에 나와요. 시각을 누르면 그 답을 남긴 사람이 어디까지 보고 무엇을 눌렀는지로 이어져요.
- 질문 글과 고를 수 있는 이유는 `tools/track/client.js` 의 "피드백 질문" 부분에 한국어·영어로 적혀 있어요. 이유를 더하거나 빼려면 그 목록, `store.mjs` 의 `FEEDBACK_TAGS`, `view.mjs` 의 `TAG` 세 곳을 같이 고쳐요.
- 질문 화면도 스크립트가 끼워 넣는 것이라 저장소의 HTML 에는 없어요. GitHub Pages 쪽에는 나오지 않아요.

### 내 방문 빼기

- 이 PC 에서 `localhost` 로 연 방문은 "내 방문"으로 표시돼요. 보는 화면은 기본으로 내 방문을 숨기고, "내 방문 포함"을 켜면 보여요.
- 공개 주소로 여는 내 브라우저(휴대폰 포함)도 빼려면: <https://iftwice.com/portfolio/?own=1> 을 그 브라우저에서 한 번 열어요. 그 브라우저에 표시가 남아요. 지우려면 `?own=0` 으로 한 번 열어요.

### 코드와 테스트

`tools/track/` 에 있어요. Node 하나로 돌고 따로 설치하는 라이브러리는 없어요.

- `server.mjs` 받는 서버와 보는 화면의 주소, `store.mjs` 저장(SQLite), `view.mjs` 보는 화면, `insight.mjs` 고칠 곳 뽑기, `labels.mjs` 화면에 적는 이름, `client.js` 방문자 브라우저에서 도는 스크립트
- 테스트: `node --test "tools/track/*.test.mjs"` (Node 22.13 이상)
- 고친 뒤 반영: `docker compose up -d --build`

## 통계 백업

매일 새벽 4시 30분에 통계 데이터와 방문자 활동 기록을 각각 통째로 한 벌 떠 둬요. 7일치를 보관해요.

| 무엇 | 어디 |
| --- | --- |
| 예약 작업(Windows 작업 스케줄러) | `portfolio-stats-backup`, 매일 04:30. 창이 뜨지 않게 숨겨서 돌아요 |
| 백업 파일 | `C:\WorkSpaces\portfolio-backup\stats-날짜-시간.sqlite3` (통계), `track-날짜-시간.sqlite3` (활동 기록) |
| 사본(외장 디스크) | `F:\01_server-backup\portfolio-stats\`. 디스크가 꽂혀 있지 않으면 건너뛰어요 |
| 결과 기록 | `C:\WorkSpaces\portfolio-backup\backup.log`. 한 줄에 `OK` / `FAIL` / `SKIP` |
| 설정(폴더, 보관 일수) | `tools/backup/backup.config.psd1` |

- 통계와 활동 기록 중 한쪽이 실패해도 다른 쪽은 떠요. 하나라도 실패하면 `backup.log` 에 `FAIL` 이 남아요.
- 방식: sqlite3 의 `.backup` 명령이에요. 통계 서버를 **멈추지 않고**, 기록되는 도중이어도 깨지지 않은 한 벌을 떠 줘요.
  - 돌아가는 중에 파일을 그냥 복사하면 아직 본 파일에 합쳐지지 않은 기록이 빠지거나 파일이 깨질 수 있어요.
  - GoatCounter 의 내보내기는 방문 기록만 나오고 계정·설정이 빠져요.
  - GoatCounter 이미지에는 sqlite3 명령이 없어서, 같은 볼륨을 잠깐 붙인 보조 컨테이너(`portfolio-stats-backup:local`, `tools/backup/Dockerfile`)에서 떠요. 뜬 뒤에는 파일이 멀쩡한지 검사(integrity_check)해요.
- 백업 폴더를 저장소 폴더 **밖에** 둔 이유: 사이트 이미지는 저장소 폴더를 통째로 담아요. 안에 두면 방문자 기록과 로그인 정보가 든 파일이 사이트와 함께 공개될 수 있어요. 혹시 안에 생겨도 섞이지 않게 `.gitignore` 와 `.dockerignore` 에 `backups/`, `*.sqlite3` 를 적어 뒀어요.
- PC 가 꺼져 있어 04:30 을 놓치면 켜진 뒤에 돌아요.

| 하고 싶은 일 | 명령 |
| --- | --- |
| 지금 한 번 백업 | `pwsh -NoProfile -File tools\backup\backup.ps1` |
| 백업이 복원되는지 시험(운영 통계는 건드리지 않아요) | `pwsh -NoProfile -File tools\backup\restore-test.ps1` |
| 예약 작업 다시 등록 | `pwsh -NoProfile -File tools\backup\register-task.ps1` |

### 복원하기

통계가 깨졌거나 볼륨을 잃었을 때, 백업 파일 하나를 골라 되돌려요. **백업을 뜬 시각 이후의 방문 기록은 사라져요.** 운영 폴더에서 실행해요.

```
docker compose stop stats
docker run --rm --network none -v portfolio_stats-data:/data -v C:\WorkSpaces\portfolio-backup:/in:ro portfolio-stats-backup:local sh -c "cp -a /data/db.sqlite3 /data/db.sqlite3.before-restore; rm -f /data/db.sqlite3-wal /data/db.sqlite3-shm; cp /in/stats-20261222-0430.sqlite3 /data/db.sqlite3 && chown 1000:1000 /data/db.sqlite3"
docker compose start stats
```

- 풀어서: ① 통계 서버를 잠깐 멈추고 ② 지금 파일을 `db.sqlite3.before-restore` 라는 이름으로 옆에 남겨 둔 다음 백업 파일로 바꿔 끼우고 ③ 다시 켜요. 사이트(`web`)는 그대로 열려 있어요.
- `stats-20261222-0430.sqlite3` 자리에 되돌릴 백업 파일 이름을 적어요. 외장 디스크의 사본을 쓰려면 `C:\WorkSpaces\portfolio-backup` 자리에 `F:\01_server-backup\portfolio-stats` 을 적어요.
- 켠 뒤 <http://localhost:8131/> 에 로그인해서 숫자가 보이면 끝이에요. 문제없으면 남겨 둔 `db.sqlite3.before-restore` 는 지워도 돼요.
- 볼륨까지 없어진 경우: `docker compose up -d` 로 먼저 띄운 뒤 위 순서를 그대로 해요("처음 한 번: 통계 계정 만들기"는 하지 않아도 돼요. 계정도 백업에 들어 있어요).

## 지원용 전용 주소 (`/for/<이름>/`)

지원처마다 주소를 따로 만들어 두면, 통계에서 어느 지원처가 봤는지 구분돼요.

```
node tools/for/new.mjs acme "Acme" "백엔드 개발자 지원" "Application for Backend Engineer"
```

- 풀어서: `for/acme/index.html` 을 틀(`tools/for/template.html`)에서 찍어 내요. 주소는 `https://iftwice.com/portfolio/for/acme/` 가 돼요.
- 끝에 `--secret` 을 붙이면 `acme-k3x9` 처럼 무작위 글자가 붙어서, 회사 이름만으로는 주소를 짐작할 수 없어요.
- 만든 뒤 `for/acme/index.html` 에서 "고쳐 쓰는 부분"(인사말)과 `PICKS`(먼저 보여 줄 사례)를 손봐요.
- 반영: `git add for/acme`, `git commit`, 그다음 `docker compose up -d --build`.
- 통계에서 구분되는 방법
  - 전용 페이지를 연 횟수: Pages 목록의 `/portfolio/for/acme` 줄
  - 거기서 포트폴리오 본문으로 넘어간 횟수: 버튼 주소에 `?ref=acme` 가 붙어서 Campaigns 에 `acme` 로 잡혀요
- 검색엔진에 안 잡히게: 페이지 안에 `noindex` 표시가 있고, 서버도 `/for/` 아래 모든 응답에 `X-Robots-Tag: noindex, nofollow` 를 붙여요.

## 옛 주소에서 넘어오기

이력서와 지원서에 이미 돌린 `https://aoperat.github.io/portfolio/...` 주소는 같은 경로의 `https://iftwice.com/portfolio/...` 로 넘어가요. 그 전에 쓰던 `https://dolparo.com/portfolio/...` 도 같은 경로의 iftwice.com 으로 넘어가요.

- 방식: 모든 페이지 `<head>` 맨 위에 한 줄짜리 스크립트가 있어요. 주소가 `aoperat.github.io` 일 때만 `https://iftwice.com` + 같은 경로 + `?lang=` 같은 꼬리 + `#` 위치로 바로 옮겨요. iftwice.com 이나 localhost 에서는 아무 일도 하지 않아요.
  - GitHub Pages 는 서버에서 넘겨 주는 방식(301)을 지원하지 않아서 스크립트로 해요. 뒤로 가기를 눌러도 옛 주소로 돌아가지 않아요.
- 자바스크립트가 꺼진 브라우저: 페이지 맨 위에 새 주소 링크가 보여요(`<noscript data-moved>` 한 줄). 이 안내는 옛 주소에서만 필요해서, Docker 이미지를 만들 때는 빼요.
- 검색엔진·공유 미리보기: canonical, og:url, og:image 가 전부 iftwice.com 주소예요.
- **GitHub Pages 를 끄면 옛 주소가 404 가 돼요.** 옛 주소를 돌린 곳이 남아 있는 동안은 켜 두세요.
- 새 HTML 파일을 만들 때는 `<head>` 바로 아래의 그 스크립트 한 줄과 `<body>` 바로 아래의 안내 한 줄을 같이 넣어요. `tools/for/new.mjs` 로 찍는 전용 페이지에는 틀에 이미 들어 있어요.

## 바꿀 수 있는 값

같은 폴더에 `.env` 파일을 만들어 적으면 돼요(이 파일은 git 에 올라가지 않아요). 바꾼 뒤에는 `docker compose up -d --build`.

| 이름 | 기본값 | 뜻 |
| --- | --- | --- |
| `PORTFOLIO_PORT` | `8130` | 사이트를 이 PC 에서 여는 포트 |
| `PORTFOLIO_STATS_PORT` | `8131` | 통계 화면을 이 PC 에서 여는 포트 |
| `PORTFOLIO_TRACK_PORT` | `8132` | 방문자 활동 기록 화면을 이 PC 에서 여는 포트 |
| `PORTFOLIO_BASE_PATH` | `/portfolio` | 사이트를 둘 경로. `/` 로 하면 주소 맨 위(`http://localhost:8130/`)에서 열려요 |
| `PORTFOLIO_SITE_URL` | `https://iftwice.com/portfolio` | 검색엔진·공유 미리보기에 적히는 대표 주소. 저장소 HTML 에도 이 주소가 적혀 있어서, 다른 값을 줄 때만 그 값으로 바꿔서 내보내요 |

페이지 안의 링크는 전부 상대 경로라서, 경로를 바꿔도 화면과 영상은 그대로 나와요.

## 파일

- `Dockerfile` : 이미지 만드는 순서(파일 모으기 → nginx 에 담기)
- `compose.yaml` : 켜는 방법(포트, 자동 재시작, 헬스체크, 통계, 활동 기록)
- `docker/nginx.conf` : 웹 서버 설정
- `.dockerignore` : 이미지에 넣지 않을 파일 목록(`.git`, `tools` 등)
- `tools/for/` : 지원용 전용 주소를 만드는 도구와 틀
- `tools/track/` : 방문자 활동 기록 서버와 방문자 쪽 스크립트
- `tools/backup/` : 통계와 활동 기록 백업(`backup.ps1`), 설정, 복원 시험(통계만), 예약 작업 등록
