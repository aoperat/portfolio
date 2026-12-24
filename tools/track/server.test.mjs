import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from './store.mjs';
import { createServer } from './server.mjs';

async function boot(opts = {}) {
  const store = openStore(':memory:');
  const server = createServer({ store, clientJs: '/* client */', salt: () => 'salt', ...opts });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body, headers = {}) => fetch(base + '/t', { method: 'POST', body, headers: { 'content-type': 'text/plain', 'x-pf-public': '1', ...headers } });
  return { store, server, base, post, stop: () => new Promise(r => server.close(r)) };
}
const batch = (v, over = {}) => JSON.stringify({ v, g: v, seq: 0, own: false,
  events: [{ t: 0, k: 'enter', d: { path: '/portfolio/', ref: '', from: '', lang: 'ko', w: 1, h: 1, dev: 'pc' } }], ...over });
const all = s => s.listVisits({ days: 30, own: true });

test('a good batch is stored and answered with 204', async () => {
  const x = await boot();
  const r = await x.post(batch('visit-0001'), { 'user-agent': 'TestUA', 'x-real-ip': '203.0.113.7' });
  assert.equal(r.status, 204);
  const [v] = all(x.store);
  assert.equal(v.id, 'visit-0001');
  assert.equal(v.ua, 'TestUA');
  assert.match(v.vhash, /^[0-9a-f]{12}$/);
  assert.ok(!JSON.stringify(v).includes('203.0.113.7'), 'raw IP must not be stored');
  await x.stop();
});

test('same day, same IP and browser give the same hash; another IP does not', async () => {
  const x = await boot();
  await x.post(batch('visit-0001'), { 'x-real-ip': '203.0.113.7' });
  await x.post(batch('visit-0002'), { 'x-real-ip': '203.0.113.7' });
  await x.post(batch('visit-0003'), { 'x-real-ip': '203.0.113.8' });
  const h = Object.fromEntries(all(x.store).map(v => [v.id, v.vhash]));
  assert.equal(h['visit-0001'], h['visit-0002']);
  assert.notEqual(h['visit-0001'], h['visit-0003']);
  await x.stop();
});

test('junk is answered with 204, stores nothing, and the server keeps working', async () => {
  const x = await boot();
  for (const junk of ['not json', '[]', '{"v":1}', '', 'null', '{"v":"visit-0001","seq":0,"events":[{"k":"enter"}]}']) {
    assert.equal((await x.post(junk)).status, 204);
  }
  assert.equal(all(x.store).length, 0);
  assert.equal((await x.post(batch('visit-0001'))).status, 204);
  assert.equal(all(x.store).length, 1);
  await x.stop();
});

test('a body over 16KB is dropped', async () => {
  const x = await boot();
  const big = batch('visit-0001', { pad: 'x'.repeat(17000) });
  const r = await x.post(big).catch(() => null);
  assert.ok(r === null || r.status === 204 || r.status === 413);
  assert.equal(all(x.store).length, 0);
  assert.equal((await x.post(batch('visit-0002'))).status, 204);
  assert.equal(all(x.store).length, 1);
  await x.stop();
});

test('more than 120 requests a minute from one visitor are dropped', async () => {
  const x = await boot();
  for (let i = 0; i < 121; i++) await x.post(batch('visit-' + String(i).padStart(4, '0')), { 'x-real-ip': '198.51.100.1' });
  assert.equal(all(x.store).length, 120);
  await x.post(batch('visit-other'), { 'x-real-ip': '198.51.100.2' });
  assert.equal(all(x.store).length, 121);
  await x.stop();
});

test('script and status are served', async () => {
  const x = await boot();
  const js = await fetch(x.base + '/t.js');
  assert.equal(js.status, 200);
  assert.equal(await js.text(), '/* client */');
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.equal((await fetch(x.base + '/status')).status, 200);
  await x.stop();
});

test('the viewer opens on this PC only', async () => {
  const x = await boot();
  await x.post(batch('visit-0001'));
  const home = await fetch(x.base + '/?own=1');
  assert.equal(home.status, 200);
  assert.ok((await home.text()).includes('visit-0001'));
  assert.match(home.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal((await fetch(x.base + '/visit/visit-0001')).status, 200);
  assert.equal((await fetch(x.base + '/visit/visit-9999')).status, 404);
  assert.equal((await fetch(x.base + '/nope')).status, 404);
  // nginx 를 거쳐 온 요청(공개 주소)에는 보는 화면을 내주지 않는다
  for (const path of ['/', '/visit/visit-0001', '/?own=1']) {
    assert.equal((await fetch(x.base + path, { headers: { 'x-pf-public': '1' } })).status, 404);
  }
  await x.stop();
});

test('other methods are refused', async () => {
  const x = await boot();
  assert.equal((await fetch(x.base + '/', { method: 'POST', body: 'x' })).status, 404);
  assert.equal((await fetch(x.base + '/t')).status, 404);
  await x.stop();
});

test('changing the browser name does not get around the per-visitor limit', async () => {
  const x = await boot();
  for (let i = 0; i < 130; i++) await x.post(batch('visit-' + String(i).padStart(4, '0')), { 'x-real-ip': '198.51.100.9', 'user-agent': 'UA-' + i });
  assert.equal(all(x.store).length, 120);
  await x.stop();
});

test('there is a limit on all visitors together', async () => {
  const x = await boot({ globalRate: 10 });
  for (let i = 0; i < 15; i++) await x.post(batch('visit-' + String(i).padStart(4, '0')), { 'x-real-ip': '198.51.100.' + i });
  assert.equal(all(x.store).length, 10);
  await x.stop();
});

test('records are taken only through the public address (not from a page that posts to localhost)', async () => {
  const x = await boot();
  const r = await fetch(x.base + '/t', { method: 'POST', body: batch('visit-0001'), headers: { 'content-type': 'text/plain' } });
  assert.equal(r.status, 404);
  assert.equal(all(x.store).length, 0);
  await x.stop();
});

test('a full database does not take the server down', async () => {
  const store = openStore(':memory:', { maxPages: 30 });
  const server = createServer({ store, clientJs: '', salt: () => 'salt', rate: 1e9, globalRate: 1e9 });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const events = Array.from({ length: 50 }, (_, i) => ({ t: i, k: 'click', l: 'x'.repeat(60), h: 'h'.repeat(200) }));
  for (let i = 0; i < 60; i++) {
    const r = await fetch(base + '/t', { method: 'POST', headers: { 'x-pf-public': '1' }, body: JSON.stringify({ v: 'visit-' + String(i).padStart(4, '0'), seq: 0, events }) });
    assert.equal(r.status, 204);
  }
  const n = store.listVisits({ days: 30, own: true }).length;
  assert.ok(n > 0 && n < 60, `expected the store to fill up part way, got ${n}`);
  assert.equal((await fetch(base + '/')).status, 200);
  await new Promise(r => server.close(r));
});

/* ---------- 피드백 ---------- */
const feedback = (over = {}) => JSON.stringify({ v: 'visit-fb01', g: 'visit-fb01', own: false, p: '/portfolio/', lang: 'ko', rating: 'ok', tags: ['long'], text: '조금 길어요', ...over });
const postF = (x, body, headers = {}) => fetch(x.base + '/f', { method: 'POST', body, headers: { 'content-type': 'text/plain', 'x-pf-public': '1', ...headers } });

test('feedback is stored through the public address and shown in the viewer', async () => {
  const x = await boot();
  assert.equal((await postF(x, feedback())).status, 204);
  const [f] = x.store.listFeedback({ days: 30, own: false });
  assert.equal(f.rating, 'ok');
  assert.equal(f.text, '조금 길어요');
  const html = await (await fetch(x.base + '/')).text();
  assert.ok(html.includes('조금 길어요'));
  await x.stop();
});

test('feedback: junk, oversize, direct posts and floods are dropped', async () => {
  const x = await boot();
  for (const junk of ['nope', '{}', '[]', feedback({ rating: 'evil' })]) assert.equal((await postF(x, junk)).status, 204);
  assert.equal((await postF(x, feedback({ text: 'x'.repeat(20000) })).catch(() => ({ status: 204 }))).status, 204);
  assert.equal((await fetch(x.base + '/f', { method: 'POST', body: feedback() })).status, 404);
  assert.equal((await fetch(x.base + '/f')).status, 404);
  assert.equal(x.store.listFeedback({ days: 30, own: true }).length, 0);
  for (let i = 0; i < 125; i++) await postF(x, feedback({ v: 'visit-f' + String(i).padStart(4, '0') }), { 'x-real-ip': '198.51.100.77' });
  assert.equal(x.store.listFeedback({ days: 30, own: true }).length, 120);
  await x.stop();
});

test('the script is always re-checked, and an unchanged script is answered with 304', async () => {
  const x = await boot();
  const first = await fetch(x.base + '/t.js');
  assert.equal(first.headers.get('cache-control'), 'private, no-cache');
  const etag = first.headers.get('etag');
  assert.match(etag, /^"[0-9a-f]{16}"$/);
  assert.equal((await fetch(x.base + '/t.js', { headers: { 'if-none-match': etag } })).status, 304);
  // nginx 가 압축하면서 표시를 W/"…" 로 바꿔 보내므로 그 모양도 같은 것으로 친다
  assert.equal((await fetch(x.base + '/t.js', { headers: { 'if-none-match': 'W/' + etag } })).status, 304);
  assert.equal((await fetch(x.base + '/t.js', { headers: { 'if-none-match': '"other"' } })).status, 200);
  await x.stop();
});
