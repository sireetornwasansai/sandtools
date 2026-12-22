import test from 'node:test'; import assert from 'node:assert/strict'; import { readdir } from 'node:fs/promises';
import { createLayoutStore, LayoutError, validateLayout } from '../src/layout-store.js'; import { DEFAULT_LAYOUT, ROADS } from '../public/map-layout.mjs'; import { tmpDir, rmDir } from './helpers.mjs';
const defaults = { ...DEFAULT_LAYOUT, roads: ROADS };
test('บันทึกเฉพาะส่วนต่าง, ประวัติ, restore, reset', async () => {
  const dir = await tmpDir(); try {
    const s = createLayoutStore({ dataDir: dir, defaults }); const base = (await s.getLayout()).layout; assert.equal((await s.getLayout()).customized, false);
    const l1 = structuredClone(base); l1.buildings[0].h += 3; await s.save(l1); assert.equal((await s.getLayout()).layout.buildings[0].h, base.buildings[0].h + 3);
    const l2 = structuredClone(l1); l2.buildings[0].h += 2; await s.save(l2);
    const hist = await s.history(); assert.ok(hist.length >= 1); assert.ok((await readdir(s.histDir)).length >= 1);
    await s.restore(hist[hist.length - 1].file); await s.reset(); assert.equal((await s.getLayout()).customized, false);
    await assert.rejects(s.restore('../etc/passwd'), LayoutError);
  } finally { await rmDir(dir); }
});
test('ปฏิเสธผังที่ข้อมูลไม่ถูกต้อง', async () => {
  const dir = await tmpDir(); try { const s = createLayoutStore({ dataDir: dir, defaults }); const bad = structuredClone(defaults); bad.buildings[0].w = -5; await assert.rejects(s.save(bad), LayoutError); assert.ok(validateLayout(bad).length > 0); } finally { await rmDir(dir); }
});
