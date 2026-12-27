import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from './store.mjs';

const NOW = Date.UTC(2026, 11, 24, 12, 0, 0);
const meta = (over = {}) => ({ vhash: 'aaaaaaaaaaaa', ua: 'UA', now: NOW, ...over });
const enter = (over = {}) => ({ t: 0, k: 'enter', d: { path: '/portfolio/', ref: '', from: '', lang: 'ko', w: 1280, h: 800, dev: 'pc', ...over } });
const batch = (v, seq, events, over = {}) => ({ v, g: v, seq, own: false, events, ...over });
const q = (over = {}) => ({ days: 30, own: false, now: NOW, ...over });

test('enter, sections and leave make one visit row', () => {
  const s = openStore(':memory:');
  const n = s.ingest(batch('visit-aaaa', 0, [
    enter({ path: '/portfolio/for/distru/', ref: 'distru' }),
    { t: 8000, k: 'sec', s: 'hero', n: 8000 },
    { t: 29000, k: 'sec', s: 'career', n: 21000 },
    { t: 29000, k: 'leave', d: { ms: 29000, scroll: 62 } },
  ]), meta());
  assert.equal(n, 4);
  const list = s.listVisits(q());
  assert.equal(list.length, 1);
  const v = list[0];
  assert.equal(v.id, 'visit-aaaa');
  assert.equal(v.path, '/portfolio/for/distru/');
  assert.equal(v.ref, 'distru');
  assert.equal(v.dev, 'pc');
  assert.equal(v.ms, 29000);
  assert.equal(v.scroll, 62);
  assert.equal(v.exit, 'career');
  assert.equal(v.started, NOW - 29000);
  assert.equal(v.vhash, 'aaaaaaaaaaaa');
  const one = s.getVisit('visit-aaaa');
  assert.deepEqual(one.events.map(e => e.k), ['enter', 'sec', 'sec']);
  assert.equal(s.getVisit('nope-nope'), null);
});

test('events without an enter still create the visit', () => {
  const s = openStore(':memory:');
  assert.equal(s.ingest(batch('visit-bbbb', 3, [{ t: 15000, k: 'sec', s: 'hero', n: 15000 }], { p: '/portfolio/projects/' }), meta()), 1);
  const [v] = s.listVisits(q());
  assert.equal(v.path, '/portfolio/projects/');
  assert.equal(v.exit, 'hero');
  // 늦게 도착한 enter 가 빈 칸을 채운다
  s.ingest(batch('visit-bbbb', 0, [enter({ path: '/portfolio/projects/', lang: 'en', dev: 'mobile' })], {}), meta());
  const [v2] = s.listVisits(q());
  assert.equal(v2.lang, 'en');
  assert.equal(v2.dev, 'mobile');
});

test('the same batch twice is counted once', () => {
  const s = openStore(':memory:');
  const b = batch('visit-cccc', 0, [enter(), { t: 5000, k: 'sec', s: 'hero', n: 5000 }]);
  assert.equal(s.ingest(b, meta()), 2);
  assert.equal(s.ingest(b, meta()), 0);
  assert.equal(s.getVisit('visit-cccc').events.length, 2);
  assert.equal(s.summary(q()).sections[0].medianMs, 5000);
});

test('a later leave replaces the earlier one', () => {
  const s = openStore(':memory:');
  s.ingest(batch('visit-dddd', 0, [enter(), { t: 4000, k: 'leave', d: { ms: 4000, scroll: 10 } }]), meta());
  s.ingest(batch('visit-dddd', 1, [{ t: 30000, k: 'leave', d: { ms: 20000, scroll: 55 } }]), meta({ now: NOW + 26000 }));
  const [v] = s.listVisits(q({ now: NOW + 26000 }));
  assert.equal(v.ms, 20000);
  assert.equal(v.scroll, 55);
  assert.equal(v.last, NOW + 26000);
});

test('limits: 50 events per batch, 2000 per visit', () => {
  const s = openStore(':memory:');
  const many = n => Array.from({ length: n }, (_, i) => ({ t: i, k: 'click', l: 'x' + i }));
  assert.equal(s.ingest(batch('visit-eeee', 0, many(51)), meta()), 50);
  let total = 50;
  for (let seq = 1; seq < 60; seq++) total += s.ingest(batch('visit-eeee', seq, many(50)), meta());
  assert.equal(total, 2000);
  assert.equal(s.getVisit('visit-eeee').events.length, 2000);
});

test('bad shapes are dropped', () => {
  const s = openStore(':memory:');
  for (const bad of [null, 1, 'x', [], {}, { v: 'short', seq: 0, events: [] }, { v: 'has space!!', seq: 0, events: [enter()] },
    { v: 'visit-ffff', seq: 'x', events: [enter()] }, { v: 'visit-ffff', seq: 0, events: 'no' }, { v: 'visit-ffff', seq: 0, events: [] }]) {
    assert.equal(s.ingest(bad, meta()), 0);
  }
  assert.equal(s.ingest(batch('visit-ffff', 0, [{ t: 1, k: 'evil' }, null, 'x', { k: 'click' }, { t: 2, k: 'click', l: 'ok' }]), meta()), 1);
  assert.equal(s.getVisit('visit-ffff').events[0].l, 'ok');
});

test('long strings are cut, odd numbers are clamped', () => {
  const s = openStore(':memory:');
  s.ingest(batch('visit-gggg', 0, [
    enter({ path: '/' + 'p'.repeat(400), ref: 'r'.repeat(100), w: 'wide', h: -5 }),
    { t: 1e15, k: 'click', s: 's'.repeat(100), l: 'l'.repeat(100), h: 'h'.repeat(400) },
    { t: 5, k: 'sec', s: 'hero', n: -3 },
    { t: 6, k: 'leave', d: { ms: 1e15, scroll: 900 } },
  ]), meta({ ua: 'u'.repeat(500) }));
  const { visit, events } = s.getVisit('visit-gggg');
  assert.equal(visit.path.length, 300);
  assert.equal(visit.ref.length, 60);
  assert.equal(visit.w, 0);
  assert.equal(visit.h, 0);
  assert.equal(visit.ua.length, 200);
  assert.equal(visit.scroll, 100);
  assert.equal(visit.ms, 86400000);
  const c = events.find(e => e.k === 'click');
  assert.equal(c.s.length, 40);
  assert.equal(c.l.length, 60);
  assert.equal(c.h.length, 300);
  assert.equal(c.t, 86400000);
  assert.equal(events.find(e => e.k === 'sec').n, 0);
});

test('own visits are hidden unless asked for, and filters work', () => {
  const s = openStore(':memory:');
  s.ingest(batch('visit-own1', 0, [enter()], { own: true }), meta());
  s.ingest(batch('visit-pub1', 0, [enter({ path: '/portfolio/projects/' })]), meta());
  s.ingest(batch('visit-old1', 0, [enter()]), meta({ now: NOW - 40 * 86400000 }));
  assert.deepEqual(s.listVisits(q()).map(v => v.id), ['visit-pub1']);
  assert.deepEqual(s.listVisits(q({ own: true })).map(v => v.id).sort(), ['visit-own1', 'visit-pub1']);
  assert.equal(s.listVisits(q({ days: 365 })).length, 2);
  assert.deepEqual(s.listVisits(q({ days: 365, path: '/portfolio/' })).map(v => v.id), ['visit-old1']);
  assert.deepEqual(s.summary(q({ days: 365 })).paths, ['/portfolio/', '/portfolio/projects/']);
});

test('summary: reach, median dwell, exits, clicks', () => {
  const s = openStore(':memory:');
  // A: hero 만 보고 나감.  B: hero, career.  C: hero, career(두 번에 나눠서), projecthub
  s.ingest(batch('visit-sumA', 0, [enter(), { t: 4000, k: 'sec', s: 'hero', n: 4000 }, { t: 4000, k: 'leave', d: { ms: 4000, scroll: 5 } }]), meta());
  s.ingest(batch('visit-sumB', 0, [enter(), { t: 10000, k: 'sec', s: 'hero', n: 10000 }, { t: 30000, k: 'sec', s: 'career', n: 20000 },
    { t: 12000, k: 'click', s: 'career', l: '코드 보기' }, { t: 30000, k: 'leave', d: { ms: 30000, scroll: 30 } }]), meta());
  s.ingest(batch('visit-sumC', 0, [enter(), { t: 6000, k: 'sec', s: 'hero', n: 6000 }, { t: 16000, k: 'sec', s: 'career', n: 10000 },
    { t: 76000, k: 'sec', s: 'projecthub', n: 60000 }, { t: 80000, k: 'sec', s: 'career', n: 4000 }, { t: 90000, k: 'sec', s: 'projecthub', n: 10000 },
    { t: 20000, k: 'click', s: 'projecthub', l: '코드 보기' }, { t: 21000, k: 'video', s: 'projecthub', l: 'demo.mp4' },
    { t: 90000, k: 'leave', d: { ms: 90000, scroll: 70 } }]), meta());
  const sum = s.summary(q());
  assert.equal(sum.visits, 3);
  assert.equal(sum.medianMs, 30000);
  assert.deepEqual(sum.sections.map(x => x.name), ['hero', 'career', 'projecthub']);
  const by = Object.fromEntries(sum.sections.map(x => [x.name, x]));
  assert.deepEqual([by.hero.reached, by.career.reached, by.projecthub.reached], [3, 2, 1]);
  assert.deepEqual([by.hero.exits, by.career.exits, by.projecthub.exits], [1, 1, 1]);
  assert.deepEqual([by.hero.early, by.career.early, by.projecthub.early], [1, 1, 1]);   // 셋 다 90% 못 내려가고 나감
  assert.equal(by.hero.medianMs, 6000);
  assert.equal(by.career.medianMs, 17000); // (14000 + 20000) / 2
  assert.equal(by.projecthub.medianMs, 70000);
  assert.deepEqual(sum.clicks[0], { label: '코드 보기', n: 2 });
  assert.ok(sum.clicks.some(c => c.label === '▶ demo.mp4' && c.n === 1));
  // 방문마다 본 구간 순서. 15초마다 잘려 온 같은 구간은 합치고, 다시 돌아온 구간은 따로 둔다.
  assert.deepEqual(sum.trails.get('visit-sumA'), [['hero', 4000]]);
  assert.deepEqual(sum.trails.get('visit-sumC'), [['hero', 6000], ['career', 10000], ['projecthub', 60000], ['career', 4000], ['projecthub', 10000]]);
  // 영상을 튼 방문과 안 튼 방문의 머문 시간
  assert.deepEqual(sum.video, { visits: 1, medianMs: 90000, restMedianMs: 17000 });
});

test('empty store gives an empty summary', () => {
  const s = openStore(':memory:');
  assert.deepEqual(s.summary(q()), { visits: 0, medianMs: 0, sections: [], clicks: [], paths: [], trails: new Map(), video: { visits: 0, medianMs: 0, restMedianMs: 0 } });
});

test('a late, older leave does not shorten the visit', () => {
  const s = openStore(':memory:');
  s.ingest(batch('visit-late', 1, [{ t: 30000, k: 'leave', d: { ms: 30000, scroll: 40 } }]), meta());
  s.ingest(batch('visit-late', 0, [enter(), { t: 15000, k: 'leave', d: { ms: 15000, scroll: 20 } }]), meta());
  const [v] = s.listVisits(q());
  assert.equal(v.ms, 30000);
  assert.equal(v.scroll, 40);
});

test('summary stops collecting new labels and sections past its limit', () => {
  const s = openStore(':memory:', { maxKeys: 2 });
  const click = (t, l) => ({ t, k: 'click', l });
  const sec = (t, name) => ({ t, k: 'sec', s: name, n: 1000 });
  s.ingest(batch('visit-keys', 0, [enter(), click(1, 'a'), click(2, 'b'), click(3, 'c'), click(4, 'c'), click(5, 'a'),
    sec(1000, 'one'), sec(2000, 'two'), sec(3000, 'three'), sec(4000, 'one')]), meta());
  const sum = s.summary(q());
  assert.deepEqual(sum.clicks, [{ label: 'a', n: 2 }, { label: 'b', n: 1 }]);
  assert.deepEqual(sum.sections.map(x => x.name).sort(), ['one', 'two']);
  assert.equal(sum.sections.find(x => x.name === 'one').medianMs, 2000);
});

/* ---------- 피드백 ---------- */
const fb = (over = {}) => ({ v: 'visit-fb01', g: 'visit-fb01', own: false, p: '/portfolio/', lang: 'ko', rating: 'good', tags: [], text: '', ...over });

test('feedback is saved once per visit and later answers update it', () => {
  const s = openStore(':memory:');
  s.ingest(batch('visit-fb01', 0, [enter({ ref: 'distru' })]), meta());
  assert.equal(s.saveFeedback(fb(), meta()), true);
  assert.equal(s.saveFeedback(fb({ rating: 'bad', tags: ['long', 'unclear'], text: '  사례가 너무 길어요  ' }), meta({ now: NOW + 5000 })), true);
  const list = s.listFeedback(q({ now: NOW + 5000 }));
  assert.equal(list.length, 1);
  assert.deepEqual({ ...list[0] }, { id: 'visit-fb01', at: NOW, updated: NOW + 5000, rating: 'bad', tags: ['long', 'unclear'], text: '사례가 너무 길어요',
    path: '/portfolio/', lang: 'ko', own: false, ref: 'distru' });
  assert.deepEqual(s.getVisit('visit-fb01').feedback.tags, ['long', 'unclear']);
});

test('feedback without a recorded visit is still kept', () => {
  const s = openStore(':memory:');
  assert.equal(s.saveFeedback(fb({ v: 'visit-none', p: '/portfolio/for/acme/' }), meta()), true);
  const [f] = s.listFeedback(q());
  assert.equal(f.ref, '');
  assert.equal(f.path, '/portfolio/for/acme/');
});

test('bad feedback is refused; unknown tags are dropped; text is cut', () => {
  const s = openStore(':memory:');
  for (const bad of [null, 'x', [], {}, fb({ rating: 'great' }), fb({ rating: undefined }), fb({ v: 'no' }), fb({ v: 42 })]) {
    assert.equal(s.saveFeedback(bad, meta()), false);
  }
  assert.equal(s.listFeedback(q()).length, 0);
  s.saveFeedback(fb({ tags: ['long', '<script>', 7, 'long', 'heavy', null], text: 'x'.repeat(3000), lang: 'english', p: '/' + 'p'.repeat(500) }), meta());
  const [f] = s.listFeedback(q());
  assert.deepEqual(f.tags, ['long', 'heavy']);
  assert.equal(f.text.length, 1000);
  assert.equal(f.lang.length, 5);
  assert.equal(f.path.length, 300);
  s.saveFeedback(fb({ tags: 'long', text: 12 }), meta());
  assert.deepEqual(s.listFeedback(q())[0].tags, []);
  assert.equal(s.listFeedback(q())[0].text, '');
});

test('feedback filters: own, days, path', () => {
  const s = openStore(':memory:');
  s.saveFeedback(fb({ v: 'visit-fbown', own: true }), meta());
  s.saveFeedback(fb({ v: 'visit-fbold' }), meta({ now: NOW - 40 * 86400000 }));
  s.saveFeedback(fb({ v: 'visit-fbnew', p: '/portfolio/for/acme/' }), meta());
  assert.deepEqual(s.listFeedback(q()).map(f => f.id), ['visit-fbnew']);
  assert.equal(s.listFeedback(q({ own: true })).length, 2);
  assert.equal(s.listFeedback(q({ days: 365 })).length, 2);
  assert.equal(s.listFeedback(q({ days: 365, path: '/portfolio/' })).length, 1);
});

test('an earlier feedback post that arrives late does not erase the later one', () => {
  const s = openStore(':memory:');
  s.saveFeedback(fb({ n: 2, rating: 'bad', tags: ['long'], text: '길어요' }), meta());
  s.saveFeedback(fb({ n: 1, rating: 'bad' }), meta({ now: NOW + 1000 }));
  const [f] = s.listFeedback(q({ now: NOW + 1000 }));
  assert.equal(f.text, '길어요');
  assert.deepEqual(f.tags, ['long']);
  s.saveFeedback(fb({ n: 3, rating: 'ok', text: '고침' }), meta({ now: NOW + 2000 }));
  assert.equal(s.listFeedback(q({ now: NOW + 2000 }))[0].text, '고침');
});

test('summary counts the same visits as the list when a path is chosen', () => {
  const s = openStore(':memory:');
  s.ingest(batch('visit-pathA', 0, [enter({ path: '/portfolio/' }), { t: 5000, k: 'sec', s: 'hero', n: 5000 }, { t: 5000, k: 'leave', d: { ms: 5000, scroll: 95 } }]), meta());
  s.ingest(batch('visit-pathB', 0, [enter({ path: '/portfolio/projects/' }), { t: 9000, k: 'sec', s: 'work', n: 9000 }]), meta());
  const query = q({ path: '/portfolio/' });
  const sum = s.summary(query);
  assert.equal(sum.visits, s.listVisits(query).length);
  assert.deepEqual(sum.sections.map(x => x.name), ['hero']);
  assert.equal(sum.sections[0].early, 0);                                  // 끝까지 내려간 뒤 나간 것은 early 가 아니다
  assert.deepEqual(sum.paths, ['/portfolio/', '/portfolio/projects/']);   // 고르는 칸에는 다른 주소도 남는다
  assert.deepEqual([...sum.trails.keys()], ['visit-pathA']);
});

test('a strip stops at its limit, and odd visit numbers are just keys', () => {
  const s = openStore(':memory:');
  const hops = Array.from({ length: 45 }, (_, i) => ({ t: (i + 1) * 1000, k: 'sec', s: i % 2 ? 'b' : 'a', n: 1000 }));
  s.ingest(batch('toString', 0, [enter(), ...hops]), meta());   // 8~40자 글자면 방문 번호로 받는다
  const trail = s.summary(q()).trails.get('toString');
  assert.equal(trail.length, 40);
  assert.ok(trail.every(([, ms]) => ms === 1000), 'nothing is added after the strip is full');
});
