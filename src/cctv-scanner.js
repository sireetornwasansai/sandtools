// สแกนหากล้อง/ช่องสัญญาณ: IP หลายตัว × ช่องแบบ wildcard ; ทดสอบดึงเฟรมจริง ; ตัดภาพดำ ; จับคู่ Main/Sub ; บันทึกผล (mask รหัสผ่าน)
import path from 'node:path';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { grabFrame, analyzeJpeg, jpegSize } from './cctv-frame.js';
import { atomicWriteJson, readJson } from './atomic-file.js';
import { maskUrl, normalizeCameraUrl, withCredential, isDemoUrl } from './rtsp-url.js';

/** ขยายรายการช่อง: "xNN" → 1NN, 2NN, … 100NN (จำกัดด้วย maxWildcard) ; ค่าอื่นใช้ตามตัวอักษร ; ตัดซ้ำโดยคงลำดับ */
export function expandChannels(tokens, { maxWildcard = 16 } = {}) {
  const out = []; const seen = new Set();
  for (const raw of tokens) {
    const t = String(raw).trim(); if (!t) continue;
    const m = /^x(\d{2})$/i.exec(t);
    if (m) { const wild = []; for (let n = 1; n <= Math.min(100, maxWildcard); n++) wild.push(`${n}${m[1]}`); out.push({ wildcard: t.toLowerCase(), list: wild }); }
    else out.push({ wildcard: null, list: [t] });
  }
  const flat = []; for (const g of out) for (const ch of g.list) { const k = g.wildcard + '|' + ch; if (!seen.has(k)) { seen.add(k); flat.push({ ch, wildcard: g.wildcard }); } }
  return flat;
}
export function parseIps(input) { const out = []; for (const raw of Array.isArray(input) ? input : String(input || '').split(',')) { const t = String(raw).trim(); if (!t) continue; if (!/^[A-Za-z0-9.\-_:\[\]]+$/.test(t)) throw new Error(`IP/โฮสต์ไม่ถูกต้อง: ${t}`); if (!out.includes(t)) out.push(t); } return out; }
export const buildScanUrl = (template, ip, ch) => String(template).replaceAll('{ip}', ip).replaceAll('{ch}', ch);

/** แยก main/sub ของกล้องตัวเดียวกัน: ช่อง 101/102 → กลุ่ม ip#1 ; 001/002 → ip#00 ; อื่นๆ ไม่มีคู่ */
export function groupOf(ip, ch) {
  const m = /^(\d+)([0-9]{2})$/.exec(ch); if (!m) return { group: `${ip}#${ch}`, role: '' };
  const n = m[2]; if (n === '01') return { group: `${ip}#${m[1]}`, role: 'main' }; if (n === '02') return { group: `${ip}#${m[1]}`, role: 'sub' };
  return { group: `${ip}#${ch}`, role: '' };
}
/** ใช้ลำดับ main→sub ถ้าซ้ำในกลุ่มเดียวกัน (เก็บทั้งคู่ แต่ผูก group เดียวกัน) */
export const resultId = (ip, ch) => 'r-' + Buffer.from(`${ip}|${ch}`).toString('base64url').slice(0, 40);

export class Scanner extends EventEmitter {
  constructor({ cfg, dataDir }) { super(); this.cfg = cfg; this.dir = dataDir; this.file = path.join(dataDir, 'scan-results.json'); this.previewDir = path.join(dataDir, 'scan-previews'); this.running = false; this.abort = false; this.state = { running: false, startedAt: null, finishedAt: null, total: 0, done: 0, found: 0, current: null, error: null }; this.results = []; this.opts = null; }

  /** เริ่มสแกน (ไม่รอจบ — ติดตามผ่าน event/สถานะ) */
  async start(input = {}) {
    if (this.running) throw new Error('กำลังสแกนอยู่แล้ว');
    const s = this.cfg.scan; const ips = parseIps(input.ips ?? s.ips); if (!ips.length) throw new Error('ยังไม่ได้ระบุ IP กล้อง/เครื่องบันทึก (NVR)'); if (ips.length > 64) throw new Error('ระบุ IP ได้ไม่เกิน 64 รายการต่อการสแกน');
    const template = String(input.template || s.template); if (!/\{ip\}/.test(template) && !/^demo:/i.test(template)) throw new Error('แม่แบบ RTSP ต้องมี {ip}'); if (!/\{ch\}/.test(template)) throw new Error('แม่แบบ RTSP ต้องมี {ch}');
    const channels = expandChannels(input.channels ? (Array.isArray(input.channels) ? input.channels : String(input.channels).split(',')) : s.channels, { maxWildcard: s.maxWildcard });
    if (!channels.length) throw new Error('ยังไม่ได้ระบุรายการช่อง');
    this.opts = { ips, template, channels, credentials: [...s.credentials], stopAfterMiss: input.stopAfterMiss ?? s.stopAfterMiss, concurrency: Math.max(1, Math.min(16, s.concurrency)), timeoutMs: s.timeoutMs };
    this.running = true; this.abort = false; this.results = []; await mkdir(this.previewDir, { recursive: true });
    this.state = { running: true, startedAt: new Date().toISOString(), finishedAt: null, total: ips.length * channels.length, done: 0, found: 0, current: null, error: null }; this.emit('event', { type: 'start', state: this.state });
    this.loop().catch((e) => { this.state.error = e.message; }).finally(() => this.finish());
    return this.state;
  }
  stop() { this.abort = true; return this.state; }

  async loop() {
    const { ips, concurrency } = this.opts; let next = 0;
    const worker = async () => { while (!this.abort) { const i = next++; if (i >= ips.length) return; await this.scanIp(ips[i]); } };
    await Promise.all(Array.from({ length: Math.min(concurrency, ips.length) }, worker));
  }

  async scanIp(ip) {
    const { template, channels, credentials, stopAfterMiss, timeoutMs } = this.opts; const missByWild = new Map(); const skipped = new Set();
    for (const { ch, wildcard } of channels) {
      if (this.abort) return; if (wildcard && skipped.has(wildcard)) { this.tick(); continue; }
      this.state.current = `${ip} ช่อง ${ch}`; this.emit('event', { type: 'progress', state: this.state });
      const r = await this.probe(ip, ch, template, credentials, timeoutMs);
      if (r.ok) { if (wildcard) missByWild.set(wildcard, 0); this.results.push(r); this.state.found++; this.emit('event', { type: 'result', result: this.publicResult(r) }); }
      else if (wildcard) { const n = (missByWild.get(wildcard) || 0) + 1; missByWild.set(wildcard, n); if (n >= stopAfterMiss) { skipped.add(wildcard); const left = channels.filter((c) => c.wildcard === wildcard).length; void left; } }
      this.tick();
    }
  }
  tick() { this.state.done = Math.min(this.state.total, this.state.done + 1); this.emit('event', { type: 'progress', state: this.state }); }

  /** ลองดึงเฟรมจริงของ ip/ch ; ถ้า 401 ลองรหัสผ่านสำรองทีละชุด */
  async probe(ip, ch, template, credentials, timeoutMs) {
    const base = buildScanUrl(template, ip, ch); const tries = [{ url: base, credIndex: -1 }, ...credentials.map((c, i) => ({ url: withCredential(base, c), credIndex: i }))];
    let lastErr = null;
    for (const t of tries) {
      let url; try { url = normalizeCameraUrl(t.url); } catch (e) { return { ok: false, ip, ch, error: e.message }; }
      try {
        const jpg = await grabFrame(url, this.cfg, { timeoutMs });
        const an = await analyzeJpeg(jpg, this.cfg); const size = jpegSize(jpg) || {}; const id = resultId(ip, ch); await writeFile(path.join(this.previewDir, id + '.jpg'), jpg).catch(() => {});
        const { group, role } = groupOf(ip, ch);
        return { ok: !!an.ok, usable: !!an.ok, id, ip, ch, group, role, credIndex: t.credIndex, maskedUrl: maskUrl(url), width: size.width || null, height: size.height || null, brightness: an.mean, reason: an.ok ? '' : an.reason, error: '', foundAt: new Date().toISOString(), _keep: !an.ok };
      } catch (e) { lastErr = e; if (e.code !== 'AUTH') break; }
    }
    return { ok: false, ip, ch, error: lastErr?.message || 'ไม่พบ' };
  }

  /** ข้อมูลผลลัพธ์ที่ส่งออกได้ — ไม่มีรหัสผ่านจริงเด็ดขาด */
  publicResult(r) { const { _keep, ...rest } = r; return { ...rest, preview: `/api/cctv/scan/preview/${r.id}.jpg`, mainSubOf: this.results.filter((x) => x.group === r.group && x.id !== r.id).map((x) => x.id) }; }
  snapshot() { return { state: this.state, options: this.opts ? { ips: this.opts.ips, template: maskUrl(this.opts.template.replaceAll('{ip}', 'IP').replaceAll('{ch}', 'CH')).replace('IP', '{ip}').replace('CH', '{ch}'), channels: this.opts.channels.map((c) => c.ch), stopAfterMiss: this.opts.stopAfterMiss } : null, results: this.results.map((r) => this.publicResult(r)) }; }

  async finish() {
    this.running = false; this.state.running = false; this.state.finishedAt = new Date().toISOString(); this.state.current = null; if (this.abort) this.state.error = this.state.error || 'ผู้ใช้สั่งหยุดสแกน';
    try { await atomicWriteJson(this.file, this.snapshot()); } catch { /* ไม่ให้การสแกนล้มเพราะเขียนไฟล์ไม่ได้ */ }
    this.emit('event', { type: 'done', state: this.state, count: this.results.length });
  }
  async last() { if (this.results.length || this.running) return this.snapshot(); return (await readJson(this.file, null)) || this.snapshot(); }
  async preview(id) { if (!/^r-[A-Za-z0-9_-]+$/.test(id)) return null; try { return await readFile(path.join(this.previewDir, id + '.jpg')); } catch { return null; } }

  /** สร้าง URL จริง (มีรหัสผ่าน) จากผลสแกนเพื่อบันทึกเป็นกล้อง — ใช้ภายในเซิร์ฟเวอร์เท่านั้น */
  async resolveResult(id) {
    let r = this.results.find((x) => x.id === id);
    if (!r) { const last = await readJson(this.file, null); const pr = last?.results?.find((x) => x.id === id); if (!pr) return null; r = { ...pr }; const o = last.options || {}; r._template = this.cfg.scan.template; void o; }
    const template = this.opts?.template || this.cfg.scan.template; const creds = this.opts?.credentials || this.cfg.scan.credentials; const base = buildScanUrl(template, r.ip, r.ch);
    const url = r.credIndex >= 0 && creds[r.credIndex] ? withCredential(base, creds[r.credIndex]) : base;
    return { result: r, url: normalizeCameraUrl(url), isDemo: isDemoUrl(url) };
  }
}
