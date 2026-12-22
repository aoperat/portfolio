# 통계 백업용 보조 이미지: sqlite3 명령 하나만 든 작은 리눅스.
# GoatCounter 이미지에는 sqlite3 명령이 없어서 따로 둔다. backup.ps1 이 없으면 알아서 만든다.
#   docker build -t portfolio-stats-backup:local tools/backup
FROM alpine:3.22
RUN apk add --no-cache sqlite
