// เก็บ/ตรวจสอบ/ย้อนกลับผังที่ผู้ดูแลแก้ไข — เก็บเฉพาะ "ส่วนต่าง" จากผังเริ่มต้นลง data/layout-overrides.json
import { readdir, readFile, mkdir, unlink, stat } from 'node:fs/promises';
import path from 'node:path';
import { atomicWriteJson, readJson, makeMutex } from './atomic-file.js';
import { DEFAULT_LAYOUT, ROADS } from '../public/map-layout.mjs';
import { applyOverrides, diffLayout, emptyOverrides, isEmptyOverrides, COLLECTIONS } from '../public/layout-merge.mjs';

export const HISTORY_KEEP = 50;
const ID_RE = /^[A-Za-z0-9_-]{1,48}$/;
const BUILDING_ROOF = new Set(['flat', 'pitched', 'gable']);
const LM_TYPES = new Set(['parking', 'pond', 'field', 'guard', 'gate', 'sign', 'pavilion', 'fountain', 'flag', 'tree', 'car', 'fence', 'text', 'area']);
const SP_KINDS = new Set(['entrance', 'exit', 'info']);

export class LayoutError extends Error { constructor(msg, details) { super(msg); this.name = 'LayoutError'; this.details = details; this.statusCode = 400; } }

const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const str = (v, max) => typeof v === 'string' && v.length <= max;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** ตรวจผังเต็มชุด (หลังรวม overrides) → คืนรายการข้อผิดพลาด (ว่าง = ผ่าน) */
export function validateLayout(l) {
  const errs = []; const seen = new Set();
  const dupe = (col, id) => { const k = col + ':' + id; if (seen.has(k)) errs.push(`${col}: id "${id}" ซ้ำ`); seen.add(k); };
  for (const col of COLLECTIONS) if (!Array.isArray(l[col])) errs.push(`${col} ต้องเป็นอาร์เรย์`);
  if (errs.length) return errs;
  for (const b of l.buildings) {
    dupe('buildings', b.id);
    if (!ID_RE.test(String(b.id))) errs.push(`อาคาร id ไม่ถูกต้อง: ${b.id}`);
    if (!str(b.name, 80) || !b.name) errs.push(`อาคาร ${b.id}: ชื่อไม่ถูกต้อง`);
    for (const [k, lo, hi] of [['x', -2000, 2000], ['z', -2000, 2000], ['w', 1, 400], ['d', 1, 400], ['h', 1, 300], ['floors', 1, 100], ['rotation', -360, 360]]) if (!num(b[k], lo, hi)) errs.push(`อาคาร ${b.id}: ${k} ต้องเป็นตัวเลข ${lo}..${hi}`);
    if (!BUILDING_ROOF.has(b.roofType)) errs.push(`อาคาร ${b.id}: roofType ต้องเป็น flat|pitched|gable`);
    if (!COLOR_RE.test(String(b.color))) errs.push(`อาคาร ${b.id}: color ต้องเป็น #rrggbb`);
    if (b.zone !== undefined && !str(b.zone, 40)) errs.push(`อาคาร ${b.id}: zone ไม่ถูกต้อง`);
  }
  for (const m of l.landmarks) {
    dupe('landmarks', m.id);
    if (!ID_RE.test(String(m.id))) errs.push(`landmark id ไม่ถูกต้อง: ${m.id}`);
    if (!LM_TYPES.has(m.type)) errs.push(`landmark ${m.id}: type ไม่รู้จัก (${m.type})`);
    if (m.name !== undefined && !str(m.name, 120)) errs.push(`landmark ${m.id}: ชื่อยาวเกินไป`);
    if (m.pts) { if (!Array.isArray(m.pts) || m.pts.length < 2 || m.pts.length > 400 || !m.pts.every((p) => Array.isArray(p) && num(p[0], -2000, 2000) && num(p[1], -2000, 2000))) errs.push(`landmark ${m.id}: pts ไม่ถูกต้อง`); }
    else for (const k of ['x', 'z']) if (!num(m[k], -2000, 2000)) errs.push(`landmark ${m.id}: ${k} ต้องเป็นตัวเลข`);
    for (const k of ['w', 'd']) if (m[k] !== undefined && !num(m[k], 0, 400)) errs.push(`landmark ${m.id}: ${k} ไม่ถูกต้อง`);
    if (m.rotation !== undefined && !num(m.rotation, -360, 360)) errs.push(`landmark ${m.id}: rotation ไม่ถูกต้อง`);
    if (m.text !== undefined && !str(m.text, 80)) errs.push(`landmark ${m.id}: text ยาวเกินไป`);
    if (m.color !== undefined && !COLOR_RE.test(String(m.color))) errs.push(`landmark ${m.id}: color ไม่ถูกต้อง`);
  }
  for (const r of l.roads) {
    dupe('roads', r.id);
    if (!ID_RE.test(String(r.id))) errs.push(`ถนน id ไม่ถูกต้อง: ${r.id}`);
    if (!Array.isArray(r.pts) || r.pts.length < 2 || r.pts.length > 400 || !r.pts.every((p) => Array.isArray(p) && num(p[0], -2000, 2000) && num(p[1], -2000, 2000))) errs.push(`ถนน ${r.id}: pts ต้องมีอย่างน้อย 2 จุด`);
    if (r.w !== undefined && !num(r.w, 1, 60)) errs.push(`ถนน ${r.id}: w ต้อง 1..60`);
  }
  for (const s of l.servicePoints) { dupe('servicePoints', s.id); if (!ID_RE.test(String(s.id)) || !num(s.x, -2000, 2000) || !num(s.z, -2000, 2000) || !SP_KINDS.has(s.kind)) errs.push(`servicePoint ${s.id}: ข้อมูลไม่ถูกต้อง`); }
  const total = l.buildings.length + l.landmarks.length + l.roads.length; if (total > 3000) errs.push('จำนวนวัตถุเกินกำหนด (3000)');
  return errs;
}

export function createLayoutStore({ dataDir, defaults = { ...DEFAULT_LAYOUT, roads: ROADS } }) {
  const file = path.join(dataDir, 'layout-overrides.json'); const histDir = path.join(dataDir, 'layout-history'); const lock = makeMutex();

  async function loadOverrides() { const ov = await readJson(file, null); return ov && typeof ov === 'object' ? ov : emptyOverrides(); }
  async function backupCurrent(reason) {
    const cur = await readJson(file, null); if (!cur || isEmptyOverrides(cur)) return null;
    await mkdir(histDir, { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}_${reason}.json`;
    await atomicWriteJson(path.join(histDir, name), cur);
    const files = (await readdir(histDir)).filter((f) => f.endsWith('.json')).sort();
    for (const f of files.slice(0, Math.max(0, files.length - HISTORY_KEEP))) await unlink(path.join(histDir, f)).catch(() => {});
    return name;
  }
  async function getLayout() { const ov = await loadOverrides(); const layout = applyOverrides(defaults, ov); return { layout, overrides: ov, customized: !isEmptyOverrides(ov), updatedAt: ov.updatedAt || null }; }

  return {
    file, histDir, defaults,
    getLayout,
    /** บันทึกผังเต็มชุด → เก็บเฉพาะส่วนต่าง */
    save: (full) => lock(async () => {
      const merged = {}; for (const c of COLLECTIONS) merged[c] = full && full[c] !== undefined ? full[c] : defaults[c];
      const errs = validateLayout(merged); if (errs.length) throw new LayoutError('ผังไม่ถูกต้อง: ' + errs.slice(0, 5).join(' | '), errs);
      const ov = diffLayout(defaults, merged); ov.updatedAt = new Date().toISOString();
      await backupCurrent('save'); await atomicWriteJson(file, ov);
      return { overrides: ov, layout: applyOverrides(defaults, ov) };
    }),
    history: async () => {
      let files = []; try { files = (await readdir(histDir)).filter((f) => f.endsWith('.json')).sort().reverse(); } catch { /* ยังไม่มี */ }
      return Promise.all(files.map(async (f) => { const st = await stat(path.join(histDir, f)); const [ts, reason] = f.replace(/\.json$/, '').split('_'); return { file: f, savedAt: ts.replace(/T(\d\d)-(\d\d)-(\d\d)-(\d+)Z/, 'T$1:$2:$3.$4Z'), reason: reason || '', size: st.size }; }));
    },
    restore: (name) => lock(async () => {
      if (!/^[A-Za-z0-9_.-]+\.json$/.test(String(name)) || name.includes('..')) throw new LayoutError('ชื่อไฟล์ประวัติไม่ถูกต้อง');
      let ov; try { ov = JSON.parse(await readFile(path.join(histDir, name), 'utf8')); } catch { throw new LayoutError('ไม่พบไฟล์ประวัติ'); }
      const errs = validateLayout(applyOverrides(defaults, ov)); if (errs.length) throw new LayoutError('ไฟล์ประวัติเสียหาย: ' + errs[0], errs);
      await backupCurrent('before-restore'); ov.updatedAt = new Date().toISOString(); await atomicWriteJson(file, ov);
      return { overrides: ov, layout: applyOverrides(defaults, ov) };
    }),
    reset: () => lock(async () => { await backupCurrent('before-reset'); const ov = emptyOverrides(); await atomicWriteJson(file, ov); return { overrides: ov, layout: applyOverrides(defaults, ov) }; }),
  };
}
