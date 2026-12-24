import test from 'node:test';
import assert from 'node:assert/strict';
import { renderList, renderVisit, esc, dur } from './view.mjs';

const visit = (over = {}) => ({ id: 'visit-aaaa', grp: 'visit-aaaa', started: Date.UTC(2026, 11, 24, 12, 3), last: Date.UTC(2026, 11, 24, 12, 5),
  path: '/portfolio/for/distru/', ref: 'distru', from: '', lang: 'ko', dev: 'pc', w: 1280, h: 800, ua: 'UA', vhash: 'abcdef123456',
  own: false, ms: 130000, scroll: 62, exit: 'projecthub', ...over });
const empty = { visits: 0, medianMs: 0, sections: [], clicks: [], paths: [] };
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
    summary: { visits: 1, medianMs: 1000, sections: [{ name: evil, reached: 1, medianMs: 1000, exits: 1 }], clicks: [{ label: evil, n: 1 }], paths: [evil2] },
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
  assert.ok(html.includes('projecthub'));
  assert.ok(html.includes('코드 보기'));
  assert.ok(html.includes('1/1'));
});

test('detail lists events in the order they began', () => {
  const html = renderVisit({ visit: visit(), events: [
    { t: 0, k: 'enter', s: '', l: '', h: '', n: 0 },
    { t: 30000, k: 'sec', s: 'career', l: '', h: '', n: 22000 },
    { t: 8000, k: 'sec', s: 'hero', l: '', h: '', n: 8000 },
    { t: 12000, k: 'click', s: 'career', l: '코드 보기', h: 'https://github.com/x', n: 0 },
  ] });
  const at = s => html.indexOf(s);
  assert.ok(at('hero') > 0 && at('hero') < at('career'));
  assert.ok(at('career') < at('코드 보기'));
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
  assert.equal(html.split('>hero ').length - 1, 2);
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
