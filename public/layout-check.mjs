// ตรวจเรขาคณิตของผัง (ใช้ร่วมกันทั้งสคริปต์ tools/check-map-overlaps.mjs, ตัวแก้ไขผังในเบราว์เซอร์ และการทดสอบ)
import { ROADS, ROAD_W } from './map-layout.mjs';
import { obbPoly, roadPolys, polysOverlap, polyGap } from './geometry.mjs';

export const MIN_GAP = 0.3;
const SLAB_TYPES = new Set(['parking', 'pond', 'field']);

export function checkLayout(layout, roads = ROADS, minGap = MIN_GAP) {
  const issues = []; const B = layout.buildings; const slabs = (layout.landmarks || []).filter((l) => SLAB_TYPES.has(l.type) && l.w > 0 && l.d > 0);
  const roadP = roads.flatMap((r) => roadPolys(r, ROAD_W).map((poly) => ({ id: r.id, poly })));
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) if (polysOverlap(obbPoly(B[i]), obbPoly(B[j]))) issues.push({ kind: 'building-overlap', a: B[i].id, b: B[j].id, msg: `อาคาร "${B[i].name}" ซ้อนทับ "${B[j].name}"` });
  for (const b of B) { const p = obbPoly(b); for (const r of roadP) { const g = polyGap(p, r.poly); if (g < minGap) issues.push({ kind: 'building-road', a: b.id, b: r.id, gap: +g.toFixed(2), msg: `อาคาร "${b.name}" ${g === 0 ? 'ทับ' : 'ห่างเพียง ' + g.toFixed(2) + ' ม. จาก'}ถนน ${r.id}` }); } }
  for (const s of slabs) { const p = obbPoly(s); for (const r of roadP) if (polysOverlap(p, r.poly)) issues.push({ kind: 'slab-road', a: s.id, b: r.id, msg: `พื้นที่ "${s.name}" ทับเลนถนน ${r.id}` });
    for (const b of B) if (polysOverlap(p, obbPoly(b))) issues.push({ kind: 'slab-building', a: s.id, b: b.id, msg: `พื้นที่ "${s.name}" ทับอาคาร "${b.name}"` }); }
  for (let i = 0; i < slabs.length; i++) for (let j = i + 1; j < slabs.length; j++) if (slabs[i].type === 'parking' && slabs[j].type === 'parking' && polysOverlap(obbPoly(slabs[i]), obbPoly(slabs[j]))) issues.push({ kind: 'slab-slab', a: slabs[i].id, b: slabs[j].id, msg: `ลานจอดรถ "${slabs[i].name}" ซ้อนทับ "${slabs[j].name}"` });
  return issues;
}

