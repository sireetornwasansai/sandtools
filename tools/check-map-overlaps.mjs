#!/usr/bin/env node
// ตัวตรวจเรขาคณิตของผัง 3 มิติ (OBB / Bounding Box Checker)
//   - อาคารชนหรือซ้อนทับกันเอง
//   - อาคาร/สิ่งปลูกสร้างชนหรือชิดขอบถนนเกินไป (gap < 0.3 ม.)
//   - แผ่นพื้น/ลานจอดรถ/บ่อน้ำ/แปลง ทับเลนถนน หรือทับอาคาร
// ใช้: node tools/check-map-overlaps.mjs [--with-overrides]   (คืนค่า exit code 1 ถ้ามีปัญหา)
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DEFAULT_LAYOUT, ROADS } from '../public/map-layout.mjs';
import { applyOverrides } from '../public/layout-merge.mjs';

export { checkLayout, MIN_GAP };
import { checkLayout, MIN_GAP } from '../public/layout-check.mjs';

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let layout = DEFAULT_LAYOUT; let roads = ROADS;
  if (process.argv.includes('--with-overrides')) {
    try { const ov = JSON.parse(await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'layout-overrides.json'), 'utf8')); const m = applyOverrides({ ...DEFAULT_LAYOUT, roads: ROADS }, ov); layout = m; roads = m.roads; } catch { /* ไม่มีไฟล์ overrides */ }
  }
  const issues = checkLayout(layout, roads);
  if (!issues.length) { console.log(`✔ ผัง 3D ผ่านการตรวจ: 0 ปัญหา (อาคาร ${layout.buildings.length} หลัง, ถนน ${roads.length} สาย)`); process.exit(0); }
  console.log(`✖ พบ ${issues.length} ปัญหา`); for (const i of issues) console.log(` - [${i.kind}] ${i.msg}`); process.exit(1);
}
