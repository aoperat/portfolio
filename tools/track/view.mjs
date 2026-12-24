/* 보는 화면(HTML)을 글자로 만들어 돌려준다. 이 PC 에서만 열리는 화면이다.
   방문자가 보낸 글자(주소, 누른 것의 글자, 구간 이름 등)는 전부 esc() 를 거쳐서만 내보낸다.
   방문자가 보낸 주소는 링크로 만들지 않고 글자로만 적는다. */

const TZ = process.env.TRACK_TZ || 'Asia/Seoul';
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = v => (v === null || v === undefined ? '' : String(v).replace(/[&<>"']/g, c => ESC[c]));

export function dur(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}시간 ${Math.floor((s % 3600) / 60)}분`;
  if (s >= 60) return `${Math.floor(s / 60)}분 ${s % 60}초`;
  return `${s}초`;
}

const when = ms => new Intl.DateTimeFormat('ko-KR', { timeZone: TZ, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  .format(new Date(ms)).replace(/\.\s*/g, '/').replace(/\/(\d\d:)/, ' $1').replace(/\/$/, '');
const clock = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const DEV = { pc: 'PC', mobile: '휴대폰' };
/* 피드백에서 고른 값의 이름. 값 자체는 tools/track/store.mjs 의 RATINGS, FEEDBACK_TAGS 와 같다. */
const RATING = { good: '좋았어요', ok: '보통이에요', bad: '아쉬웠어요' };
const TAG = {
  clear: '어떤 일을 하는 사람인지 분명했다', concrete: '사례가 구체적이었다', easy: '보기 편했다',
  long: '너무 길었다', unclear: '무엇을 잘하는지 잘 안 보였다', hard: '사례 설명이 어려웠다', heavy: '화면이 무겁거나 느렸다', more: '더 보고 싶은 내용이 있었다',
};
const rating = r => `<b class="r-${RATING[r] ? r : 'x'}">${esc(RATING[r] || r)}</b>`;
const tags = list => list.map(t => `<li>${esc(TAG[t] || t)}</li>`).join('');

const CSS = `
:root{color-scheme:light dark;--bg:#fbfaf8;--fg:#1d1c1a;--mute:#6f6a62;--line:#e4e0d8;--card:#fff;--hot:#b4531a;--bar:#f1d9c6}
@media (prefers-color-scheme:dark){:root{--bg:#131210;--fg:#ece8e1;--mute:#9a938a;--line:#2c2a26;--card:#1b1a17;--hot:#ff9d5c;--bar:#4a2f1c}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 system-ui,"Malgun Gothic",sans-serif}
main{max-width:1080px;margin:0 auto;padding:28px 20px 80px}
h1{font-size:20px;margin:0 0 4px} h2{font-size:15px;margin:36px 0 10px;color:var(--mute);font-weight:600}
a{color:inherit} .mute{color:var(--mute)} .hot{color:var(--hot)}
.lead{font-size:17px;margin:14px 0 0} .lead b{font-size:24px;font-variant-numeric:tabular-nums}
form{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;margin:18px 0 0;padding:12px 14px;background:var(--card);border:1px solid var(--line);border-radius:10px}
select,button{font:inherit;padding:4px 8px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--fg)}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}
th,td{padding:8px 12px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:13px;color:var(--mute);font-weight:600;white-space:nowrap} tr:last-child td{border-bottom:0}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.wrap{overflow-x:auto} .path{word-break:break-all}
.bar{position:relative;min-width:120px} .bar i{position:absolute;inset:6px auto 6px 0;background:var(--bar);border-radius:4px} .bar span{position:relative;padding-left:6px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;list-style:none}
.chips li{padding:3px 10px;background:var(--card);border:1px solid var(--line);border-radius:999px}
.r-good{color:#2f8f6b}.r-ok{color:var(--mute)}.r-bad{color:var(--hot)} .said{white-space:pre-wrap;word-break:break-word}
.chips.small li{padding:1px 8px;font-size:13px}
.fb{margin:18px 0 0;padding:14px 16px;background:var(--card);border:1px solid var(--line);border-radius:10px}
.tag{display:inline-block;padding:0 7px;border:1px solid var(--line);border-radius:999px;font-size:12px;color:var(--mute)}
tr.row:hover td{background:color-mix(in srgb,var(--bar) 35%,transparent)}
ol.tl{list-style:none;margin:0;padding:0;background:var(--card);border:1px solid var(--line);border-radius:10px}
ol.tl li{display:grid;grid-template-columns:64px 92px 1fr;gap:12px;padding:8px 14px;border-bottom:1px solid var(--line)}
ol.tl li:last-child{border-bottom:0} ol.tl time{color:var(--mute);font-variant-numeric:tabular-nums}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 18px;margin:14px 0 0} dt{color:var(--mute)} dd{margin:0;word-break:break-all}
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

function feedbackTable(feedback) {
  if (!feedback.length) return `<h2>피드백</h2><p class="mute">아직 받은 피드백이 없어요.</p>`;
  const rows = feedback.map(f => `<tr><td class="num"><a href="/visit/${esc(f.id)}">${esc(when(f.at))}</a></td>
<td>${rating(f.rating)}${f.own ? ' <span class="tag">내 방문</span>' : ''}</td>
<td>${f.tags.length ? `<ul class="chips small">${tags(f.tags)}</ul>` : ''}</td>
<td class="said">${esc(f.text)}</td>
<td class="path">${esc(f.path)}${f.ref ? ` <span class="mute">ref=${esc(f.ref)}</span>` : ''} <span class="mute">${esc(f.lang)}</span></td></tr>`).join('');
  return `<h2>피드백 ${feedback.length}건 <span class="mute">(시각을 누르면 그 사람이 본 기록으로 가요)</span></h2>
<div class="wrap"><table><thead><tr><th>시각</th><th>어땠나요</th><th>고른 이유</th><th>남긴 말</th><th>들어온 주소</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

export function renderList({ summary, visits, feedback = [], query }) {
  const head = `<h1>포트폴리오 방문자 활동</h1>
<p class="mute">방문 한 건씩, 어디까지 읽고 무엇을 눌렀고 어디서 나갔는지 보여 줘요.</p>${filters(summary, query)}`;
  if (!visits.length) {
    return page('방문자 활동', `${head}<p class="lead">아직 기록된 방문이 없어요.</p>
<p class="mute">기간을 늘리거나 "내 방문 포함"을 켜 보세요. 이 PC 에서 연 방문은 내 방문으로 표시돼요.</p>
${feedbackTable(feedback)}`);
  }
  const total = summary.visits || 1;
  const sections = summary.sections.map(s => `<tr><td>${esc(s.name)}</td>
<td class="bar"><i style="width:${Math.round(100 * s.reached / total)}%"></i><span>${s.reached}/${summary.visits}</span></td>
<td class="num">${dur(s.medianMs)}</td><td class="num">${s.exits || ''}</td></tr>`).join('');
  const clicks = summary.clicks.map(c => `<li>${esc(c.label)} <b>${c.n}</b></li>`).join('');
  const rows = visits.map(v => `<tr class="row"><td class="num"><a href="/visit/${esc(v.id)}">${esc(when(v.started))}</a></td>
<td class="path">${esc(v.path) || '<span class="mute">(모름)</span>'}${v.own ? ' <span class="tag">내 방문</span>' : ''}</td>
<td>${v.ref ? 'ref=' + esc(v.ref) : esc(v.from) || '<span class="mute">직접</span>'}</td>
<td>${esc(DEV[v.dev] || '')} ${esc(v.lang)}</td>
<td class="num">${dur(v.ms)}</td><td class="num">${v.scroll}%</td>
<td>${v.exit ? esc(v.exit) + ' <span class="mute">에서 나감</span>' : ''}</td>
<td><span class="tag" title="같은 날 같은 사람이면 같은 글자예요">${esc(String(v.vhash).slice(0, 4))}</span></td></tr>`).join('');
  return page('방문자 활동', `${head}
<p class="lead">방문 <b>${summary.visits}</b>건 · 머문 시간 가운데값 <b>${dur(summary.medianMs)}</b></p>
${feedbackTable(feedback)}
<h2>구간별 요약</h2>
${sections ? `<div class="wrap"><table><thead><tr><th>구간</th><th>도달한 방문</th><th class="num">머문 시간(가운데값)</th><th class="num">여기서 나감</th></tr></thead><tbody>${sections}</tbody></table></div>` : '<p class="mute">구간 기록이 아직 없어요.</p>'}
<h2>많이 누른 것</h2>
${clicks ? `<ul class="chips">${clicks}</ul>` : '<p class="mute">누른 기록이 아직 없어요.</p>'}
<h2>방문 목록</h2>
<div class="wrap"><table><thead><tr><th>시각</th><th>들어온 주소</th><th>어디서</th><th>기기·언어</th><th class="num">머문 시간</th><th class="num">내려간 곳</th><th>마지막 구간</th><th>방문자</th></tr></thead><tbody>${rows}</tbody></table></div>`);
}

const LINE = {
  enter: () => ['들어옴', ''],
  sec: e => ['구간', `${esc(e.s)} <span class="mute">${dur(e.n)}</span>`],
  click: e => ['누름', `<span class="hot">${esc(e.l) || '(글자 없음)'}</span>${e.h ? ` <span class="mute">→ ${esc(e.h)}</span>` : ''}${e.s ? ` <span class="mute">(${esc(e.s)})</span>` : ''}`],
  video: e => ['영상 재생', `<span class="hot">${esc(e.l)}</span>${e.s ? ` <span class="mute">(${esc(e.s)})</span>` : ''}`],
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
  return page('방문 한 건', `<p><a href="/">← 방문 목록</a></p>
<h1>${esc(when(v.started))} 방문${v.own ? ' <span class="tag">내 방문</span>' : ''}</h1>
<dl>
<dt>들어온 주소</dt><dd>${esc(v.path) || '(모름)'}</dd>
<dt>어디서</dt><dd>${v.ref ? 'ref=' + esc(v.ref) : esc(v.from) || '직접'}</dd>
<dt>기기·언어</dt><dd>${esc(DEV[v.dev] || '')} ${esc(v.lang)} · 화면 ${v.w}×${v.h}</dd>
<dt>머문 시간</dt><dd>${dur(v.ms)} · 가장 멀리 내려간 곳 ${v.scroll}%</dd>
<dt>마지막 구간</dt><dd>${esc(v.exit) || '(기록 없음)'}</dd>
<dt>브라우저</dt><dd class="mute">${esc(v.ua)}</dd>
</dl>
${feedback ? `<div class="fb"><span class="mute">이 방문에서 남긴 피드백</span> · ${rating(feedback.rating)}
${feedback.tags.length ? `<ul class="chips small" style="margin-top:8px">${tags(feedback.tags)}</ul>` : ''}
${feedback.text ? `<p class="said" style="margin:8px 0 0">${esc(feedback.text)}</p>` : ''}</div>` : ''}
<h2>시간순 기록 <span class="mute">(들어온 뒤 지난 시간 · 탭이 가려진 동안은 세지 않아요)</span></h2>
${lines ? `<ol class="tl">${lines}</ol>` : '<p class="mute">기록된 활동이 없어요.</p>'}`);
}
