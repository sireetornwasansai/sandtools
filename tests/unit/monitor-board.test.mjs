import test from 'node:test';
import assert from 'node:assert/strict';
import { RANGES, BAR_KINDS, LEVELS, problemTotal, barLevels, change, changeText, windows, rollOrder, snapshot, intakeDelta, probeText } from '../../src/js/modules/monitor-board-engine.js';

test('ranges are the ones the backend feed accepts', () => { assert.deepEqual(RANGES.map((r) => r[0]), [24, 168, 720]); });

test('problemTotal adds the kinds a feed lists and ignores page views and junk', () => {
  assert.equal(problemTotal({ er: 2, tk: 1, lg: 3, hc: 1, ev: 4, pv: 999 }), 11);
  assert.equal(problemTotal({ er: '5', tk: -3, lg: 'x', hc: null }), 5); assert.equal(problemTotal(null), 0); assert.equal(problemTotal({}), 0);
});

test('barLevels: scaled to the biggest column, a kind with any problem is never an empty column, no problems = all empty', () => {
  assert.deepEqual(barLevels({ er: 90, tk: 1, lg: 45, hc: 0 }), [LEVELS, 1, 5, 0]);
  assert.deepEqual(barLevels({}), [0, 0, 0, 0]); assert.deepEqual(barLevels({ er: 0 }), [0, 0, 0, 0]);
  assert.equal(barLevels({ er: 3 }).length, BAR_KINDS.length);
});

test('change: more problems is up (worse); nothing before is "new"', () => {
  assert.deepEqual(change(12, 10), { dir: 'up', pct: 20 }); assert.deepEqual(change(5, 10), { dir: 'down', pct: 50 });
  assert.deepEqual(change(3, 3), { dir: 'flat', pct: 0 }); assert.deepEqual(change(0, 0), { dir: 'flat', pct: 0 });
  assert.deepEqual(change(4, 0), { dir: 'new', pct: 0 }); assert.deepEqual(change(0, 8), { dir: 'down', pct: 100 });
  assert.deepEqual(change('7', undefined), { dir: 'new', pct: 0 });
});
test('changeText says it in Thai and is kind to an empty range', () => {
  assert.equal(changeText(change(12, 10), 12), 'เพิ่มขึ้น 20% จากช่วงก่อน'); assert.equal(changeText(change(5, 10), 5), 'ลดลง 50% จากช่วงก่อน');
  assert.equal(changeText(change(3, 3), 3), 'เท่ากับช่วงก่อน'); assert.equal(changeText(change(4, 0), 4), 'ช่วงก่อนไม่มีปัญหา');
  assert.equal(changeText(change(0, 0), 0), 'ไม่มีปัญหาในช่วงนี้'); assert.match(changeText(change(0, 8), 0), /ไม่มีปัญหาแล้ว/);
});

test('windows: the range before is exactly as long and ends where the current one starts (20 s aligned like the backend)', () => {
  const now = 1_800_000_123_456; const w = windows(168, now); const base = now - (now % 20000); const span = 168 * 3600000;
  assert.deepEqual(w.cur, { hours: 168 }); assert.equal(w.prev.to, base - span); assert.equal(w.prev.to - w.prev.from, span);
});

test('rollOrder: only the digits that changed turn, the last one first', () => {
  const r = rollOrder('1,284', '1,248'); assert.deepEqual(r.chars, ['1', ',', '2', '8', '4']); assert.deepEqual(r.order, [-1, -1, -1, 1, 0]); assert.equal(r.turning, 2);
  const g = rollOrder('312', '98'); assert.deepEqual(g.order, [2, 1, 0]); assert.equal(rollOrder('7', '7').turning, 0);
  assert.equal(rollOrder('5', '').chars.length, 1);
});

test('snapshot / intakeDelta: a pulse only when the newest event time moves forward', () => {
  const fleet = (t, n) => ({ items: [{ err24: n, warn24: 1, ok24: 2, fail24: 0, ev24: 3, lastEvent: t }, { err24: 0, lastEvent: t - 5 }] });
  const a = snapshot(fleet(1000, 4)); assert.deepEqual(a, { total: 10, newest: 1000, sites: 2 });
  assert.deepEqual(intakeDelta(null, a), { fresh: false, n: 0 }); assert.deepEqual(intakeDelta(a, a), { fresh: false, n: 0 });
  assert.deepEqual(intakeDelta(a, snapshot(fleet(2000, 7))), { fresh: true, n: 3 });
  assert.deepEqual(intakeDelta(a, snapshot(fleet(2000, 1))), { fresh: true, n: 1 });   // 24 h counters can drop while a newer event arrives: still at least 1
  assert.deepEqual(snapshot(null), { total: 0, newest: 0, sites: 0 }); assert.deepEqual(snapshot({ items: 'x' }), { total: 0, newest: 0, sites: 0 });
});
test('probeText', () => { assert.match(probeText({ ok: true, ms: 420 }), /^ตอบกลับใน /); assert.match(probeText({ ok: false, ms: 0 }), /เชื่อมต่อไม่ได้/); assert.equal(probeText(null), ''); });
