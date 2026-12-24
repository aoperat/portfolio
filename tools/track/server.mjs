/* 방문자 활동 기록 서버. 두 가지 일을 한다.
     1. 방문자 브라우저가 보낸 기록을 받는다:  POST /t   (스크립트는 GET /t.js)
        web(nginx)이 공개 주소의 <사이트 경로>/t 와 /t.js 만 여기로 넘겨 준다.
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
const RATE = 120;             // 한 방문자가 1분에 보낼 수 있는 요청 수
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

export function createServer({ store, clientJs, salt }) {
  /* 방문자 구분용 해시에 섞는 임의 값. 메모리에만 두고 날짜가 바뀌면 새로 만든다.
     그래서 같은 날 다시 온 사람만 알아볼 수 있고, 저장된 해시에서 IP 를 되짚을 수 없다. */
  let saltDay = '', saltValue = '';
  const daily = salt || (() => {
    const day = new Date().toISOString().slice(0, 10);
    if (day !== saltDay) { saltDay = day; saltValue = randomBytes(16).toString('hex'); }
    return saltValue;
  });
  const hits = new Map();   // 해시 → 최근 1분 동안 요청한 시각들
  function allowed(key, now) {
    const list = (hits.get(key) || []).filter(t => now - t < 60000);
    const ok = list.length < RATE;
    if (ok) list.push(now);
    hits.set(key, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] >= 60000) hits.delete(k);
    return ok;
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

  function collect(req, res) {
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
        if (!allowed(vhash, now)) return;
        store.ingest(JSON.parse(Buffer.concat(chunks).toString('utf8')), { vhash, ua, now });
      } catch { /* JSON 이 아니거나 저장 실패: 버린다 */ }
    });
  }

  return http.createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (req.method === 'POST' && url.pathname === '/t') return collect(req, res);
      if (req.method !== 'GET' && req.method !== 'HEAD') return notFound(res);
      if (url.pathname === '/t.js') return send(res, 200, 'text/javascript; charset=utf-8', clientJs, { 'Cache-Control': 'public, max-age=600' });
      if (url.pathname === '/status') return send(res, 200, 'text/plain', 'ok\n');

      // 여기부터 보는 화면. nginx 를 거쳐 온 요청이거나 이 PC 의 주소로 연 것이 아니면 내주지 않는다.
      const host = String(req.headers.host || '').replace(/:\d+$/, '');
      if (req.headers['x-pf-public'] || !LOCAL.has(host)) return notFound(res);
      if (url.pathname === '/') {
        const days = [7, 30, 90, 365].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30;
        const query = { days, path: url.searchParams.get('path') || '', own: url.searchParams.get('own') === '1' };
        return html(res, renderList({ summary: store.summary(query), visits: store.listVisits(query), query }));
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
