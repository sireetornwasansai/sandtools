// คลังกล้อง data/cameras.json : { id, name, rtspUrl, enabled, note, pos3d: {x,z}|null, createdAt, updatedAt } (+ group/role สำหรับจับคู่ Main/Sub)
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { atomicWriteJson, readJson, makeMutex } from './atomic-file.js';
import { normalizeCameraUrl, maskUrl, restoreMaskedPassword } from './rtsp-url.js';

export class CameraError extends Error { constructor(msg, status = 400) { super(msg); this.name = 'CameraError'; this.statusCode = status; } }
const ROLES = new Set(['main', 'sub', '']);
const newId = () => 'cam-' + randomBytes(4).toString('hex');

/** รูปแบบที่ส่งให้หน้าเว็บสาธารณะ — ไม่มี rtspUrl เด็ดขาด */
export const toPublic = (c) => ({ id: c.id, name: c.name, enabled: c.enabled, note: c.note, pos3d: c.pos3d, group: c.group || null, role: c.role || '' });
/** รูปแบบสำหรับผู้ดูแล — rtspUrl ถูก mask รหัสผ่านเสมอ */
export const toAdmin = (c) => ({ ...toPublic(c), rtspUrl: maskUrl(c.rtspUrl), createdAt: c.createdAt, updatedAt: c.updatedAt });

function checkPos(p) {
  if (p === null) return null;
  if (!p || typeof p !== 'object' || !Number.isFinite(p.x) || !Number.isFinite(p.z) || Math.abs(p.x) > 5000 || Math.abs(p.z) > 5000) throw new CameraError('ตำแหน่ง pos3d ต้องเป็น { x, z } ตัวเลข (เมตร) หรือ null');
  return { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 };
}

export function createCameraStore({ dataDir }) {
  const file = path.join(dataDir, 'cameras.json'); const lock = makeMutex();
  const load = async () => { const d = await readJson(file, { cameras: [] }); return Array.isArray(d.cameras) ? d.cameras : []; };
  const save = (cameras) => atomicWriteJson(file, { cameras });

  const sanitize = (input, old) => {
    const name = String(input.name ?? old?.name ?? '').trim(); if (!name || name.length > 80) throw new CameraError('ต้องระบุชื่อกล้อง (ไม่เกิน 80 ตัวอักษร)');
    let url = input.rtspUrl !== undefined ? String(input.rtspUrl) : old?.rtspUrl; if (!url) throw new CameraError('ต้องระบุ URL กล้อง');
    if (old) url = restoreMaskedPassword(url, old.rtspUrl);
    try { url = normalizeCameraUrl(url); } catch (e) { throw new CameraError(e.message); }
    if (url.includes('****@') || /:\*{4}@/.test(url)) throw new CameraError('รหัสผ่านถูกปิดบัง (****) — โปรดกรอกรหัสผ่านจริง');
    const role = input.role !== undefined ? String(input.role) : old?.role || ''; if (!ROLES.has(role)) throw new CameraError('role ต้องเป็น main | sub');
    const note = String(input.note ?? old?.note ?? '').slice(0, 300);
    return { name, rtspUrl: url, enabled: input.enabled !== undefined ? !!input.enabled : old ? old.enabled : true, note, role, group: input.group !== undefined ? (input.group ? String(input.group).slice(0, 64) : null) : old?.group || null };
  };

  return {
    file,
    list: load,
    get: async (id) => (await load()).find((c) => c.id === id) || null,
    create: (input) => lock(async () => {
      const cams = await load(); const f = sanitize(input);
      if (cams.some((c) => c.rtspUrl === f.rtspUrl)) throw new CameraError('มีกล้องที่ใช้ URL นี้อยู่แล้ว', 409);
      const now = new Date().toISOString(); const cam = { id: newId(), ...f, pos3d: input.pos3d !== undefined ? checkPos(input.pos3d) : null, createdAt: now, updatedAt: now };
      if (cam.group) { const peer = cams.find((c) => c.group === cam.group && c.pos3d); if (peer && !cam.pos3d) cam.pos3d = { ...peer.pos3d }; }
      cams.push(cam); await save(cams); return cam;
    }),
    update: (id, input) => lock(async () => {
      const cams = await load(); const i = cams.findIndex((c) => c.id === id); if (i < 0) throw new CameraError('ไม่พบกล้อง', 404);
      const f = sanitize(input, cams[i]); if (cams.some((c, j) => j !== i && c.rtspUrl === f.rtspUrl)) throw new CameraError('มีกล้องที่ใช้ URL นี้อยู่แล้ว', 409);
      cams[i] = { ...cams[i], ...f, updatedAt: new Date().toISOString() };
      if (input.pos3d !== undefined) cams[i].pos3d = checkPos(input.pos3d);
      await save(cams); return cams[i];
    }),
    remove: (ids) => lock(async () => { const set = new Set(Array.isArray(ids) ? ids : [ids]); const cams = await load(); const keep = cams.filter((c) => !set.has(c.id)); await save(keep); return cams.length - keep.length; }),
    /** ตั้งจุดวาง — ถ้ากล้องมีคู่ Main/Sub (group เดียวกัน) อัปเดตตำแหน่งให้ทั้งคู่ */
    setPlacement: (id, pos) => lock(async () => {
      const cams = await load(); const cam = cams.find((c) => c.id === id); if (!cam) throw new CameraError('ไม่พบกล้อง', 404);
      const p = checkPos(pos); const now = new Date().toISOString(); const touched = [];
      for (const c of cams) if (c.id === id || (cam.group && c.group === cam.group)) { c.pos3d = p ? { ...p } : null; c.updatedAt = now; touched.push(c.id); }
      await save(cams); return { cameras: cams.filter((c) => touched.includes(c.id)), ids: touched };
    }),
  };
}
