// รวมผังเริ่มต้น + overrides และคำนวณ "ส่วนต่าง" (diff) — ใช้ร่วมกันทั้งเซิร์ฟเวอร์และเบราว์เซอร์
// รูปแบบ overrides: { version: 1, updatedAt, <collection>: { patch: { id: {field: value} }, added: [obj], removed: [id] } }
// collection = buildings | landmarks | roads | servicePoints
export const COLLECTIONS = ['buildings', 'landmarks', 'roads', 'servicePoints'];
const clone = (o) => JSON.parse(JSON.stringify(o));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function emptyOverrides() { return { version: 1, updatedAt: null }; }

/** defaults = { buildings, landmarks, roads, servicePoints } → ผังที่ใช้งานจริง */
export function applyOverrides(defaults, overrides) {
  const out = {};
  for (const col of COLLECTIONS) {
    const base = clone(defaults[col] || []); const ov = (overrides && overrides[col]) || {};
    const removed = new Set(ov.removed || []); const patch = ov.patch || {};
    const list = base.filter((o) => !removed.has(o.id)).map((o) => (patch[o.id] ? { ...o, ...clone(patch[o.id]) } : o));
    for (const a of ov.added || []) if (!removed.has(a.id) && !list.some((o) => o.id === a.id)) list.push(clone(a));
    out[col] = list;
  }
  return out;
}

/** full = ผังที่แก้เสร็จทั้งชุด → overrides ที่เก็บเฉพาะส่วนต่างจาก defaults */
export function diffLayout(defaults, full) {
  const out = emptyOverrides();
  for (const col of COLLECTIONS) {
    const base = defaults[col] || []; const cur = full[col] || []; const baseById = new Map(base.map((o) => [o.id, o])); const curIds = new Set(cur.map((o) => o.id));
    const entry = {};
    const removed = base.filter((o) => !curIds.has(o.id)).map((o) => o.id); if (removed.length) entry.removed = removed;
    const added = cur.filter((o) => !baseById.has(o.id)).map(clone); if (added.length) entry.added = added;
    const patch = {};
    for (const o of cur) { const b0 = baseById.get(o.id); if (!b0) continue; const p = {}; for (const k of new Set([...Object.keys(o), ...Object.keys(b0)])) if (!same(o[k], b0[k])) p[k] = o[k] === undefined ? null : clone(o[k]); if (Object.keys(p).length) patch[o.id] = p; }
    if (Object.keys(patch).length) entry.patch = patch;
    if (Object.keys(entry).length) out[col] = entry;
  }
  return out;
}
export const isEmptyOverrides = (ov) => !COLLECTIONS.some((c) => ov && ov[c]);
