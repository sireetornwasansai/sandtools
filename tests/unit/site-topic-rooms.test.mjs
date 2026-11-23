import test from 'node:test';
import assert from 'node:assert/strict';
import { pageKind, themeOf, PAGE_KINDS, kindMeta } from '../../src/js/modules/site-engine.js';
import { drawRoom, PAGE_COL, TOPIC_ROOM, roomColor } from '../../src/js/modules/site-rooms.js';

const K = (n, root = '') => pageKind(`/sys/${n}.html`, root);

test('pageKind: pages of the other systems get a room that matches their topic', () => {
  assert.equal(K('ethics-review'), 'p:ethic'); assert.equal(K('committee'), 'p:ethic'); assert.equal(K('โครงร่างวิจัย'), 'p:ethic');
  assert.equal(K('course'), 'p:train'); assert.equal(K('อบรม'), 'p:train');
  assert.equal(K('awc'), 'p:page'); assert.equal(K('portfolio'), 'p:eval'); assert.equal(K('อวช'), 'p:eval');
  assert.equal(K('fte'), 'p:staff'); assert.equal(K('อัตรากำลัง'), 'p:staff');
  assert.equal(K('สารบรรณ'), 'p:doc'); assert.equal(K('strategy'), 'p:plan'); assert.equal(K('วัคซีน'), 'p:vaccine');
});
test('pageKind: the vehicle pages and the generic ones are unchanged', () => {
  assert.equal(K('startmile'), 'p:mile'); assert.equal(K('check'), 'p:check'); assert.equal(K('dashboard'), 'p:dash'); assert.equal(K('report'), 'p:report'); assert.equal(K('admin'), 'p:admin'); assert.equal(K('form'), 'p:form'); assert.equal(K('foo'), 'p:page'); assert.equal(K('explain'), 'p:page');
});
test('themeOf: one system for the evaluation (อวช.) and the FTE report is an evaluation room; FTE alone stays FTE', () => {
  const T = (name) => themeOf({ name, url: 'https://x.example/', key: name, tags: [] });
  assert.equal(T('ติดตาม อวช. และระบบรายงานอัตรากำลัง FTE'), 'eval'); assert.equal(T('ระบบรายงาน FTE'), 'fte'); assert.equal(T('ระบบบริหารจัดการอัตรากำลัง'), 'fte');
});
test('every new kind has a label, an icon and a colour; every topic room points at a real kind', () => {
  for (const k of ['p:ethic', 'p:train', 'p:eval', 'p:staff', 'p:doc', 'p:plan', 'p:vaccine']) { assert.ok(PAGE_KINDS[k].icon && PAGE_KINDS[k].label, k); assert.ok(/^#[0-9a-f]{6}$/i.test(PAGE_COL[k]), k); assert.equal(kindMeta(k), PAGE_KINDS[k]); }
  for (const k of Object.values(TOPIC_ROOM)) assert.ok(PAGE_KINDS[k], k);
});

/** A drawing kit that records what is drawn and fails on anything unexpected, so every room model is exercised. */
function kit() {
  const calls = { box: 0, face: 0, disc: 0, poly: 0 }; const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const g = { ctx, P: (x, y, z = 0) => [x * 40 - y * 40, (x + y) * 20 - z], Z: (z) => z * 40, tw: 80, pal: { desk: '#8b5a2b', screen: '#0f172a' }, reduced: false,
    box: (...a) => { calls.box++; assert.ok(a.slice(0, 5).every(Number.isFinite), 'box numbers'); }, faceY: () => { calls.face++; }, faceX: () => { calls.face++; }, disc: () => { calls.disc++; }, poly: () => { calls.poly++; }, shade: (c) => c };
  return { g, calls };
}
test('drawRoom draws every kind without error, and an unknown page takes the topic of its system', () => {
  for (const kind of [...Object.keys(PAGE_KINDS), 'whatever']) for (const lit of [true, false]) { const { g, calls } = kit(); drawRoom(g, kind, 3, 4, roomColor(kind), lit, 1234); assert.ok(calls.box + calls.poly > 0, kind); }
  for (const [th, kind] of Object.entries(TOPIC_ROOM)) { const a = kit(); const b = kit(); drawRoom(a.g, 'p:page', 3, 4, '#3758f9', true, 500, th); drawRoom(b.g, kind, 3, 4, '#3758f9', true, 500); assert.deepEqual(a.calls, b.calls, th); }
  const x = kit(); const y = kit(); drawRoom(x.g, 'p:page', 3, 4, '#3758f9', true, 500, 'ems'); drawRoom(y.g, 'p:page', 3, 4, '#3758f9', true, 500); assert.deepEqual(x.calls, y.calls, 'a vehicle system keeps the generic desk');
});
