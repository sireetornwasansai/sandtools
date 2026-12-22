// ล็อกอินผู้ดูแล: คุกกี้ลงลายมือ HMAC-SHA256 (ไม่มีสถานะฝั่งเซิร์ฟเวอร์) ; MAP_AUTH_MODE=local ข้ามล็อกอินเฉพาะ localhost
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { atomicWrite } from './atomic-file.js';

export const COOKIE = 'map_admin';
const b64 = (b) => Buffer.from(b).toString('base64url');
const sign = (secret, payload) => createHmac('sha256', secret).update(payload).digest('base64url');
const safeEq = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function makeToken(secret, ttlMs, now = Date.now()) { const payload = b64(JSON.stringify({ r: 'admin', exp: now + ttlMs })); return `${payload}.${sign(secret, payload)}`; }
export function verifyToken(secret, token, now = Date.now()) {
  if (typeof token !== 'string') return false; const i = token.lastIndexOf('.'); if (i < 1) return false;
  const payload = token.slice(0, i); if (!safeEq(sign(secret, payload), token.slice(i + 1))) return false;
  try { const d = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); return d.r === 'admin' && typeof d.exp === 'number' && d.exp > now; } catch { return false; }
}
/** ใช้ secret จาก config ถ้ามี ไม่งั้นสร้างแล้วเก็บไว้ที่ data/.session-secret (สิทธิ์ 0600) */
export async function loadSecret(cfg) {
  if (cfg.sessionSecret && cfg.sessionSecret.length >= 16) return cfg.sessionSecret;
  const f = path.join(cfg.dataDir, '.session-secret');
  try { const s = (await readFile(f, 'utf8')).trim(); if (s.length >= 32) return s; } catch { /* สร้างใหม่ */ }
  const s = randomBytes(32).toString('hex'); await atomicWrite(f, s + '\n'); return s;
}

export function createAuth(cfg, secret) {
  const ttl = cfg.sessionHours * 3600 * 1000; const fails = new Map();   // ip → { n, until }
  const isLocal = (req) => cfg.authMode === 'local' && LOOPBACK.has(req.ip);
  const isAdmin = (req) => isLocal(req) || verifyToken(secret, req.cookies?.[COOKIE]);
  return {
    isAdmin,
    /** preHandler: ต้องเป็นผู้ดูแล ; mutating request ต้องเป็น JSON/ไม่มี body (กัน CSRF แบบฟอร์มข้ามเว็บ) */
    requireAdmin: async (req, reply) => {
      if (!isAdmin(req)) return reply.code(401).send({ error: 'ต้องเข้าสู่ระบบผู้ดูแล' });
      if (!['GET', 'HEAD'].includes(req.method) && req.body !== undefined && req.body !== null && !String(req.headers['content-type'] || '').includes('application/json')) return reply.code(415).send({ error: 'ต้องส่งเป็น application/json' });
    },
    login(req, reply, password) {
      if (!cfg.adminPassword) return reply.code(503).send({ error: 'ยังไม่ได้ตั้ง MAP_ADMIN_PASSWORD บนเซิร์ฟเวอร์' });
      const f = fails.get(req.ip); if (f && f.until > Date.now()) return reply.code(429).send({ error: 'ลองผิดหลายครั้ง กรุณารอสักครู่' });
      if (!safeEq(createHmac('sha256', secret).update(String(password ?? '')).digest('hex'), createHmac('sha256', secret).update(cfg.adminPassword).digest('hex'))) {
        const n = (f?.n || 0) + 1; fails.set(req.ip, { n, until: n >= 5 ? Date.now() + 60000 : 0 }); if (n >= 5) fails.set(req.ip, { n: 0, until: Date.now() + 60000 });
        return reply.code(401).send({ error: 'รหัสผ่านไม่ถูกต้อง' });
      }
      fails.delete(req.ip);
      reply.setCookie(COOKIE, makeToken(secret, ttl), { path: '/', httpOnly: true, sameSite: 'strict', secure: cfg.cookieSecure, maxAge: Math.floor(ttl / 1000) });
      return reply.send({ ok: true });
    },
    logout: (req, reply) => { reply.clearCookie(COOKIE, { path: '/' }); return reply.send({ ok: true }); },
  };
}
