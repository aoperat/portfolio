/* 방문 기록 저장소. SQLite 파일 하나.
   방문자 브라우저가 보낸 묶음(batch)을 검사해서 넣고, 보는 화면이 쓸 목록과 요약을 꺼내 준다.
   밖에서 온 값은 전부 여기서 모양을 확인하고 길이를 자른다. */
import { DatabaseSync } from 'node:sqlite';

const ID = /^[A-Za-z0-9_-]{8,40}$/;
const KINDS = new Set(['enter', 'sec', 'click', 'video', 'dialog', 'lang', 'leave']);
/* 피드백에서 고를 수 있는 값. 방문자 쪽 스크립트(client.js)와 보는 화면(view.mjs)이 같은 이름을 쓴다. */
export const RATINGS = new Set(['good', 'ok', 'bad']);
export const FEEDBACK_TAGS = new Set(['clear', 'concrete', 'easy', 'long', 'unclear', 'hard', 'heavy', 'more']);
const MAX_BATCH = 50;       // 요청 하나에 받는 이벤트 수
const MAX_VISIT = 2000;     // 방문 한 건에 받는 이벤트 수
const DAY = 86400000;
export const MAX_LIST = 2000;      // 화면 하나에 꺼내는 방문 수(최근 것부터)
export const DONE_SCROLL = 90;   // 이만큼(%) 내려갔으면 끝까지 본 방문
const MAX_TRAILS = 200;     // 구간 띠를 만들어 주는 방문 수(최근 것부터)
const MAX_TRAIL = 40;       // 띠 하나에 담는 칸 수

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0);
const median = a => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/* maxPages: 파일 크기 한도(4KB 쪽 수, 기본 200MB). 다 차면 더 받지 않고 버린다. 누가 기록을 쏟아부어도 디스크가 차지 않게.
   maxKeys : 요약을 만들 때 모으는 서로 다른 글자(누른 것, 구간 이름)의 수 한도. 화면을 열 때 메모리가 터지지 않게. */
export function openStore(path, { maxPages = 51200, maxKeys = 5000 } = {}) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA max_page_count = ${int(maxPages, 1e7) || 51200};
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS visits (
      id TEXT PRIMARY KEY, grp TEXT NOT NULL, started INTEGER NOT NULL, last INTEGER NOT NULL,
      path TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL DEFAULT '', src TEXT NOT NULL DEFAULT '',
      lang TEXT NOT NULL DEFAULT '', dev TEXT NOT NULL DEFAULT '', w INTEGER NOT NULL DEFAULT 0, h INTEGER NOT NULL DEFAULT 0,
      ua TEXT NOT NULL DEFAULT '', vhash TEXT NOT NULL DEFAULT '', own INTEGER NOT NULL DEFAULT 0,
      ms INTEGER NOT NULL DEFAULT 0, scroll INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS visits_started ON visits (started);
    CREATE TABLE IF NOT EXISTS events (
      visit_id TEXT NOT NULL, seq INTEGER NOT NULL, t INTEGER NOT NULL, k TEXT NOT NULL,
      s TEXT NOT NULL DEFAULT '', l TEXT NOT NULL DEFAULT '', h TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS events_visit ON events (visit_id, t);
    CREATE TABLE IF NOT EXISTS feedback (
      visit_id TEXT PRIMARY KEY, grp TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, updated INTEGER NOT NULL,
      rating TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '',
      path TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT '', own INTEGER NOT NULL DEFAULT 0, vhash TEXT NOT NULL DEFAULT '',
      n INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS feedback_at ON feedback (at);
    CREATE TABLE IF NOT EXISTS batches (visit_id TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (visit_id, seq)) WITHOUT ROWID;
  `);

  const q = {
    batch: db.prepare('INSERT OR IGNORE INTO batches (visit_id, seq) VALUES (?, ?)'),
    visit: db.prepare('SELECT n FROM visits WHERE id = ?'),
    newVisit: db.prepare('INSERT INTO visits (id, grp, started, last, path, ua, vhash, own) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
    touch: db.prepare('UPDATE visits SET last = max(last, ?), n = n + ? WHERE id = ?'),
    enter: db.prepare('UPDATE visits SET path = ?, ref = ?, src = ?, lang = ?, dev = ?, w = ?, h = ? WHERE id = ?'),
    leave: db.prepare('UPDATE visits SET ms = max(ms, ?), scroll = max(scroll, ?) WHERE id = ?'),   // 늦게 온 옛 묶음이 줄이지 못하게 큰 쪽을 남긴다
    event: db.prepare('INSERT INTO events (visit_id, seq, t, k, s, l, h, n) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
    one: db.prepare('SELECT * FROM visits WHERE id = ?'),
    events: db.prepare('SELECT t, k, s, l, h, n FROM events WHERE visit_id = ? ORDER BY t, rowid'),
    // 같은 방문에서 다시 보내면(평가를 누른 뒤 이유를 적어 보냄) 처음 시각은 두고 내용만 바꾼다.
    // n 은 방문자 쪽에서 매긴 보낸 순서. 먼저 보낸 것이 늦게 도착해도 나중 답을 덮어쓰지 못한다.
    feedback: db.prepare(`INSERT INTO feedback (visit_id, grp, at, updated, rating, tags, text, path, lang, own, vhash, n) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (visit_id) DO UPDATE SET updated = excluded.updated, rating = excluded.rating, tags = excluded.tags, text = excluded.text, n = excluded.n
      WHERE excluded.n >= feedback.n`),
  };

  /* 방문 줄 + 계산한 값. ms 는 나갈 때 보낸 값이고, 그게 없으면(탭이 그냥 죽었으면) 구간 시간을 더해서 쓴다.
     exit 는 마지막으로 보고 있던 구간. */
  const SELECT = `
    SELECT v.id, v.grp, v.started, v.last, v.path, v.ref, v.src AS "from", v.lang, v.dev, v.w, v.h, v.ua, v.vhash, v.own, v.scroll,
      CASE WHEN v.ms > 0 THEN v.ms ELSE coalesce((SELECT sum(n) FROM events e WHERE e.visit_id = v.id AND e.k = 'sec'), 0) END AS ms,
      coalesce((SELECT s FROM events e WHERE e.visit_id = v.id AND e.k = 'sec' ORDER BY t DESC, rowid DESC LIMIT 1), '') AS exit
    FROM visits v`;
  const row = r => (r ? { ...r, own: !!r.own } : null);

  function select({ days, path, own, now = Date.now() }) {
    const where = ['v.started >= ?'], args = [now - int(days, 3650) * DAY];
    if (!own) where.push('v.own = 0');
    if (path) { where.push('v.path = ?'); args.push(String(path)); }
    return db.prepare(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY v.started DESC, v.id LIMIT ${MAX_LIST}`).all(...args).map(row);
  }
  /* 기간 안에 들어온 주소들(주소 고르는 칸에 쓴다). 주소로 거르기 전의 것. */
  function pathsIn({ days, own, now = Date.now() }) {
    return db.prepare(`SELECT DISTINCT path FROM visits v WHERE v.started >= ? AND v.path != ''${own ? '' : ' AND v.own = 0'} ORDER BY path LIMIT 500`)
      .all(now - int(days, 3650) * DAY).map(r => r.path);
  }

  /* 묶음 하나를 넣는다. 받은 이벤트 수를 돌려준다(모양이 틀렸거나 이미 받은 묶음이면 0). */
  function ingest(batch, { vhash = '', ua = '', now = Date.now() } = {}) {
    if (!batch || typeof batch !== 'object' || Array.isArray(batch)) return 0;
    const { v, seq } = batch;
    if (typeof v !== 'string' || !ID.test(v)) return 0;
    if (!Number.isInteger(seq) || seq < 0 || seq > 100000) return 0;
    if (!Array.isArray(batch.events)) return 0;
    const events = batch.events.slice(0, MAX_BATCH)
      .filter(e => e && typeof e === 'object' && KINDS.has(e.k) && typeof e.t === 'number' && Number.isFinite(e.t));
    if (!events.length) return 0;
    const grp = typeof batch.g === 'string' && ID.test(batch.g) ? batch.g : v;

    db.exec('BEGIN IMMEDIATE');
    try {
      if (!q.batch.run(v, seq).changes) { db.exec('ROLLBACK'); return 0; }   // sendBeacon 이 같은 묶음을 두 번 보낸 경우
      let have = q.visit.get(v)?.n;
      if (have === undefined) {
        const span = Math.max(...events.map(e => int(e.t, DAY)));
        q.newVisit.run(v, grp, now - span, now, str(batch.p, 300), str(ua, 200), str(vhash, 40), batch.own === true ? 1 : 0);
        have = 0;
      }
      let stored = 0, taken = 0;
      for (const e of events) {
        const d = e.d && typeof e.d === 'object' ? e.d : {};
        if (e.k === 'leave') { q.leave.run(int(d.ms, DAY), int(d.scroll, 100), v); taken++; continue; }
        if (have + stored >= MAX_VISIT) continue;
        if (e.k === 'enter') {
          q.enter.run(str(d.path, 300), str(d.ref, 60), str(d.from, 100), str(d.lang, 5),
            d.dev === 'mobile' ? 'mobile' : 'pc', int(d.w, 20000), int(d.h, 20000), v);
        }
        q.event.run(v, seq, int(e.t, DAY), e.k, str(e.s, 40), str(e.l, 60), str(e.h, 300), int(e.n, DAY));
        stored++; taken++;
      }
      q.touch.run(now, stored, v);
      db.exec('COMMIT');
      return taken;
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* 이미 되돌려진 경우 */ }
      throw err;
    }
  }

  const listVisits = query => select(query);

  function getVisit(id) {
    if (typeof id !== 'string' || !ID.test(id)) return null;
    const visit = row(db.prepare(`${SELECT} WHERE v.id = ?`).get(id));
    return visit ? { visit, events: q.events.all(id), feedback: fbRow(db.prepare(`${FEEDBACK} WHERE f.visit_id = ?`).get(id)) } : null;
  }

  /* 피드백. 방문 한 건에 하나. 방문 기록이 없어도(스크립트 일부만 도착한 경우) 받아 둔다. */
  const FEEDBACK = `SELECT f.visit_id AS id, f.at, f.updated, f.rating, f.tags, f.text, f.path, f.lang, f.own, coalesce(v.ref, '') AS ref
    FROM feedback f LEFT JOIN visits v ON v.id = f.visit_id`;
  const fbRow = r => (r ? { ...r, own: !!r.own, tags: r.tags ? r.tags.split(',') : [] } : null);

  function saveFeedback(f, { vhash = '', now = Date.now() } = {}) {
    if (!f || typeof f !== 'object' || Array.isArray(f)) return false;
    if (typeof f.v !== 'string' || !ID.test(f.v) || !RATINGS.has(f.rating)) return false;
    const tags = [...new Set(Array.isArray(f.tags) ? f.tags.filter(t => FEEDBACK_TAGS.has(t)) : [])];
    const grp = typeof f.g === 'string' && ID.test(f.g) ? f.g : f.v;
    q.feedback.run(f.v, grp, now, now, f.rating, tags.join(','), str(f.text, 1000).trim(), str(f.p, 300), str(f.lang, 5), f.own === true ? 1 : 0, str(vhash, 40), int(f.n, 100000));
    return true;
  }

  function listFeedback({ days, path, own, now = Date.now() }) {
    const where = ['f.at >= ?'], args = [now - int(days, 3650) * DAY];
    if (!own) where.push('f.own = 0');
    if (path) { where.push('f.path = ?'); args.push(String(path)); }
    return db.prepare(`${FEEDBACK} WHERE ${where.join(' AND ')} ORDER BY f.at DESC LIMIT 500`).all(...args).map(fbRow);
  }

  /* 맨 위 요약. 구간은 방문자들이 처음 본 시점이 이른 순서(대체로 페이지 위에서 아래)로 늘어놓는다. */
  function summary(query) {
    const visits = select(query);   // 방문 목록(listVisits)과 같은 줄들. 그래야 화면의 "몇 건 중 몇 건"이 맞는다.
    const paths = pathsIn(query);
    const secs = new Map();     // 구간 이름 → { dwell: [방문별 합], first: [방문별 처음 본 시점], exits, early }
    const clicks = new Map();
    const trails = new Map();   // 방문 번호 → 본 구간 순서 [[이름, 머문 시간], ...]. 목록 위쪽 MAX_TRAILS 건만.
    const watched = [], rest = [];   // 영상을 튼 방문 / 안 튼 방문의 머문 시간
    // 한도를 넘으면 새 이름은 더 모으지 않는다(이미 모은 이름은 계속 센다).
    const sec = name => secs.get(name) ?? (secs.size < maxKeys ? secs.set(name, { dwell: [], first: [], exits: 0, early: 0 }).get(name) : null);
    for (const v of visits) {
      const mine = new Map();
      const trail = trails.size < MAX_TRAILS ? trails.set(v.id, []).get(v.id) : null;
      let video = false, full = false;   // full: 띠가 한도까지 찼다. 그 뒤는 담지 않는다.
      for (const e of q.events.all(v.id)) {
        if (e.k === 'video') video = true;
        if (e.k === 'sec' && e.s) {
          if (trail && !full) {
            const tail = trail[trail.length - 1];
            if (tail && tail[0] === e.s) tail[1] += e.n;            // 15초마다 잘려 온 같은 구간은 한 칸으로
            else if (trail.length < MAX_TRAIL) trail.push([e.s, e.n]);
            else full = true;
          }
          const m = mine.get(e.s) ?? (mine.size < maxKeys ? mine.set(e.s, { dwell: 0, first: e.t - e.n }).get(e.s) : null);
          if (m) m.dwell += e.n;
        } else if ((e.k === 'click' || e.k === 'video') && e.l) {
          const label = e.k === 'video' ? '▶ ' + e.l : e.l;
          if (clicks.has(label) || clicks.size < maxKeys) clicks.set(label, (clicks.get(label) ?? 0) + 1);
        }
      }
      for (const [name, m] of mine) { const s = sec(name); if (s) { s.dwell.push(m.dwell); s.first.push(m.first); } }
      const last = v.exit && secs.get(v.exit);
      if (last) { last.exits++; if (v.scroll < DONE_SCROLL) last.early++; }
      if (v.ms > 0) (video ? watched : rest).push(v.ms);
    }
    const avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
    return {
      visits: visits.length,
      medianMs: median(visits.map(v => v.ms).filter(Boolean)),   // 0 은 시간을 재지 못한 방문이라 뺀다
      sections: [...secs].map(([name, s]) => ({ name, reached: s.dwell.length, medianMs: median(s.dwell), exits: s.exits, early: s.early, at: avg(s.first) }))
        .sort((a, b) => a.at - b.at || a.name.localeCompare(b.name)).map(({ at, ...rest }) => rest),
      clicks: [...clicks].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).slice(0, 20),
      paths,
      trails,
      video: { visits: watched.length, medianMs: median(watched), restMedianMs: median(rest) },
    };
  }

  return { ingest, listVisits, getVisit, summary, saveFeedback, listFeedback, close: () => db.close() };
}
