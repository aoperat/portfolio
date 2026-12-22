# 이 PC 에서 Docker 로 포트폴리오 띄우기

이 저장소는 빌드 과정이 없는 정적 사이트예요(HTML, CSS, JS, 영상 파일 그대로).
Docker 묶음에는 두 가지가 들어 있어요.

| 이름 | 하는 일 | 이 PC 에서 여는 주소 |
| --- | --- | --- |
| `web` | 사이트를 내보내는 웹 서버(nginx) | <http://localhost:8130/portfolio/> (영문은 뒤에 `?lang=en`) |
| `stats` | 방문 통계(GoatCounter) | <http://localhost:8131/> |

- 둘 다 `127.0.0.1` 에만 묶여 있어서 **이 PC 안에서만** 열려요. 밖에 공개하려면 터널 설정을 따로 해야 해요.
- 공개 주소가 `https://dolparo.com/portfolio` 라서, 사이트는 하위 경로 `/portfolio/` 아래에서 열리게 만들어져요.
- GitHub Pages(<https://aoperat.github.io/portfolio/>)와는 서로 영향을 주지 않아요.

## 명령

모두 이 저장소 폴더(`compose.yaml` 이 있는 곳)에서 실행해요.

| 하고 싶은 일 | 명령 | 풀어서 |
| --- | --- | --- |
| 켜기 | `docker compose up -d --build` | 이미지를 만들고(`--build`) 뒤에서 계속 돌게(`-d`) 켜요 |
| 끄기 | `docker compose down` | 컨테이너를 멈추고 지워요. 이미지와 통계 데이터는 남아요 |
| 잠깐 멈춤 / 다시 시작 | `docker compose stop` / `docker compose start` | 지우지 않고 멈췄다 켜요 |
| 상태 보기 | `docker compose ps` | 둘 다 `healthy` 라고 나오면 정상이에요 |
| 접속 기록 보기 | `docker compose logs -f web` | 누가 어떤 주소를 열었는지 실시간으로 보여 줘요. `Ctrl+C` 로 빠져나와요 |
| 갱신 | `git pull` 후 `docker compose up -d --build` | 새 내용을 받아서 이미지를 다시 만들고 바꿔 끼워요 |

- `restart: unless-stopped` 라서 PC 를 다시 켜도(Docker Desktop 이 뜨면) 자동으로 올라와요. `stop` 이나 `down` 으로 직접 끈 경우만 꺼진 채로 있어요.
- 사이트 파일은 이미지 **안에** 복사돼요. 그래서 파일을 고친 뒤에는 꼭 `--build` 를 붙여 다시 만들어야 반영돼요.
- **`docker compose down -v` 는 쓰지 마세요.** `-v` 는 통계 데이터가 든 저장 공간(볼륨)까지 지워요.

## 방문 통계

[GoatCounter](https://www.goatcounter.com/) 를 써요. 프로그램 하나와 파일 하나(SQLite)로 돌아서 메모리를 40MB 쯤만 써요. 쿠키를 쓰지 않아요.

- 통계 화면: <http://localhost:8131/> (이 PC 에서만 열려요)
- 볼 수 있는 것: 주소별 방문 수(Pages), 날짜·시간별 추이(위쪽 그래프), 유입 경로(Top referrers, Campaigns), 브라우저, 나라
- 어떻게 세나요: `web` 이 모든 페이지 끝에 집계 스크립트 한 줄을 끼워 넣어요. 저장소의 HTML 은 그대로예요.
- `localhost` 로 연 방문은 세지 않아요(내가 확인하느라 연 것이 섞이지 않게). 공개 주소로 들어온 방문만 세요.
- 내 방문을 빼고 싶으면: 통계 화면 Settings 의 "Ignore IPs" 에 내 IP 를 적어요.
- 데이터는 `portfolio_stats-data` 라는 볼륨에 있어서 컨테이너를 지웠다 만들어도 남아요.

### 처음 한 번: 통계 계정 만들기

볼륨이 새것일 때(처음 켰거나 볼륨을 지운 뒤) 한 번만 해요.

```
docker compose exec stats goatcounter db create site -vhost portfolio-stats.localhost -user.email admin@portfolio.local
```

- 풀어서: 돌고 있는 `stats` 컨테이너 안에서 "통계 사이트 하나와 로그인 계정 하나를 만들어라"는 명령이에요. 실행하면 비밀번호를 물어봐요.
- `admin@portfolio.local` 은 로그인 이름일 뿐이라 실제 메일 주소가 아니어도 돼요.
- 비밀번호 바꾸기: 통계 화면 오른쪽 위 User 메뉴에서 해요.

## 지원용 전용 주소 (`/for/<이름>/`)

지원처마다 주소를 따로 만들어 두면, 통계에서 어느 지원처가 봤는지 구분돼요.

```
node tools/for/new.mjs acme "Acme" "백엔드 개발자 지원" "Application for Backend Engineer"
```

- 풀어서: `for/acme/index.html` 을 틀(`tools/for/template.html`)에서 찍어 내요. 주소는 `https://dolparo.com/portfolio/for/acme/` 가 돼요.
- 끝에 `--secret` 을 붙이면 `acme-k3x9` 처럼 무작위 글자가 붙어서, 회사 이름만으로는 주소를 짐작할 수 없어요.
- 만든 뒤 `for/acme/index.html` 에서 "고쳐 쓰는 부분"(인사말)과 `PICKS`(먼저 보여 줄 사례)를 손봐요.
- 반영: `git add for/acme`, `git commit`, 그다음 `docker compose up -d --build`.
- 통계에서 구분되는 방법
  - 전용 페이지를 연 횟수: Pages 목록의 `/portfolio/for/acme` 줄
  - 거기서 포트폴리오 본문으로 넘어간 횟수: 버튼 주소에 `?ref=acme` 가 붙어서 Campaigns 에 `acme` 로 잡혀요
- 검색엔진에 안 잡히게: 페이지 안에 `noindex` 표시가 있고, 서버도 `/for/` 아래 모든 응답에 `X-Robots-Tag: noindex, nofollow` 를 붙여요.

## 바꿀 수 있는 값

같은 폴더에 `.env` 파일을 만들어 적으면 돼요(이 파일은 git 에 올라가지 않아요). 바꾼 뒤에는 `docker compose up -d --build`.

| 이름 | 기본값 | 뜻 |
| --- | --- | --- |
| `PORTFOLIO_PORT` | `8130` | 사이트를 이 PC 에서 여는 포트 |
| `PORTFOLIO_STATS_PORT` | `8131` | 통계 화면을 이 PC 에서 여는 포트 |
| `PORTFOLIO_BASE_PATH` | `/portfolio` | 사이트를 둘 경로. `/` 로 하면 주소 맨 위(`http://localhost:8130/`)에서 열려요 |
| `PORTFOLIO_SITE_URL` | `https://dolparo.com/portfolio` | 검색엔진·공유 미리보기에 적히는 대표 주소. 저장소에 적힌 GitHub Pages 주소를 이 값으로 바꿔서 내보내요 |

페이지 안의 링크는 전부 상대 경로라서, 경로를 바꿔도 화면과 영상은 그대로 나와요.

## 파일

- `Dockerfile` : 이미지 만드는 순서(파일 모으기 → nginx 에 담기)
- `compose.yaml` : 켜는 방법(포트, 자동 재시작, 헬스체크, 통계)
- `docker/nginx.conf` : 웹 서버 설정
- `.dockerignore` : 이미지에 넣지 않을 파일 목록(`.git`, `tools` 등)
- `tools/for/` : 지원용 전용 주소를 만드는 도구와 틀
