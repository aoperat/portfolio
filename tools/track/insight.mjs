/* 기록에서 "고칠 곳"을 뽑는다. 보는 화면(view.mjs) 맨 위에 쓰인다.
   숫자를 세고 문장을 만들 뿐이고, HTML 은 만들지 않는다(글자는 view.mjs 가 esc() 로 바꿔 적는다). */
import { TAG, GOOD_TAGS, BAD_TAGS, secName, dur } from './labels.mjs';
import { DONE_SCROLL } from './store.mjs';

export const MIN_VISITS = 10;     // 이보다 적으면 "고칠 곳"을 짚지 않는다(몇 건으로 판단하면 틀리기 쉽다)
const QUICK_MS = 10000;           // 이 안에 끝난 방문은 "바로 나감"
const DAY = 86400000;

const median = a => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const pct = (n, of) => (of ? Math.round(100 * n / of) : 0);

/* 날짜별 방문 수. 90일까지는 하루 한 칸, 그보다 길면 7일 한 칸(오늘부터 거꾸로 7일씩). 오래된 것부터.
   기간은 "지금부터 N일 전 이 시각"까지라서 맨 앞 칸은 하루(또는 한 주)가 다 차지 않는다. */
export const WEEKLY_OVER = 90;
function buckets(visits, days, now, tz) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz });
  const key = ms => fmt.format(new Date(ms));
  const step = days > WEEKLY_OVER ? 7 : 1;
  const slot = new Map(), out = [], last = Math.floor(days / step);
  for (let i = days; i >= 0; i--) {
    const k = key(now - i * DAY);
    if (slot.has(k)) continue;
    const at = last - Math.floor(i / step);
    if (!out[at]) out[at] = { label: k.slice(5).replace('-', '/'), n: 0 };
    slot.set(k, out[at]);
  }
  for (const v of visits) { const b = slot.get(key(v.started)); if (b) b.n++; }
  return out.filter(Boolean);
}

const source = v => (v.ref ? 'ref=' + v.ref : v.from || '직접');

export function analyze({ summary, visits, feedback = [], query, now = Date.now(), tz = 'Asia/Seoul' }) {
  const total = visits.length;
  const count = (list, of) => { const m = new Map(); for (const x of list) m.set(of(x), (m.get(of(x)) ?? 0) + 1); return m; };
  // 머문 시간이 0 인 방문은 시간을 재지 못한 것(기록이 끊겼거나 미리 불러오기만 한 것)이라 시간 계산에서 뺀다.
  const dev = name => { const of = visits.filter(v => v.dev === name), ms = of.map(v => v.ms).filter(Boolean); return { n: of.length, timed: ms.length, medianMs: median(ms) }; };
  const timed = visits.filter(v => v.ms > 0).length;
  const quick = visits.filter(v => v.ms > 0 && v.ms < QUICK_MS).length;
  const done = visits.filter(v => v.scroll >= DONE_SCROLL).length;
  const devices = { pc: dev('pc'), mobile: dev('mobile') };
  const tagCount = count(feedback.flatMap(f => f.tags), t => t);
  const top = names => names.map(t => ({ t, n: tagCount.get(t) ?? 0 })).sort((a, b) => b.n - a.n)[0];

  const cards = [];
  const warn = (badge, title, text) => cards.push({ tone: 'warn', badge, title, text });
  const ok = (badge, title, text) => cards.push({ tone: 'ok', badge, title, text });
  const enough = total >= MIN_VISITS;
  if (enough) {
    // 1. 다 읽기 전에 가장 많이 나가는 구간. 끝까지 내려간 뒤 나간 방문과 연락처는 세지 않는다(다 읽고 나가는 자리라서).
    const leak = (summary.sections || []).filter(s => s.name !== 'contact' && s.early >= 3 && s.early / total >= 0.2)
      .sort((a, b) => b.early - a.early)[0];
    if (leak) warn('많이 나감', `"${secName(leak.name)}"에서 가장 많이 나가요`, `방문 ${total}건 중 ${leak.early}건(${pct(leak.early, total)}%)이 다 읽기 전에 여기서 끝났어요. 여기 머문 시간은 가운데값 ${dur(leak.medianMs)}예요.`);
    // 2. 들어오자마자 나가는 방문
    if (timed >= MIN_VISITS && quick / timed >= 0.4) warn('바로 나감', `${pct(quick, timed)}%가 10초 안에 나가요`, `머문 시간을 잰 방문 ${timed}건 중 ${quick}건이 10초를 못 채웠어요. 첫 화면만 보고도 어떤 일을 하는 사람인지 알 수 있는지 살펴보세요.`);
    // 3. 휴대폰이 유독 짧다
    const { pc, mobile } = devices;
    if (pc.timed >= 3 && mobile.timed >= 3 && mobile.medianMs < pc.medianMs / 2) warn('휴대폰', '휴대폰 방문이 훨씬 짧아요', `머문 시간 가운데값이 PC는 ${dur(pc.medianMs)}(${pc.timed}건), 휴대폰은 ${dur(mobile.medianMs)}(${mobile.timed}건)예요.`);
  }
  // 피드백은 사람이 직접 한 말이라 방문 수가 적어도 2건이 겹치면 알려 준다.
  const bad = top(BAD_TAGS), good = top(GOOD_TAGS);
  if (bad.n >= 2) warn('피드백', `"${TAG[bad.t]}"가 ${bad.n}건`, `피드백 ${feedback.length}건 중 ${bad.n}건이 이 이유를 골랐어요.`);
  if (enough) {
    const { visits: n = 0, medianMs = 0, restMedianMs = 0 } = summary.video || {};
    if (n >= 3 && total - n >= 3 && medianMs >= restMedianMs * 1.5) ok('잘 되는 것', '영상을 튼 사람이 더 오래 머물러요', `영상을 튼 방문 ${n}건(${pct(n, total)}%)은 가운데값 ${dur(medianMs)}, 안 튼 방문은 ${dur(restMedianMs)}예요.`);
  }
  if (good.n >= 2) ok('잘 되는 것', `"${TAG[good.t]}"가 ${good.n}건`, `피드백 ${feedback.length}건 중 ${good.n}건이 이 이유를 골랐어요.`);

  return {
    total, enough, timed, quick, done, devices, cards,
    visitors: new Set(visits.map(v => v.vhash || v.id)).size,
    days: buckets(visits, query.days, now, tz),
    sources: [...count(visits, source)].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n || (a.label < b.label ? -1 : 1)).slice(0, 8),
    ratings: Object.fromEntries(count(feedback, f => f.rating)),
  };
}
