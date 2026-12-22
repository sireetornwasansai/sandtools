// จัดการสตรีม ffmpeg แบบ on-demand: 1 โปรเซสต่อ (กล้อง, โปรไฟล์) เฉพาะเมื่อมีผู้ชม ; หยุดเองเมื่อไม่มีคนดูเกิน idleStopMs ; retry แบบ exponential backoff
import { spawn } from 'node:child_process';
import { buildInput, translateFfmpegError, FrameError } from './cctv-frame.js';

const SOI = Buffer.from([0xff, 0xd8]); const EOI = Buffer.from([0xff, 0xd9]);
export class StreamError extends Error { constructor(msg, status = 503, code = 'STREAM') { super(msg); this.name = 'StreamError'; this.statusCode = status; this.code = code; } }

export class StreamManager {
  constructor({ cfg, cameras, log = () => {} }) { this.cfg = cfg; this.cameras = cameras; this.log = log; this.sessions = new Map(); this.timer = setInterval(() => this.sweep(), Math.max(500, Math.min(5000, Math.floor(cfg.idleStopMs / 4)))); this.timer.unref?.(); }

  profileFor(cam, q) { const which = q === 'main' || q === 'sub' ? q : cam.role === 'main' ? 'main' : 'sub'; return { name: which, ...(which === 'main' ? this.cfg.mainProfile : this.cfg.subProfile) }; }

  async session(id, q) {
    const cam = await this.cameras.get(id); if (!cam) throw new StreamError('ไม่พบกล้อง', 404, 'NOT_FOUND'); if (!cam.enabled) throw new StreamError('กล้องนี้ถูกปิดใช้งาน', 409, 'DISABLED');
    const prof = this.profileFor(cam, q); const key = `${id}:${prof.name}`; let s = this.sessions.get(key);
    if (!s) { s = { key, id, prof, url: cam.rtspUrl, proc: null, frame: null, frameAt: 0, state: 'idle', error: null, errorCode: null, backoff: 1000, retryTimer: null, subs: new Set(), waiters: [], lastAccess: Date.now(), startedAt: 0, stopping: false }; this.sessions.set(key, s); }
    s.url = cam.rtspUrl; s.lastAccess = Date.now(); if (!s.proc && !s.retryTimer) this.start(s); return s;
  }

  start(s) {
    s.stopping = false; s.state = 'starting'; let inp;
    try { inp = buildInput(s.url, this.cfg, s.prof); } catch (e) { return this.fail(s, e.message, e.code || 'ERR', false); }
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', ...inp.pre, '-i', inp.input, '-an', '-r', String(s.prof.fps), '-vf', inp.vf, '-q:v', String(s.prof.quality), '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'];
    let proc; try { proc = spawn(this.cfg.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return this.fail(s, translateFfmpegError(e.message).message, 'NO_FFMPEG', false); }
    s.proc = proc; s.startedAt = Date.now(); let buf = Buffer.alloc(0); let err = '';
    proc.stdout.on('data', (d) => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      for (;;) { const a = buf.indexOf(SOI); if (a < 0) { buf = Buffer.alloc(0); break; } const b = buf.indexOf(EOI, a + 2); if (b < 0) { if (a > 0) buf = buf.subarray(a); if (buf.length > 8e6) buf = Buffer.alloc(0); break; } this.onFrame(s, Buffer.from(buf.subarray(a, b + 2))); buf = buf.subarray(b + 2); }
    });
    proc.stderr.on('data', (d) => { err += d.toString(); if (err.length > 6000) err = err.slice(-3000); });
    proc.on('error', (e) => { const t = translateFfmpegError(e.code === 'ENOENT' ? 'ENOENT' : e.message); this.fail(s, t.message, t.code, false); });
    proc.on('close', (code) => {
      if (s.proc !== proc) return; s.proc = null; if (s.stopping) { s.state = 'stopped'; return; }
      const t = translateFfmpegError(err); this.fail(s, code === 0 ? 'สตรีมจากกล้องสิ้นสุดลง' : t.message, code === 0 ? 'ENDED' : t.code, !['NOT_FOUND', 'PROTOCOL', 'NO_FFMPEG'].includes(t.code) || true);
    });
  }

  onFrame(s, jpg) {
    s.frame = jpg; s.frameAt = Date.now(); if (s.state !== 'running') { s.state = 'running'; s.error = null; s.errorCode = null; }
    if (Date.now() - s.startedAt > 5000) s.backoff = 1000;
    for (const w of s.waiters.splice(0)) w.resolve(jpg); for (const f of s.subs) { try { f(jpg); } catch { /* ผู้ชมหลุด */ } }
  }

  fail(s, message, code, retry = true) {
    s.state = 'error'; s.error = message; s.errorCode = code; this.log(`[stream ${s.key}] ${message}`);
    for (const w of s.waiters.splice(0)) w.reject(new StreamError(message, 502, code));
    if (!retry || s.retryTimer) return; const active = s.subs.size > 0 || Date.now() - s.lastAccess < this.cfg.idleStopMs; if (!active) return;
    const wait = s.backoff; s.backoff = Math.min(30000, s.backoff * 2);
    s.retryTimer = setTimeout(() => { s.retryTimer = null; if (!s.proc && (s.subs.size > 0 || Date.now() - s.lastAccess < this.cfg.idleStopMs)) this.start(s); }, wait); s.retryTimer.unref?.();
  }

  stop(s) { s.stopping = true; clearTimeout(s.retryTimer); s.retryTimer = null; if (s.proc) { try { s.proc.kill('SIGKILL'); } catch { /* จบแล้ว */ } } else s.state = 'stopped'; }
  sweep() { const now = Date.now(); for (const s of this.sessions.values()) if ((s.proc || s.retryTimer) && s.subs.size === 0 && now - s.lastAccess > this.cfg.idleStopMs) { this.stop(s); this.log(`[stream ${s.key}] หยุด (ไม่มีผู้ชม)`); } }

  /** เฟรมล่าสุด — ถ้ามีเฟรมสดภายใน freshMs คืนทันที ไม่งั้นรอเฟรมใหม่ ; หมดเวลาแล้วคืนเฟรมเก่า (stale) ถ้ามี */
  async getFrame(id, q, { timeoutMs = 7000, freshMs = 4000 } = {}) {
    const s = await this.session(id, q); s.lastAccess = Date.now();
    if (s.frame && Date.now() - s.frameAt < freshMs) return { jpg: s.frame, stale: false };
    if (s.state === 'error' && !s.retryTimer && !s.proc) this.start(s);
    try { const jpg = await new Promise((resolve, reject) => { const w = { resolve, reject }; s.waiters.push(w); setTimeout(() => { const i = s.waiters.indexOf(w); if (i >= 0) { s.waiters.splice(i, 1); reject(new StreamError(s.error || 'รอภาพจากกล้องหมดเวลา', 504, 'TIMEOUT')); } }, timeoutMs).unref?.(); }); return { jpg, stale: false }; }
    catch (e) { if (s.frame) return { jpg: s.frame, stale: true }; throw e; }
  }

  /** สมัครรับเฟรมต่อเนื่อง (MJPEG) → คืนฟังก์ชันยกเลิก ; ส่งเฟรมล่าสุดให้ทันทีถ้ามี */
  async subscribe(id, q, onFrame) {
    const s = await this.session(id, q); s.subs.add(onFrame); s.lastAccess = Date.now(); if (s.frame) { try { onFrame(s.frame); } catch { /* ignore */ } }
    return { unsubscribe: () => { s.subs.delete(onFrame); s.lastAccess = Date.now(); }, session: s };
  }

  status() { return [...this.sessions.values()].map((s) => ({ key: s.key, id: s.id, profile: s.prof.name, state: s.state, running: !!s.proc, viewers: s.subs.size, hasFrame: !!s.frame, frameAgeMs: s.frame ? Date.now() - s.frameAt : null, error: s.error, errorCode: s.errorCode })); }
  /** สถานะย่อของกล้องหนึ่งตัวสำหรับป้ายออนไลน์/ออฟไลน์ (ไม่สตาร์ต ffmpeg) */
  stateOf(id) { const ss = [...this.sessions.values()].filter((s) => s.id === id); if (!ss.length) return { state: 'unknown' }; const run = ss.find((s) => s.state === 'running' || (s.frame && Date.now() - s.frameAt < 30000)); if (run) return { state: 'online' }; const e = ss.find((s) => s.state === 'error'); return e ? { state: 'offline', error: e.error } : { state: 'unknown' }; }
  stopAll() { clearInterval(this.timer); for (const s of this.sessions.values()) this.stop(s); }
}
export { FrameError };
