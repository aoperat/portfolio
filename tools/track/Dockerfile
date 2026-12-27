# 방문자 활동 기록 서버 이미지. Node 하나와 파일 몇 개뿐이고, 따로 설치하는 라이브러리는 없다.
# 사용법은 저장소의 DOCKER.md 참고. compose.yaml 의 track 이 이 폴더를 빌드한다.
FROM node:24-alpine

WORKDIR /app
COPY server.mjs store.mjs view.mjs insight.mjs labels.mjs client.js ./

# 기록 파일(SQLite)이 놓이는 곳. 볼륨이 여기에 붙는다. node 사용자(1000)로 돌린다.
RUN mkdir /data && chown node:node /data
USER node
ENV NODE_ENV=production PORT=8080 DB=/data/track.sqlite3 NODE_NO_WARNINGS=1

EXPOSE 8080
CMD ["node", "server.mjs"]
