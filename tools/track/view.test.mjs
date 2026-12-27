import test from 'node:test';
import assert from 'node:assert/strict';
import { renderList, renderVisit, esc, dur } from './view.mjs';

const visit = (over = {}) => ({ id: 'visit-aaaa', grp: 'visit-aaaa', started: Date.UTC(2026, 11, 24, 12, 3), last: Date.UTC(2026, 11, 24, 12, 5),
  path: '/portfolio/for/distru/', ref: 'distru', from: '', lang: 'ko', dev: 'pc', w: 1280, h: 800, ua: 'UA', vhash: 'abcdef123456',
  own: false, ms: 130000, scroll: 62, exit: 'projecthub', ...over });
const empty = { visits: 0, medianMs: 0, sections: [], clicks: [], paths: [], trails: new Map(), video: { visits: 0, medianMs: 0, restMedianMs: 0 } };
const query = { days: 30, path: '', own: false };

test('durations read like "2분 10초"', () => {
  assert.equal(dur(130000), '2분 10초');
  assert.equal(dur(8000), '8초');
  assert.equal(dur(60000), '1분 0초');
  assert.equal(dur(0), '0초');
  assert.equal(dur(3725000), '1시간 2분');
});

test('esc turns markup into text', () => {
  assert.equal(esc(`<a href="x" onclick='y'>&`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;');
  assert.equal(esc(null), '');
  assert.equal(esc(12), '12');
});

test('text sent by a visitor never becomes markup', () => {
  const evil = '<script>alert(1)</script>', evil2 = '"><img onerror=x src=y>';
  const v = visit({ path: evil2, ref: evil, from: evil, lang: evil, exit: evil, ua: evil, vhash: evil, id: 'visit-aaaa' });
  const list = renderList({
    summary: { visits: 1, medianMs: 1000, sections: [{ name: evil, reached: 1, medianMs: 1000, exits: 1, early: 1 }], clicks: [{ label: evil, n: 1 }], paths: [evil2],
      trails: new Map([['visit-aaaa', [[evil2, 5000], [evil, 1000]]]]) },
    visits: [v], query: { days: 30, path: evil2, own: false },
  });
  const one = renderVisit({ visit: v, events: [
    { t: 0, k: 'enter', s: '', l: '', h: '', n: 0 },
    { t: 5000, k: 'sec', s: evil, l: '', h: '', n: 5000 },
    { t: 6000, k: 'click', s: evil, l: evil, h: 'javascript:alert(1)//' + evil2, n: 0 },
    { t: 7000, k: 'video', s: '', l: evil, h: '', n: 0 },
    { t: 8000, k: 'dialog', s: '', l: evil, h: '', n: 0 },
    { t: 9000, k: 'lang', s: '', l: evil, h: '', n: 0 },
  ] });
  for (const html of [list, one]) {
    assert.ok(!html.includes('<script>alert'), 'script tag leaked');
    assert.ok(!html.includes('<img onerror'), 'img tag leaked');
    assert.ok(!/href="javascript:/i.test(html), 'javascript: link leaked');
    assert.ok(html.includes('&lt;script&gt;alert(1)'));
  }
});

test('an empty list says so', () => {
  assert.ok(renderList({ summary: empty, visits: [], query }).includes('아직 기록된 방문이 없어요'));
});

test('list shows the visit and links to its detail', () => {
  const html = renderList({ summary: { ...empty, visits: 1, medianMs: 130000, paths: ['/portfolio/for/distru/'],
    sections: [{ name: 'hero', reached: 1, medianMs: 8000, exits: 0 }], clicks: [{ label: '코드 보기', n: 3 }] }, visits: [visit()], query });
  assert.ok(html.includes('href="/visit/visit-aaaa"'));
  assert.ok(html.includes('2분 10초'));
  assert.ok(html.includes('62%'));
  assert.ok(html.includes('ProjectHub에서 나감'));   // 구간 이름은 사람이 읽는 말로
  assert.ok(html.includes('코드 보기'));
  assert.ok(html.includes('1/1'));
  assert.ok(html.includes('ref=distru'));
  assert.ok(html.includes('<b>1번</b>'));
});

test('detail lists events in the order they began', () => {
  const html = renderVisit({ visit: visit(), events: [
    { t: 0, k: 'enter', s: '', l: '', h: '', n: 0 },
    { t: 30000, k: 'sec', s: 'career', l: '', h: '', n: 22000 },
    { t: 8000, k: 'sec', s: 'hero', l: '', h: '', n: 8000 },
    { t: 12000, k: 'click', s: 'career', l: '코드 보기', h: 'https://github.com/x', n: 0 },
  ] });
  const at = s => html.indexOf(s);
  assert.ok(at('>첫 화면 ') > 0 && at('>첫 화면 ') < at('>경력 '));
  assert.ok(at('>경력 ') < at('코드 보기'));
  assert.ok(html.includes('22초'));
});

test('one stay in a section, sent in 15-second pieces, is shown as one line', () => {
  const html = renderVisit({ visit: visit(), events: [
    { t: 0, k: 'enter', s: '', l: '', h: '', n: 0 },
    { t: 15000, k: 'sec', s: 'hero', l: '', h: '', n: 15000 },
    { t: 30000, k: 'sec', s: 'hero', l: '', h: '', n: 15000 },
    { t: 20000, k: 'click', s: 'hero', l: '메뉴', h: '', n: 0 },
    { t: 41000, k: 'sec', s: 'hero', l: '', h: '', n: 11000 },
    { t: 50000, k: 'sec', s: 'career', l: '', h: '', n: 9000 },
    { t: 70000, k: 'sec', s: 'hero', l: '', h: '', n: 5000 },   // 나중에 다시 올라온 것은 따로 적는다
  ] });
  assert.equal(html.split('>첫 화면 ').length - 1, 2);
  assert.ok(html.includes('41초'));
  assert.ok(html.includes('5초'));
});

/* ---------- 피드백 ---------- */
const fbRow = (over = {}) => ({ id: 'visit-aaaa', at: Date.UTC(2026, 11, 24, 12, 4), updated: Date.UTC(2026, 11, 24, 12, 4), rating: 'bad',
  tags: ['long', 'unclear'], text: '사례가 너무 길어요', path: '/portfolio/', lang: 'ko', own: false, ref: 'distru', ...over });

test('feedback is listed with its rating, reasons and words', () => {
  const html = renderList({ summary: { ...empty, visits: 1 }, visits: [visit()], feedback: [fbRow()], query });
  assert.ok(html.includes('아쉬웠어요'));
  assert.ok(html.includes('너무 길었다'));
  assert.ok(html.includes('사례가 너무 길어요'));
  assert.ok(html.includes('ref=distru'));
  assert.ok(html.includes('href="/visit/visit-aaaa"'));
  assert.ok(html.includes('피드백 1건'));
});

test('feedback is shown even when no visit matches, and its text never becomes markup', () => {
  const evil = '<script>alert(1)</script>';
  const html = renderList({ summary: empty, visits: [], feedback: [fbRow({ text: evil, ref: evil, path: evil, tags: [evil, 'long'], rating: evil, lang: evil })], query });
  assert.ok(!html.includes('<script>alert'));
  assert.ok(html.includes('&lt;script&gt;alert(1)'));
  assert.ok(html.includes('너무 길었다'));
  const one = renderVisit({ visit: visit(), events: [], feedback: fbRow({ text: evil }) });
  assert.ok(!one.includes('<script>alert'));
  assert.ok(one.includes('아쉬웠어요'));
});

test('no feedback yet says so', () => {
  const html = renderList({ summary: { ...empty, visits: 1 }, visits: [visit()], feedback: [], query });
  assert.ok(html.includes('아직 받은 피드백이 없어요'));
});

/* ---------- 한 화면으로 합친 뒤 ---------- */
const many = (n, over = () => ({})) => Array.from({ length: n }, (_, i) => visit({ id: 'visit-' + String(i).padStart(4, '0'), vhash: 'hash' + i, ...over(i) }));

test('the top of the page names what to fix once there are enough visits', () => {
  const visits = many(12, i => ({ exit: i < 6 ? 'career' : 'contact', scroll: i < 6 ? 30 : 95 }));
  const summary = { ...empty, visits: 12, medianMs: 130000,
    sections: [{ name: 'hero', reached: 12, medianMs: 8000, exits: 0 }, { name: 'career', reached: 12, medianMs: 20000, exits: 6, early: 6 }, { name: 'contact', reached: 6, medianMs: 9000, exits: 6, early: 0 }] };
  const html = renderList({ summary, visits, query });
  assert.ok(html.includes('&quot;경력&quot;에서 가장 많이 나가요'));
  assert.ok(html.includes('12건 중 6건(50%)'));
  assert.ok(html.includes('<b>50%</b>가 끝까지'));
  assert.ok(!html.includes('연락처&quot;에서 가장 많이'), 'leaving at the end is not a problem');
});

test('with few visits it does not guess', () => {
  const html = renderList({ summary: { ...empty, visits: 1 }, visits: [visit()], query });
  assert.ok(html.includes('10건 이상 쌓이면'));
  assert.ok(!html.includes('class="t'));
});

test('each visit shows a strip of the sections it saw', () => {
  const summary = { ...empty, visits: 1, sections: [{ name: 'hero', reached: 1, medianMs: 60000, exits: 0 }, { name: 'career', reached: 1, medianMs: 240000, exits: 1 }],
    trails: new Map([['visit-aaaa', [['hero', 60000], ['career', 240000]]]]) };
  const html = renderList({ summary, visits: [visit({ exit: 'career' })], query });
  assert.ok(html.includes('class="c0" style="width:10.00%" title="첫 화면 1분 0초"'));
  assert.ok(html.includes('class="c1" style="width:40.00%" title="경력 4분 0초"'));
  assert.ok(html.includes('class="cx"'), 'left before the end');
});

test('visits per day are drawn, and the busiest day is named', () => {
  const now = Date.UTC(2026, 11, 24, 12, 0);
  const html = renderList({ summary: { ...empty, visits: 3 }, visits: many(3, i => ({ started: now - (i ? 1 : 3) * 86400000 })), query: { ...query, days: 7 }, now });
  assert.ok(html.includes('날마다 방문'));
  assert.ok(html.includes('가장 많았던 날 12/23 · 2건'));
  assert.equal(html.split('<i class="').filter(x => /^(max|zero)?" style="height/.test(x)).length, 8);   // 7일 전 이 시각부터라 날짜로는 8칸
  const year = renderList({ summary: { ...empty, visits: 3 }, visits: many(3, () => ({ started: now - 86400000 })), query: { ...query, days: 365 }, now });
  assert.ok(year.includes('주마다 방문'));
  assert.ok(year.includes('가장 많았던 주 12/18부터 7일 · 3건'));
});

test('a visit whose number looks like a built-in name, or has no strip, still renders', () => {
  const html = renderList({ summary: { ...empty, visits: 2 }, visits: [visit({ id: 'toString' }), visit({ id: 'constructor' })], query });
  assert.ok(html.includes('href="/visit/toString"'));
  assert.ok(!html.includes('class="track"'));
});

test('the section people leave early is marked; leaving at contact is not', () => {
  const sections = [{ name: 'career', reached: 5, medianMs: 1000, exits: 3, early: 3 }, { name: 'contact', reached: 5, medianMs: 1000, exits: 5, early: 4 }, { name: 'about', reached: 1, medianMs: 1000, exits: 0, early: 0 }];
  const html = renderList({ summary: { ...empty, visits: 8, sections }, visits: many(8), query });
  assert.equal(html.split('class="fr drop"').length - 1, 1);
  assert.ok(html.includes('class="fr drop"><span>경력'));
});
