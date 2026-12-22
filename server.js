// เซิร์ฟเวอร์หลัก (Fastify 5): ไฟล์หน้าเว็บ + API ผัง 3D + API กล้อง + สตรีม ffmpeg + สแกนกล้อง
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCookie from '@fastify/cookie';
import fastifyHelmet from '@fastify/helmet';
import { readFile } from 'node:fs/promises';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, ROOT } from './src/config.js';
import { createAuth, loadSecret } from './src/auth.js';
import { createLayoutStore, LayoutError } from './src/layout-store.js';
import { createCameraStore, CameraError, toPublic, toAdmin } from './src/camera-store.js';
import { StreamManager, StreamError } from './src/stream-manager.js';
import { Scanner } from './src/cctv-scanner.js';
import { grabFrame, analyzeJpeg, jpegSize } from './src/cctv-frame.js';
import { normalizeCameraUrl } from './src/rtsp-url.js';

const BOUNDARY = 'mjpegframe';

export async function buildServer(opts = {}) {
  const cfg = opts.cfg || loadConfig();
  await mkdir(cfg.dataDir, { recursive: true });
  const app = Fastify({ logger: opts.logger ?? { level: process.env.LOG_LEVEL || 'info' }, trustProxy: false, bodyLimit: 2 * 1024 * 1024 });
  const secret = await loadSecret(cfg); const auth = createAuth(cfg, secret);
  const layoutStore = createLayoutStore({ dataDir: cfg.dataDir }); const cameras = createCameraStore({ dataDir: cfg.dataDir });
  const streams = new StreamManager({ cfg, cameras, log: (m) => app.log.info(m) }); const scanner = new Scanner({ cfg, dataDir: cfg.dataDir });
  app.decorate('ctx', { cfg, layoutStore, cameras, streams, scanner, auth });

  await app.register(fastifyHelmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:'], connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'self'"], baseUri: ["'self'"], formAction: ["'self'"], upgradeInsecureRequests: null } },
    crossOriginEmbedderPolicy: false, hsts: false,
  });
  await app.register(fastifyCookie);
  app.setErrorHandler((err, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500 && !(err instanceof StreamError)) req.log.error(err);
    reply.code(status).send({ error: status >= 500 && !(err instanceof StreamError) ? 'เซิร์ฟเวอร์ขัดข้อง' : err.message, ...(err.details ? { details: err.details.slice?.(0, 10) } : {}) });
  });

  const admin = { preHandler: auth.requireAdmin };
  const streamGuard = async (req, reply) => { if (cfg.streamsRequireLogin && !auth.isAdmin(req)) return reply.code(401).send({ error: 'ต้องเข้าสู่ระบบเพื่อดูภาพสด' }); };

  /* ---------------- config + auth ---------------- */
  app.get('/api/config', async (req) => ({ siteName: cfg.siteName, authMode: cfg.authMode, isAdmin: auth.isAdmin(req), streamsRequireLogin: cfg.streamsRequireLogin, demoChannels: cfg.demoChannels }));
  app.post('/api/auth/login', async (req, reply) => auth.login(req, reply, req.body?.password));
  app.post('/api/auth/logout', async (req, reply) => auth.logout(req, reply));
  app.get('/api/auth/me', async (req) => ({ isAdmin: auth.isAdmin(req), mode: cfg.authMode }));

  /* ---------------- ผัง 3D ---------------- */
  app.get('/api/layout', async () => { const r = await layoutStore.getLayout(); return { layout: r.layout, customized: r.customized, updatedAt: r.updatedAt }; });
  app.put('/api/layout', admin, async (req) => { const r = await layoutStore.save(req.body?.layout ?? req.body); return { ok: true, layout: r.layout, updatedAt: r.overrides.updatedAt }; });
  app.get('/api/layout/history', admin, async () => ({ history: await layoutStore.history() }));
  app.post('/api/layout/restore', admin, async (req) => { const r = await layoutStore.restore(req.body?.file); return { ok: true, layout: r.layout }; });
  app.post('/api/layout/reset', admin, async () => { const r = await layoutStore.reset(); return { ok: true, layout: r.layout }; });

  /* ---------------- กล้อง ---------------- */
  const withState = (c) => ({ ...toPublic(c), status: c.enabled ? streams.stateOf(c.id).state : 'disabled' });
  app.get('/api/cameras', async () => ({ cameras: (await cameras.list()).map(withState) }));
  app.get('/api/admin/cameras', admin, async () => ({ cameras: (await cameras.list()).map((c) => ({ ...toAdmin(c), status: c.enabled ? streams.stateOf(c.id).state : 'disabled' })) }));
  app.post('/api/admin/cameras', admin, async (req, reply) => { const c = await cameras.create(req.body || {}); reply.code(201); return { camera: toAdmin(c) }; });
  app.put('/api/admin/cameras/:id', admin, async (req) => { const c = await cameras.update(req.params.id, req.body || {}); streams.sessions.forEach((s) => { if (s.id === c.id) streams.stop(s); }); return { camera: toAdmin(c) }; });
  app.delete('/api/admin/cameras/:id', admin, async (req) => { const n = await cameras.remove([req.params.id]); streams.sessions.forEach((s) => { if (s.id === req.params.id) streams.stop(s); }); return { deleted: n }; });
  app.post('/api/admin/cameras/bulk-delete', admin, async (req) => { const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : []; const n = await cameras.remove(ids); return { deleted: n }; });
  app.post('/api/admin/cameras/test', admin, async (req) => {   // ทดสอบ URL ก่อนบันทึก (ยังไม่เก็บ)
    let url; try { url = normalizeCameraUrl(req.body?.rtspUrl || ''); } catch (e) { return { ok: false, error: e.message }; }
    const existing = req.body?.id ? await cameras.get(req.body.id) : null; if (existing && /:\*{4}@/.test(url)) url = existing.rtspUrl;
    return testUrl(url);
  });
  app.post('/api/admin/cameras/:id/test', admin, async (req, reply) => { const c = await cameras.get(req.params.id); if (!c) return reply.code(404).send({ error: 'ไม่พบกล้อง' }); return testUrl(c.rtspUrl); });
  async function testUrl(url) {
    const t0 = Date.now(); try { const jpg = await grabFrame(url, cfg, { timeoutMs: cfg.connectTimeoutMs + 4000 }); const an = await analyzeJpeg(jpg, cfg); const sz = jpegSize(jpg) || {}; return { ok: an.ok, error: an.ok ? '' : an.reason, ms: Date.now() - t0, width: sz.width, height: sz.height }; }
    catch (e) { return { ok: false, error: e.message, ms: Date.now() - t0 }; }
  }
  app.put('/api/cameras/:id/placement', admin, async (req) => { const r = await cameras.setPlacement(req.params.id, req.body?.pos3d ?? null); return { ok: true, cameras: r.cameras.map(toPublic), ids: r.ids }; });

  /* ---------------- สตรีมสด ---------------- */
  app.get('/api/streams/:id/frame.jpg', { preHandler: streamGuard }, async (req, reply) => {
    const { jpg, stale } = await streams.getFrame(req.params.id, req.query.q);
    return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'no-store').header('X-Frame-Stale', stale ? '1' : '0').send(jpg);
  });
  app.get('/api/streams/:id/stream.mjpeg', { preHandler: streamGuard }, async (req, reply) => {
    const raw = reply.raw; let unsub = null; let closed = false;
    await streams.session(req.params.id, req.query.q);   // ตรวจก่อนส่งหัว: ถ้ากล้องไม่มี/ปิดอยู่ จะได้ HTTP error ที่ถูกต้อง
    reply.hijack(); raw.writeHead(200, { 'Content-Type': `multipart/x-mixed-replace; boundary=${BOUNDARY}`, 'Cache-Control': 'no-store, private', Connection: 'keep-alive', 'X-Content-Type-Options': 'nosniff' });
    const end = () => { if (closed) return; closed = true; unsub?.(); }; req.raw.on('close', end); raw.on('error', end);
    try {
      const sub = await streams.subscribe(req.params.id, req.query.q, (jpg) => { if (closed || raw.writableNeedDrain) return; raw.write(`--${BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpg.length}\r\n\r\n`); raw.write(jpg); raw.write('\r\n'); });
      unsub = sub.unsubscribe; if (closed) unsub?.();
    } catch (e) { if (!closed) { closed = true; raw.end(); } }
  });
  app.get('/api/streams/status', admin, async () => ({ streams: streams.status() }));

  /* ---------------- สแกนกล้อง ---------------- */
  app.post('/api/cctv/scan', admin, async (req, reply) => { try { return { ok: true, state: await scanner.start(req.body || {}) }; } catch (e) { return reply.code(400).send({ error: e.message }); } });
  app.post('/api/cctv/scan/stop', admin, async () => ({ ok: true, state: scanner.stop() }));
  app.get('/api/cctv/scan/status', admin, async () => ({ state: scanner.state }));
  app.get('/api/cctv/scan/last', admin, async () => scanner.last());
  app.get('/api/cctv/scan/events', admin, (req, reply) => {
    reply.hijack(); const raw = reply.raw; raw.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    const send = (e) => raw.write(`event: ${e.type}\ndata: ${JSON.stringify(e.type === 'result' ? e.result : e)}\n\n`); send({ type: 'hello', state: scanner.state });
    scanner.on('event', send); const ping = setInterval(() => raw.write(': ping\n\n'), 15000); const end = () => { clearInterval(ping); scanner.off('event', send); }; req.raw.on('close', end);
  });
  app.get('/api/cctv/scan/preview/:name', admin, async (req, reply) => { const id = String(req.params.name).replace(/\.jpg$/, ''); const b = await scanner.preview(id); if (!b) return reply.code(404).send({ error: 'ไม่พบภาพ' }); return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'no-store').send(b); });
  async function addFromScan(id, extra = {}) {
    const r = await scanner.resolveResult(id); if (!r) throw new CameraError('ไม่พบผลสแกนนี้ (สแกนใหม่อีกครั้ง)', 404);
    const label = `${r.result.ip} ช่อง ${r.result.ch}${r.result.role ? ' (' + (r.result.role === 'main' ? 'Main' : 'Sub') + ')' : ''}`;
    return cameras.create({ name: extra.name || label, rtspUrl: r.url, enabled: true, role: r.result.role || '', group: r.result.role ? r.result.group : null, note: 'เพิ่มจากการสแกนอัตโนมัติ' });
  }
  app.post('/api/cctv/cameras/from-scan', admin, async (req, reply) => { const c = await addFromScan(String(req.body?.id || ''), req.body || {}); reply.code(201); return { camera: toAdmin(c) }; });
  app.post('/api/cctv/cameras/from-scan/bulk', admin, async (req) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 500) : []; const added = []; const skipped = [];
    for (const id of ids) { try { added.push(toAdmin(await addFromScan(id))); } catch (e) { skipped.push({ id, reason: e.message }); } }
    return { added, skipped };
  });

  /* ---------------- ไฟล์หน้าเว็บ + three.js ---------------- */
  const threeDir = path.join(ROOT, 'node_modules', 'three'); const jsmCache = new Map();
  app.get('/vendor/three/examples/jsm/*', async (req, reply) => {   // แก้ "from 'three'" → พาธจริง เพื่อไม่ต้องใช้ import map (เข้ากับ CSP แบบเข้มได้)
    const rel = req.params['*']; if (rel.includes('..') || !rel.endsWith('.js')) return reply.code(404).send();
    if (!jsmCache.has(rel)) { try { jsmCache.set(rel, (await readFile(path.join(threeDir, 'examples', 'jsm', rel), 'utf8')).replace(/from\s+(['"])three\1/g, "from '/vendor/three/build/three.module.js'")); } catch { return reply.code(404).send(); } }
    return reply.header('Content-Type', 'text/javascript; charset=utf-8').header('Cache-Control', 'public, max-age=86400').send(jsmCache.get(rel));
  });
  await app.register(fastifyStatic, { root: path.join(threeDir, 'build'), prefix: '/vendor/three/build/', decorateReply: false, maxAge: '1d' });
  await app.register(fastifyStatic, { root: path.join(ROOT, 'public'), prefix: '/', decorateReply: false, setHeaders: (res) => { res.setHeader('Cache-Control', 'no-cache'); } });
  app.setNotFoundHandler((req, reply) => reply.code(404).send(req.url.startsWith('/api/') ? { error: 'ไม่พบเส้นทาง API' } : 'ไม่พบหน้านี้'));

  let healthTimer = null; let healthBusy = false;
  async function healthCheck() {
    if (healthBusy) return; healthBusy = true;
    try { for (const c of await cameras.list()) { if (!c.enabled) continue; if (streams.stateOf(c.id).state === 'running') continue; try { await streams.getFrame(c.id, 'sub', { timeoutMs: 8000 }); } catch { /* สถานะ error ถูกบันทึกใน session แล้ว */ } } } finally { healthBusy = false; }
  }
  if (cfg.healthIntervalMs > 0) { setTimeout(() => healthCheck().catch(() => {}), 1500).unref(); healthTimer = setInterval(() => healthCheck().catch(() => {}), cfg.healthIntervalMs); healthTimer.unref(); }
  app.addHook('onClose', async () => { clearInterval(healthTimer); streams.stopAll(); scanner.stop(); });
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cfg = loadConfig(); const app = await buildServer({ cfg });
  if (cfg.authMode === 'password' && !cfg.adminPassword) app.log.warn('ยังไม่ได้ตั้ง MAP_ADMIN_PASSWORD — จะเข้าหน้าผู้ดูแลไม่ได้ (หรือใช้ MAP_AUTH_MODE=local เมื่อทดสอบบนเครื่องตัวเอง)');
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => app.close().then(() => process.exit(0)));
  await app.listen({ port: cfg.port, host: cfg.host });
}
