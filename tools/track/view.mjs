/* 보는 화면(HTML)을 글자로 만들어 돌려준다. 이 PC 에서만 열리는 화면이다.
   방문 통계와 방문자 활동, 피드백을 한 화면에 모았고, 맨 위에 "고칠 곳"(insight.mjs)을 먼저 보여 준다.
   방문자가 보낸 글자(주소, 누른 것의 글자, 구간 이름 등)는 전부 esc() 를 거쳐서만 내보낸다.
   방문자가 보낸 주소는 링크로 만들지 않고 글자로만 적는다.
   화면에서는 스크립트가 돌지 않는다(server.mjs 의 CSP). 그래서 그림도 전부 HTML 과 CSS 로만 그린다. */
import { analyze, MIN_VISITS, WEEKLY_OVER } from './insight.mjs';
import { DONE_SCROLL, MAX_LIST } from './store.mjs';
import { RATING, TAG, DEV, secName, dur } from './labels.mjs';

export { dur };

const TZ = process.env.TRACK_TZ || 'Asia/Seoul';
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const MAX_ROWS = 200;             // 방문 목록에 그리는 줄 수(최근 것부터)
const TRACK_FULL = 10 * 60000;    // 구간 띠가 가득 차는 머문 시간
const FIRST_ROWS = 15;            // 방문 목록에서 바로 보이는 줄 수. 나머지는 접어 둔다.
const FIRST_SAID = 4;             // 피드백도 마찬가지

export const esc = v => (v === null || v === undefined ? '' : String(v).replace(/[&<>"']/g, c => ESC[c]));

const when = ms => new Intl.DateTimeFormat('ko-KR', { timeZone: TZ, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  .format(new Date(ms)).replace(/\.\s*/g, '/').replace(/\/(\d\d:)/, ' $1').replace(/\/$/, '');
const clock = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const pct = (n, of) => (of ? Math.round(100 * n / of) : 0);
const rating = r => `<b class="r-${RATING[r] ? r : 'x'}">${esc(RATING[r] || r)}</b>`;
const tags = list => list.map(t => `<li>${esc(TAG[t] || t)}</li>`).join('');
const sec = s => esc(secName(s));
const from = v => (v.ref ? 'ref=' + esc(v.ref) : esc(v.from) || '직접');
const own = v => (v.own ? ' <span class="tag">내 방문</span>' : '');

const CSS = `
:root{color-scheme:light dark;--bg:#f4f6f3;--card:#fff;--fg:#17211b;--mute:#66736b;--line:#dfe5df;--ac:#1f7a55;--soft:#d9ece2;--warn:#c2410c;--warnbg:#fdeee4;
--c0:#9fd3bb;--c1:#5fb391;--c2:#1f7a55;--c3:#8fb8d8;--c4:#4f86b5;--c5:#c9b26a}
@media (prefers-color-scheme:dark){:root{--bg:#101512;--card:#171d19;--fg:#e6ede8;--mute:#8d9a92;--line:#27302a;--ac:#5fd39a;--soft:#1d3a2c;--warn:#ff9466;--warnbg:#3a2015;
--c0:#2f6b52;--c1:#3f8f6d;--c2:#5fd39a;--c3:#35607f;--c4:#5c9bd0;--c5:#9a8440}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 system-ui,"Malgun Gothic",sans-serif}
main{max-width:1040px;margin:0 auto;padding:32px 20px 80px}
a{color:inherit} .mute,small{color:var(--mute)} small{font-size:13px}
.head{display:flex;flex-wrap:wrap;gap:12px 20px;justify-content:space-between;align-items:center}
h1{font-size:26px;margin:0;letter-spacing:-.02em}
h2{font-size:13px;margin:34px 0 10px;color:var(--mute);font-weight:600}
form{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;font-size:14px;color:var(--mute)}
select,button{font:inherit;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--fg)}
button{background:var(--fg);color:var(--bg);border-color:var(--fg);padding:4px 14px;cursor:pointer}
.sum{margin:10px 0 0;font-size:16px;color:var(--mute)} .sum b{color:var(--fg);font-variant-numeric:tabular-nums}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px}
.todo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:10px}
.t{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--warn);border-radius:12px;padding:14px 16px}
.t.ok{border-left-color:var(--ac)}
.badge{display:inline-block;font-size:12px;padding:1px 9px;border-radius:999px;background:var(--warnbg);color:var(--warn);font-weight:600}
.t.ok .badge{background:var(--soft);color:var(--ac)}
.t h3{margin:8px 0 4px;font-size:16px;letter-spacing:-.01em;word-break:keep-all} .t p{margin:0;color:var(--mute);font-size:14px}
.flow{display:grid;gap:9px}
.fr{display:grid;grid-template-columns:minmax(90px,190px) 1fr 76px 78px 96px;gap:12px;align-items:center;font-size:14px}
.fr.th{font-size:12px;color:var(--mute)} .fr>:nth-child(n+3){text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.fr i{display:block;height:12px;border-radius:6px;background:var(--line);overflow:hidden} .fr i b{display:block;height:100%;background:var(--ac);border-radius:6px}
.fr.drop i b{background:var(--warn)} .fr.drop>:last-child{color:var(--warn);font-weight:600} .fr>:first-child{overflow-wrap:anywhere}
.days{display:flex;align-items:flex-end;gap:2px;height:96px;border-bottom:1px solid var(--line)}
.days i{flex:1;min-width:1px;background:var(--soft);border-radius:3px 3px 0 0} .days i.max{background:var(--ac)} .days i.zero{background:var(--line)}
.axis{display:flex;justify-content:space-between;font-size:12px;color:var(--mute);margin-top:4px}
.q{margin:0 0 14px;padding-left:12px;border-left:3px solid var(--soft)} .q:last-child{margin:0}
.q p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere} .q small{display:block}
.chips{display:inline-flex;flex-wrap:wrap;gap:4px;margin:0;padding:0;list-style:none;vertical-align:middle}
.chips li,.tag{display:inline-block;padding:0 8px;border:1px solid var(--line);border-radius:999px;font-size:12px;color:var(--mute)}
.r-good{color:var(--ac)}.r-ok,.r-x{color:var(--mute)}.r-bad{color:var(--warn)}
.vis{list-style:none;margin:0;padding:0}
.vis li{display:grid;grid-template-columns:96px 1fr;gap:14px;padding:11px 0;border-bottom:1px solid var(--line);font-size:14px}
.vis li:first-child{padding-top:0} .vis li:last-child{border:0;padding-bottom:0}
details{margin-top:14px;padding-top:12px;border-top:1px solid var(--line)} summary{cursor:pointer;color:var(--ac);font-size:14px;font-weight:600} details[open] summary{margin-bottom:14px}
.vis small{display:block;margin-top:2px} .vis time{color:var(--mute);font-variant-numeric:tabular-nums;white-space:nowrap} .vis div{min-width:0;overflow-wrap:anywhere}
.track{display:flex;height:10px;border-radius:5px;overflow:hidden;background:var(--line);margin:6px 0 3px}
.track i{display:block;height:100%} .track i.cx{flex:0 0 5px;background:var(--warn)}
.c0{background:var(--c0)}.c1{background:var(--c1)}.c2{background:var(--c2)}.c3{background:var(--c3)}.c4{background:var(--c4)}.c5{background:var(--c5)}
.key{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0 0 14px;padding:0;list-style:none;font-size:12px;color:var(--mute)}
.key i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
.nums{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}
.nums h3{margin:0 0 8px;font-size:13px;color:var(--mute);font-weight:600}
.nums ul{list-style:none;margin:0;padding:0;font-size:14px}
.nums li{display:flex;justify-content:space-between;gap:12px;padding:3px 0} .nums li span{overflow-wrap:anywhere} .nums li b{font-variant-numeric:tabular-nums;white-space:nowrap}
ol.tl{list-style:none;margin:0}
ol.tl li{display:grid;grid-template-columns:56px 84px 1fr;gap:12px;padding:8px 0;border-bottom:1px solid var(--line)}
ol.tl li:first-child{padding-top:0} ol.tl li:last-child{border-bottom:0;padding-bottom:0}
ol.tl time{color:var(--mute);font-variant-numeric:tabular-nums} ol.tl span{min-width:0;overflow-wrap:anywhere} .hot{color:var(--ac);font-weight:600}
dl{display:grid;grid-template-columns:max-content 1fr;gap:5px 20px;margin:0} dt{color:var(--mute)} dd{margin:0;overflow-wrap:anywhere}
@media (max-width:640px){.fr{grid-template-columns:1fr 76px 80px;gap:4px 10px} .fr i{grid-column:1/-1;order:9} .fr>:nth-child(4){display:none} .fr.th i{display:none}
.vis li{grid-template-columns:1fr;gap:2px} ol.tl li{grid-template-columns:44px 1fr} ol.tl li>:nth-child(2){display:none}}
`;

const page = (title, body) => `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><main>${body}</main></body></html>`;

function filters(summary, query) {
  const days = [7, 30, 90, 365].map(d => `<option value="${d}"${Number(query.days) === d ? ' selected' : ''}>최근 ${d}일</option>`).join('');
  const paths = [...new Set([...(summary.paths || []), ...(query.path ? [query.path] : [])])]
    .map(p => `<option value="${esc(p)}"${p === query.path ? ' selected' : ''}>${esc(p)}</option>`).join('');
  return `<form method="get" action="/">
<label>기간 <select name="days">${days}</select></label>
<label>들어온 주소 <select name="path"><option value="">전체</option>${paths}</select></label>
<label><input type="checkbox" name="own" value="1"${query.own ? ' checked' : ''}> 내 방문 포함</label>
<button>보기</button></form>`;
}

function feedbackBlock(feedback) {
  if (!feedback.length) return `<h2>방문자가 한 말</h2><p class="mute">아직 받은 피드백이 없어요.</p>`;
  const item = f => `<div class="q">${f.text ? `<p>${esc(f.text)}</p>` : ''}
<small>${rating(f.rating)}${own(f)} · <a href="/visit/${esc(f.id)}">${esc(when(f.at))}</a> · ${esc(f.path)}${f.ref ? ` ref=${esc(f.ref)}` : ''} ${esc(f.lang)}</small>
${f.tags.length ? `<ul class="chips">${tags(f.tags)}</ul>` : ''}</div>`;
  return `<h2>방문자가 한 말 · 피드백 ${feedback.length}건 <span class="mute">(시각을 누르면 그 사람이 본 기록으로 가요)</span></h2>
<div class="card">${fold(feedback.map(item), FIRST_SAID)}</div>`;
}

/* 앞의 몇 개만 보여 주고 나머지는 접어 둔다. 스크립트 없이 열리도록 details 를 쓴다. */
const fold = (items, first, wrap = x => x) => (items.length <= first ? wrap(items.join(''))
  : `${wrap(items.slice(0, first).join(''))}<details><summary>나머지 ${items.length - first}건 보기</summary>${wrap(items.slice(first).join(''))}</details>`);

const cardsBlock = a => {
  if (a.cards.length) {
    return `<div class="todo">${a.cards.map(c => `<div class="t${c.tone === 'ok' ? ' ok' : ''}"><span class="badge">${esc(c.badge)}</span><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p></div>`).join('')}</div>`;
  }
  return a.enough
    ? `<p class="card mute">지금 기록에서는 눈에 띄게 나쁜 곳이 없어요.</p>`
    : `<p class="card mute">방문이 ${MIN_VISITS}건 이상 쌓이면 여기에 고칠 곳을 짚어 드려요. 지금은 ${a.total}건이라 아래 기록을 한 건씩 보는 편이 정확해요.</p>`;
};

function flowBlock(sections, total) {
  if (!sections.length) return '<p class="mute">구간 기록이 아직 없어요.</p>';
  // 다 읽기 전에 가장 많이 나간 구간에 색을 넣는다. 연락처는 다 읽고 나가는 자리라 뺀다.
  const early = s => (s.name === 'contact' ? 0 : s.early || 0);
  const most = Math.max(...sections.map(early), 0);
  const rows = sections.map(s => `<div class="fr${most >= 2 && early(s) === most ? ' drop' : ''}"><span>${sec(s.name)}</span>
<i><b style="width:${pct(s.reached, total)}%"></b></i><span>${s.reached}/${total}</span><span>${dur(s.medianMs)}</span><span title="끝까지 내려간 뒤 나간 것까지 치면 ${s.exits}건">${s.early ? s.early + '건 나감' : ''}</span></div>`).join('');
  return `<div class="card flow"><div class="fr th"><span>구간</span><i></i><span>본 방문</span><span>머문 시간</span><span>읽다가 나감</span></div>${rows}</div>`;
}

function daysBlock(days, weekly) {
  const max = Math.max(...days.map(d => d.n), 0);
  if (!max) return '';
  const top = days.find(d => d.n === max);
  const bars = days.map(d => `<i class="${d.n === max ? 'max' : d.n ? '' : 'zero'}" style="height:${d.n ? Math.max(4, pct(d.n, max)) : 1}%" title="${esc(d.label)} · ${d.n}건"></i>`).join('');
  return `<h2>${weekly ? '주마다' : '날마다'} 방문 <span class="mute">(가장 많았던 ${weekly ? '주' : '날'} ${esc(top.label)}${weekly ? '부터 7일' : ''} · ${max}건)</span></h2>
<div class="card"><div class="days">${bars}</div><div class="axis"><span>${esc(days[0].label)}</span><span>${weekly ? '오늘' : esc(days[days.length - 1].label)}</span></div></div>`;
}

function visitsBlock(visits, summary, feedback) {
  const order = new Map((summary.sections || []).map((s, i) => [s.name, i]));
  const said = new Map(feedback.map(f => [f.id, f.rating]));
  const trails = summary.trails instanceof Map ? summary.trails : new Map();
  const key = [...order.keys()].slice(0, 12).map((name, i) => `<li><i class="c${i % 6}"></i>${sec(name)}</li>`).join('');
  const rows = visits.slice(0, MAX_ROWS).map(v => {
    const trail = trails.get(v.id) || [];
    const sum = trail.reduce((n, [, ms]) => n + ms, 0);
    const scale = Math.min(1, sum / TRACK_FULL) * 100 / (sum || 1);
    const segs = trail.map(([name, ms]) => `<i class="c${(order.get(name) ?? 0) % 6}" style="width:${(ms * scale).toFixed(2)}%" title="${sec(name)} ${dur(ms)}"></i>`).join('');
    const done = v.scroll >= DONE_SCROLL;
    return `<li><time><a href="/visit/${esc(v.id)}">${esc(when(v.started))}</a></time>
<div>${from(v)} · ${esc(DEV[v.dev] || '')} ${esc(v.lang)} · <b>${dur(v.ms)}</b> · ${v.scroll}%까지 내려감${own(v)}${said.has(v.id) ? ' · ' + rating(said.get(v.id)) : ''}
${segs ? `<div class="track">${segs}${done ? '' : '<i class="cx"></i>'}</div>` : ''}
<small>${esc(v.path) || '(주소 모름)'}${v.exit ? ` · ${done ? '끝까지 내려간 뒤 ' : ''}${sec(v.exit)}에서 나감` : ''} · <span title="같은 날 같은 사람이면 같은 글자예요">${esc(String(v.vhash).slice(0, 4))}</span></small></div></li>`;
  });
  return `<h2>방문 한 건씩 <span class="mute">(띠는 본 구간 순서와 머문 시간 · 10분이면 가득 차요${visits.length > MAX_ROWS ? ` · 최근 ${MAX_ROWS}건만 보여요` : ''})</span></h2>
<div class="card">${key ? `<ul class="key">${key}<li><i style="background:var(--warn)"></i>끝까지 내려가기 전에 나감</li></ul>` : ''}${fold(rows, FIRST_ROWS, x => `<ul class="vis">${x}</ul>`)}</div>`;
}

function numbersBlock(a, summary) {
  const list = (title, items) => `<div class="card"><h3>${title}</h3>${items.length ? `<ul>${items.map(([k, v]) => `<li><span>${k}</span><b>${v}</b></li>`).join('')}</ul>` : '<p class="mute">아직 없어요.</p>'}</div>`;
  const dev = name => [DEV[name], `${a.devices[name].n}건 · ${dur(a.devices[name].medianMs)}`];
  return `<h2>숫자</h2><div class="nums">
${list('어디서 왔나', a.sources.map(s => [esc(s.label), s.n + '건']))}
${list('기기 (방문 수 · 머문 시간 가운데값)', [dev('pc'), dev('mobile')].filter(([, v]) => !v.startsWith('0건')))}
${list('많이 누른 것', (summary.clicks || []).slice(0, 10).map(c => [esc(c.label), c.n + '번']))}</div>`;
}

export function renderList({ summary, visits, feedback = [], query, now = Date.now() }) {
  const head = `<div class="head"><h1>고칠 곳</h1>${filters(summary, query)}</div>`;
  if (!visits.length) {
    return page('포트폴리오 방문 현황', `${head}<p class="sum">아직 기록된 방문이 없어요.</p>
<p class="mute">기간을 늘리거나 "내 방문 포함"을 켜 보세요. 이 PC 에서 연 방문은 내 방문으로 표시돼요.</p>
${feedbackBlock(feedback)}`);
  }
  const a = analyze({ summary, visits, feedback, query, now, tz: TZ });
  return page('포트폴리오 방문 현황', `${head}
<p class="sum">최근 ${Number(query.days)}일 동안 <b>${a.total}번</b>${a.total >= MAX_LIST ? `(최근 ${MAX_LIST}건까지만 세요)` : ''} 방문했고(하루 기준 방문자 <b>${a.visitors}명</b>), <b>${pct(a.done, a.total)}%</b>가 끝까지 내려갔어요.
머문 시간 가운데값은 <b>${dur(summary.medianMs)}</b>, 받은 피드백은 <b>${feedback.length}건</b>이에요.</p>
<h2>먼저 볼 것</h2>${cardsBlock(a)}
<h2>어디까지 읽고, 어디서 나갔나</h2>${flowBlock(summary.sections || [], a.total)}
${daysBlock(a.days, Number(query.days) > WEEKLY_OVER)}
${feedbackBlock(feedback)}
${visitsBlock(visits, summary, feedback)}
${numbersBlock(a, summary)}`);
}

const LINE = {
  enter: () => ['들어옴', ''],
  sec: e => ['구간', `${sec(e.s)} <span class="mute">${dur(e.n)}</span>`],
  click: e => ['누름', `<span class="hot">${esc(e.l) || '(글자 없음)'}</span>${e.h ? ` <span class="mute">→ ${esc(e.h)}</span>` : ''}${e.s ? ` <span class="mute">(${sec(e.s)})</span>` : ''}`],
  video: e => ['영상 재생', `<span class="hot">${esc(e.l)}</span>${e.s ? ` <span class="mute">(${sec(e.s)})</span>` : ''}`],
  dialog: e => ['팝업 열림', esc(e.l)],
  lang: e => ['언어 전환', esc(e.l)],
};

export function renderVisit({ visit: v, events, feedback = null }) {
  const begin = e => (e.k === 'sec' ? Math.max(0, e.t - e.n) : e.t);
  /* 한 구간에 오래 머물면 15초마다 잘려서 온다. 바로 이어지는 같은 구간 조각은 한 줄로 합친다. */
  const merged = [];
  let prev = null;
  for (const e of [...events].sort((a, b) => begin(a) - begin(b))) {
    if (e.k !== 'sec') { merged.push(e); continue; }
    if (prev && prev.s === e.s && begin(e) - prev.t <= 1500) { prev.n += e.n; prev.t = e.t; continue; }
    prev = { ...e };
    merged.push(prev);
  }
  const lines = merged.filter(e => LINE[e.k]).map((e, i) => ({ e, i, at: begin(e) })).sort((a, b) => a.at - b.at || a.i - b.i)
    .map(({ e, at }) => { const [kind, text] = LINE[e.k](e); return `<li><time>${clock(at)}</time><span class="mute">${kind}</span><span>${text}</span></li>`; }).join('');
  return page('방문 한 건', `<p><a href="/">← 전체 보기</a></p>
<div class="head"><h1>${esc(when(v.started))} 방문${own(v)}</h1></div>
<h2>이 방문</h2>
<dl class="card">
<dt>들어온 주소</dt><dd>${esc(v.path) || '(모름)'}</dd>
<dt>어디서</dt><dd>${from(v)}</dd>
<dt>기기·언어</dt><dd>${esc(DEV[v.dev] || '')} ${esc(v.lang)} · 화면 ${v.w}×${v.h}</dd>
<dt>머문 시간</dt><dd>${dur(v.ms)} · 가장 멀리 내려간 곳 ${v.scroll}%</dd>
<dt>마지막 구간</dt><dd>${sec(v.exit) || '(기록 없음)'}</dd>
<dt>브라우저</dt><dd class="mute">${esc(v.ua)}</dd>
</dl>
${feedback ? `<h2>이 방문에서 남긴 피드백</h2><div class="card"><div class="q">${feedback.text ? `<p>${esc(feedback.text)}</p>` : ''}
<small>${rating(feedback.rating)}</small>${feedback.tags.length ? `<ul class="chips">${tags(feedback.tags)}</ul>` : ''}</div></div>` : ''}
<h2>시간순 기록 <span class="mute">(들어온 뒤 지난 시간 · 탭이 가려진 동안은 세지 않아요)</span></h2>
${lines ? `<ol class="tl card">${lines}</ol>` : '<p class="mute">기록된 활동이 없어요.</p>'}`);
}
