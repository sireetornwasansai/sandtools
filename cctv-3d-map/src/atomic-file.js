// เขียนไฟล์แบบ atomic (เขียนไฟล์ชั่วคราว → fsync → rename) เพื่อไม่ให้ไฟล์เสียเมื่อดับระหว่างเขียน
import { open, rename, readFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

export async function atomicWrite(file, content) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  const fh = await open(tmp, 'w', 0o600);
  try { await fh.writeFile(content); await fh.sync(); } finally { await fh.close(); }
  try { await rename(tmp, file); } catch (e) { await unlink(tmp).catch(() => {}); throw e; }
}
export const atomicWriteJson = (file, obj) => atomicWrite(file, JSON.stringify(obj, null, 2) + '\n');
export async function readJson(file, fallback) { try { return JSON.parse(await readFile(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; } }

/** คิวเขียนต่อกันทีละงาน (กัน race ระหว่างคำขอพร้อมกัน) */
export function makeMutex() { let p = Promise.resolve(); return (fn) => { const r = p.then(fn, fn); p = r.catch(() => {}); return r; }; }
