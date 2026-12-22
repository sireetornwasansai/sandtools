import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULT_LAYOUT, ROADS } from '../public/map-layout.mjs';
import { checkLayout } from '../tools/check-map-overlaps.mjs';
test('ผังเริ่มต้นไม่มีอาคารซ้อนกัน/ทับถนน (0 ปัญหา)', () => { assert.deepEqual(checkLayout(DEFAULT_LAYOUT, ROADS), []); });
test('ตัวตรวจจับอาคารซ้อนกัน', () => {
  const l = structuredClone(DEFAULT_LAYOUT); const a = l.buildings[0]; l.buildings.push({ ...a, id: 'dup', name: 'ซ้อน', x: a.x + 1, z: a.z + 1 });
  assert.ok(checkLayout(l, ROADS).some((i) => i.kind === 'building-overlap'));
});
test('ตัวตรวจจับอาคารทับถนน', () => {
  const l = structuredClone(DEFAULT_LAYOUT); const r = ROADS[0]; const p = r.pts?.[0] || r.points?.[0];
  l.buildings.push({ ...l.buildings[0], id: 'onroad', name: 'บนถนน', x: Array.isArray(p) ? p[0] : p.x, z: Array.isArray(p) ? p[1] : p.z });
  assert.ok(checkLayout(l, ROADS).some((i) => i.kind === 'building-road'));
});
