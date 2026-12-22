# 이 PC 에서 Docker 로 포트폴리오 띄우기

이 저장소는 빌드 과정이 없는 정적 사이트예요(HTML, CSS, JS, 영상 파일 그대로).
Docker 이미지는 이 파일들을 nginx(가벼운 웹 서버)에 담아서 내보내요.

- 주소: <http://localhost:8130/> (영문은 <http://localhost:8130/?lang=en>)
- `127.0.0.1` 에만 묶여 있어서 **이 PC 안에서만** 열려요. 다른 기기나 인터넷에서는 못 들어와요.
- GitHub Pages(<https://aoperat.github.io/portfolio/>)와는 서로 영향을 주지 않아요.

## 명령

모두 이 저장소 폴더(`compose.yaml` 이 있는 곳)에서 실행해요.

| 하고 싶은 일 | 명령 | 풀어서 |
| --- | --- | --- |
| 켜기 | `docker compose up -d --build` | 이미지를 만들고(`--build`) 뒤에서 계속 돌게(`-d`) 켜요 |
| 끄기 | `docker compose down` | 컨테이너를 멈추고 지워요. 이미지는 남아서 다시 켜면 금방 떠요 |
| 잠깐 멈춤 / 다시 시작 | `docker compose stop` / `docker compose start` | 지우지 않고 멈췄다 켜요 |
| 상태 보기 | `docker compose ps` | `healthy` 라고 나오면 정상이에요 |
| 접속 기록 보기 | `docker compose logs -f` | 누가 어떤 주소를 열었는지 실시간으로 보여 줘요. `Ctrl+C` 로 빠져나와요 |
| 갱신 | `git pull` 후 `docker compose up -d --build` | 새 내용을 받아서 이미지를 다시 만들고 바꿔 끼워요 |

- `restart: unless-stopped` 라서 PC 를 다시 켜도(Docker Desktop 이 뜨면) 자동으로 올라와요. `stop` 이나 `down` 으로 직접 끈 경우만 꺼진 채로 있어요.
- 사이트 파일은 이미지 **안에** 복사돼요. 그래서 파일을 고친 뒤에는 꼭 `--build` 를 붙여 다시 만들어야 반영돼요.
- 헬스체크: Docker 가 30초마다 컨테이너 안에서 `/healthz` 를 불러 보고, 3번 연속 실패하면 `unhealthy` 로 표시해요.

## 바꿀 수 있는 값

같은 폴더에 `.env` 파일을 만들어 적으면 돼요(이 파일은 git 에 올라가지 않아요). 바꾼 뒤에는 `docker compose up -d --build`.

| 이름 | 기본값 | 뜻 |
| --- | --- | --- |
| `PORTFOLIO_PORT` | `8130` | 이 PC 에서 여는 포트 |
| `PORTFOLIO_BASE_PATH` | `/` | 사이트를 둘 경로. `/portfolio` 로 하면 `http://localhost:8130/portfolio/` 에서 열려요(주소의 하위 경로로 공개할 때 써요) |
| `PORTFOLIO_SITE_URL` | 비움 | 검색엔진·공유 미리보기에 적히는 대표 주소. 비워 두면 GitHub Pages 주소 그대로예요. 다른 주소로 공개하게 되면 그 주소를 적어요(예: `https://example.com`) |

예시 `.env`:

```
PORTFOLIO_BASE_PATH=/portfolio
PORTFOLIO_SITE_URL=https://example.com/portfolio
```

페이지 안의 링크는 전부 상대 경로라서, 경로를 바꿔도 화면과 영상은 그대로 나와요.

## 파일

- `Dockerfile` : 이미지 만드는 순서(파일 모으기 → nginx 에 담기)
- `compose.yaml` : 켜는 방법(포트, 자동 재시작, 헬스체크)
- `docker/nginx.conf` : 웹 서버 설정
- `.dockerignore` : 이미지에 넣지 않을 파일 목록(`.git`, `tools` 등)
