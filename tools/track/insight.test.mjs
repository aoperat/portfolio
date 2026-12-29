import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from './insight.mjs';

const NOW = Date.UTC(2026, 11, 24, 12, 0);
const visit = (i, over = {}) => ({ id: 'visit-' + String(i).padStart(4, '0'), started: NOW - 3600000, path: '/portfolio/', ref: '', from: '', lang: 'ko', dev: 'pc',
  vhash: 'hash' + i, own: false, ms: 120000, scroll: 95, exit: 'contact', ...over });
const many = (n, over = () => ({})) => Array.from({ length: n }, (_, i) => visit(i, over(i)));
const summary = (over = {}) => ({ visits: 0, medianMs: 0, sections: [], clicks: [], paths: [], trails: new Map(), video: { visits: 0, medianMs: 0, restMedianMs: 0 }, ...over });
const fb = (over = {}) => ({ id: 'visit-0000', rating: 'bad', tags: [], text: '', ...over });
const run = (over = {}) => analyze({ summary: summary(), visits: [], feedback: [], query: { days: 30 }, now: NOW, ...over });
const titles = a => a.cards.map(c => c.title);

test('counts: visitors, finished, sources, devices', () => {
  const a = run({ visits: [visit(0), visit(1, { vhash: 'hash0', ref: 'distru', scroll: 40 }), visit(2, { from: 'github.com', dev: 'mobile', ms: 4000 }), visit(3, { ref: 'distru' })] });
  assert.equal(a.total, 4);
  assert.equal(a.visitors, 3);
  assert.equal(a.done, 3);
  assert.equal(a.quick, 1);
  assert.deepEqual(a.sources, [{ label: 'ref=distru', n: 2 }, { label: 'github.com', n: 1 }, { label: '직접', n: 1 }]);
  assert.deepEqual(a.devices, { pc: { n: 3, timed: 3, medianMs: 120000 }, mobile: { n: 1, timed: 1, medianMs: 4000 } });
  assert.equal(a.enough, false);
  assert.deepEqual(a.cards, []);
});

test('days: one slot a day in Korean time, oldest first; a week a slot for a year', () => {
  // 한국 시각 12/24 00:30 은 UTC 로 12/23 15:30
  const a = run({ query: { days: 7 }, visits: [visit(0, { started: Date.UTC(2026, 11, 23, 15, 30) }), visit(1, { started: Date.UTC(2026, 11, 22, 3, 0) }), visit(2, { started: NOW - 30 * 86400000 })] });
  assert.deepEqual(a.days.map(d => d.label), ['12/17', '12/18', '12/19', '12/20', '12/21', '12/22', '12/23', '12/24']);
  assert.deepEqual(a.days.map(d => d.n), [0, 0, 0, 0, 0, 1, 0, 1]);
  // 기간의 맨 끝(7일 전 이 시각 바로 뒤)에 든 방문도 그림에서 빠지지 않는다
  assert.equal(run({ query: { days: 7 }, visits: [visit(0, { started: NOW - 7 * 86400000 + 60000 })] }).days[0].n, 1);
  const year = run({ query: { days: 365 }, visits: [visit(0), visit(1, { started: NOW - 2 * 86400000 })] });
  assert.equal(year.days.length, 53);
  assert.equal(year.days.at(-1).n, 2);              // 마지막 칸은 오늘까지 7일
  assert.equal(year.days.at(-1).label, '12/18');
});

test('the section most people leave from is named, but not the last one', () => {
  const sections = [{ name: 'hero', reached: 12, medianMs: 5000, exits: 2, early: 2 }, { name: 'career', reached: 10, medianMs: 20000, exits: 6, early: 6 }, { name: 'contact', reached: 4, medianMs: 9000, exits: 4, early: 4 }];
  const a = run({ visits: many(12), summary: summary({ sections }) });
  assert.deepEqual(titles(a), ['"경력"에서 가장 많이 나가요']);
  assert.match(a.cards[0].text, /12건 중 6건\(50%\)/);
  // 연락처에서 나가는 것, 끝까지 내려간 뒤 나가는 것은 문제가 아니다
  const end = run({ visits: many(12), summary: summary({ sections: [sections[0], { ...sections[2], exits: 10, early: 10 }, { name: 'about', reached: 12, medianMs: 1, exits: 12, early: 0 }] }) });
  assert.deepEqual(titles(end), []);
  // 기록에 보이는 마지막 구간이어도, 다 읽기 전에 거기서 다 나갔으면 짚는다
  const only = run({ visits: many(12, () => ({ scroll: 30, exit: 'career' })), summary: summary({ sections: [{ name: 'career', reached: 12, medianMs: 9000, exits: 12, early: 12 }] }) });
  assert.deepEqual(titles(only), ['"경력"에서 가장 많이 나가요']);
});

test('quick exits and short phone visits are flagged', () => {
  const a = run({ visits: many(12, i => (i < 6 ? { ms: 3000, dev: 'mobile' } : {})) });
  assert.deepEqual(titles(a), ['50%가 10초 안에 나가요', '휴대폰 방문이 훨씬 짧아요']);
  assert.ok(a.cards.every(c => c.tone === 'warn'));
});

test('nothing is flagged below ten visits, except feedback two people agree on', () => {
  const visits = many(9, () => ({ ms: 1000 }));
  assert.deepEqual(titles(run({ visits })), []);
  const a = run({ visits, feedback: [fb({ tags: ['long'] }), fb({ tags: ['long', 'hard'] }), fb({ rating: 'good', tags: ['easy'] })] });
  assert.deepEqual(titles(a), ['"너무 길었다"가 2건']);
  assert.deepEqual(a.ratings, { bad: 2, good: 1 });
});

test('what works is shown too: video watchers stay longer, praise that repeats', () => {
  const a = run({ visits: many(12), summary: summary({ video: { visits: 4, medianMs: 300000, restMedianMs: 60000 } }),
    feedback: [fb({ rating: 'good', tags: ['concrete'] }), fb({ rating: 'good', tags: ['concrete'] })] });
  assert.deepEqual(a.cards.map(c => c.tone), ['ok', 'ok']);
  assert.match(a.cards[0].text, /4건\(33%\)/);
  assert.equal(a.cards[1].title, '"사례가 구체적이었다"가 2건');
});

test('visits whose time was never measured are not counted as quick exits or short visits', () => {
  const a = run({ visits: many(12, i => (i < 8 ? { ms: 0, dev: 'mobile' } : {})) });
  assert.equal(a.quick, 0);
  assert.deepEqual(a.devices.mobile, { n: 8, timed: 0, medianMs: 0 });
  assert.deepEqual(titles(a), []);
  // 잰 방문만 놓고 비율을 낸다: 20건 중 10건은 못 쟀고, 잰 10건 중 5건이 바로 나감 → 50%
  const b = run({ visits: many(20, i => (i < 10 ? { ms: 0 } : i < 15 ? { ms: 3000 } : {})) });
  assert.deepEqual(titles(b), ['50%가 10초 안에 나가요']);
  assert.match(b.cards[0].text, /잰 방문 10건 중 5건/);
});
