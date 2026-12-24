/* 방문자 활동 기록 서버. 두 가지 일을 한다.
     1. 방문자 브라우저가 보낸 기록을 받는다:  POST /t   (스크립트는 GET /t.js),  피드백 답변은 POST /f
        web(nginx)이 공개 주소의 <사이트 경로>/t, /t.js, /f 만 여기로 넘겨 준다.
     2. 보는 화면을 내보낸다:                  GET /, GET /visit/<번호>
        이 PC 에서 http://localhost:8132/ 로 열 때만 보인다.
   사용법은 저장소의 DOCKER.md 참고. */
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { renderList, renderVisit } from './view.mjs';

const MAX_BODY = 16 * 1024;   // 요청 하나의 크기
const RATE = 120;             // 한 방문자(IP)가 1분에 보낼 수 있는 요청 수
const GLOBAL_RATE = 600;      // 모든 방문자를 합쳐 1분에 받는 요청 수. IP 를 바꿔 가며 쏟아붓는 경우를 막는다.
const TZ = process.env.TRACK_TZ || 'Asia/Seoul';
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

export function createServer({ store, clientJs, salt, rate = RATE, globalRate = GLOBAL_RATE }) {
  /* 방문자 구분용 해시에 섞는 임의 값. 메모리에만 두고 날짜가 바뀌면 새로 만든다.
     그래서 같은 날 다시 온 사람만 알아볼 수 있고, 저장된 해시에서 IP 를 되짚을 수 없다. */
  let saltDay = '', saltValue = '';
  const daily = salt || (() => {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());   // 한국 날짜 기준으로 하루
    if (day !== saltDay) { saltDay = day; saltValue = randomBytes(16).toString('hex'); }
    return saltValue;
  });
  /* 요청 수 제한. 1분 단위로 세고, 1분이 지나면 통째로 비운다.
     방문자는 IP 로만 구분한다(브라우저 이름을 바꿔 가며 보내도 같은 사람으로 친다). */
  let windowStart = 0, total = 0;
  const hits = new Map();   // IP → 이번 1분 동안 받은 요청 수
  const scriptTag = `"${createHash('sha256').update(clientJs).digest('hex').slice(0, 16)}"`;   // 스크립트 내용의 지문
  function allowed(ip, now) {
    if (now - windowStart >= 60000) { windowStart = now; total = 0; hits.clear(); }
    if (total >= globalRate) return false;
    const n = hits.get(ip) || 0;
    if (n >= rate) return false;
    if (n || hits.size < 20000) hits.set(ip, n + 1);
    total++;
    return true;
  }

  const send = (res, status, type, body = '', extra = {}) => {
    res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', ...extra });
    res.end(body);
  };
  const notFound = res => send(res, 404, 'text/plain; charset=utf-8', 'not found\n');
  const html = (res, body) => send(res, 200, 'text/html; charset=utf-8', body, {
    'Cache-Control': 'no-store',
    // 보는 화면에서는 스크립트를 아예 못 돌게 막는다(글자 바꿔 적기에 구멍이 나도 실행되지 않게).
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
  });

  /* 본문을 읽어서 save(받은 값, {vhash, ua, now}) 에 넘긴다. 활동 기록(/t)과 피드백(/f)이 같이 쓴다. */
  function collect(req, res, save) {
    let size = 0, over = false;
    const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { over = true; chunks.length = 0; } else if (!over) chunks.push(c); });
    req.on('error', () => {});
    req.on('end', () => {
      // 방문자 쪽에는 언제나 204. 틀린 요청에 이유를 알려 주지 않는다.
      send(res, 204, 'text/plain');
      if (over) return;
      try {
        const ua = String(req.headers['user-agent'] || '');
        const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '');
        const vhash = createHash('sha256').update(`${daily()}|${ip}|${ua}`).digest('hex').slice(0, 12);
        const now = Date.now();
        if (!allowed(ip, now)) return;
        save(JSON.parse(Buffer.concat(chunks).toString('utf8')), { vhash, ua, now });
      } catch { /* JSON 이 아니거나 저장 실패: 버린다 */ }
    });
  }

  return http.createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      // 기록은 nginx 를 거쳐 온 것만 받는다(X-Pf-Public 은 nginx 가 붙인다).
      // 이 PC 에서 열어 둔 다른 사이트가 localhost:8132 로 몰래 보내는 것은 받지 않는다.
      if (req.method === 'POST' && (url.pathname === '/t' || url.pathname === '/f')) {
        if (!req.headers['x-pf-public']) { req.resume(); return notFound(res); }
        return collect(req, res, url.pathname === '/t' ? (body, meta) => store.ingest(body, meta) : (body, meta) => store.saveFeedback(body, meta));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return notFound(res);
      if (url.pathname === '/t.js') {
        // 브라우저가 매번 "바뀌었나?"만 물어보게 한다(no-cache). 안 바뀌었으면 내용 없이 304.
        // 오래 캐시하게 두면 스크립트를 고쳐도 방문자에게 몇 시간 뒤에야 퍼진다(Cloudflare 가 4시간으로 늘려 버린다).
        // private 은 앞단(Cloudflare)이 따로 저장해 두지 않게 한다.
        const headers = { 'Cache-Control': 'private, no-cache', ETag: scriptTag };
        if (String(req.headers['if-none-match'] || '').replace(/^W\//, '') === scriptTag) return send(res, 304, 'text/javascript; charset=utf-8', '', headers);
        return send(res, 200, 'text/javascript; charset=utf-8', clientJs, headers);
      }
      if (url.pathname === '/status') return send(res, 200, 'text/plain', 'ok\n');

      // 여기부터 보는 화면. nginx 를 거쳐 온 요청이거나 이 PC 의 주소로 연 것이 아니면 내주지 않는다.
      const host = String(req.headers.host || '').replace(/:\d+$/, '');
      if (req.headers['x-pf-public'] || !LOCAL.has(host)) return notFound(res);
      if (url.pathname === '/') {
        const days = [7, 30, 90, 365].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30;
        const query = { days, path: url.searchParams.get('path') || '', own: url.searchParams.get('own') === '1' };
        return html(res, renderList({ summary: store.summary(query), visits: store.listVisits(query), feedback: store.listFeedback(query), query }));
      }
      const m = /^\/visit\/([A-Za-z0-9_-]{8,40})$/.exec(url.pathname);
      const one = m && store.getVisit(m[1]);
      if (one) return html(res, renderVisit(one));
      return notFound(res);
    } catch {
      if (!res.headersSent) send(res, 500, 'text/plain', 'error\n'); else res.end();
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const store = openStore(process.env.DB || '/data/track.sqlite3');
  const clientJs = readFileSync(new URL('./client.js', import.meta.url), 'utf8');
  const server = createServer({ store, clientJs });
  server.listen(Number(process.env.PORT) || 8080, () => console.log('track: listening on', server.address().port));
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { server.close(() => { store.close(); process.exit(0); }); server.closeAllConnections(); });
}
