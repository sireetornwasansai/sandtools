import test from 'node:test'; import assert from 'node:assert/strict';
import { buildServer } from '../server.js'; import { loadConfig } from '../src/config.js'; import { tmpDir, rmDir } from './helpers.mjs';
async function make(env = {}) { const dir = await tmpDir(); const cfg = loadConfig({ DATA_DIR: dir, MAP_ADMIN_PASSWORD: 'pw-test-123', MAP_AUTH_MODE: 'password', CCTV_HEALTH_INTERVAL_MS: '0', ...env }, { useFiles: false }); const app = await buildServer({ cfg }); return { app, dir, done: async () => { await app.close(); await rmDir(dir); } }; }
const JSONH = { 'content-type': 'application/json' };
async function login(app) { const r = await app.inject({ method: 'POST', url: '/api/auth/login', headers: JSONH, payload: { password: 'pw-test-123' } }); assert.equal(r.statusCode, 200); return r.headers['set-cookie'].split(';')[0]; }
test('หน้าผู้ดูแลต้องล็อกอิน, รหัสผิดถูกปฏิเสธ', async () => {
  const t = await make(); try {
    for (const [m, u] of [['GET', '/api/admin/cameras'], ['POST', '/api/admin/cameras'], ['PUT', '/api/layout'], ['PUT', '/api/cameras/x/placement'], ['POST', '/api/cctv/scan'], ['GET', '/api/streams/status']]) assert.equal((await t.app.inject({ method: m, url: u, headers: JSONH, payload: m === 'GET' ? undefined : {} })).statusCode, 401, m + ' ' + u);
    assert.equal((await t.app.inject({ method: 'POST', url: '/api/auth/login', headers: JSONH, payload: { password: 'wrong' } })).statusCode, 401);
  } finally { await t.done(); }
});
test('กล้อง: API สาธารณะไม่เปิดเผย rtspUrl และรหัสผ่านถูกปิดบังฝั่งแอดมิน', async () => {
  const t = await make(); try {
    const ck = await login(t.app); const H = { ...JSONH, cookie: ck };
    const c = (await t.app.inject({ method: 'POST', url: '/api/admin/cameras', headers: H, payload: { name: 'จริง', rtspUrl: 'rtsp://admin:TopSecret@127.0.0.1:1/s' } })).json().camera; assert.ok(c.rtspUrl.includes('****') && !c.rtspUrl.includes('TopSecret'));
    const pub = (await t.app.inject({ method: 'GET', url: '/api/cameras' })).body; assert.ok(!pub.includes('TopSecret') && !pub.includes('rtspUrl') && !pub.includes('127.0.0.1'));
    assert.ok(!(await t.app.inject({ method: 'GET', url: '/api/admin/cameras', headers: { cookie: ck } })).body.includes('TopSecret'));
    const test = (await t.app.inject({ method: 'POST', url: `/api/admin/cameras/${c.id}/test`, headers: H, payload: {} })).json(); assert.equal(test.ok, false); assert.ok(!JSON.stringify(test).includes('TopSecret'));
    assert.equal((await t.app.inject({ method: 'POST', url: '/api/admin/cameras', headers: { cookie: ck, 'content-type': 'text/plain' }, payload: 'x' })).statusCode, 415);
  } finally { await t.done(); }
});
test('ตั้งจุดวางกล้อง + สตรีม demo (frame.jpg เป็น JPEG จริง)', async () => {
  const t = await make({ MAP_AUTH_MODE: 'local' }); try {
    const c = (await t.app.inject({ method: 'POST', url: '/api/admin/cameras', headers: JSONH, remoteAddress: '127.0.0.1', payload: { name: 'ทดสอบ', rtspUrl: 'demo://testsrc?ch=1' } })).json().camera;
    const pl = await t.app.inject({ method: 'PUT', url: `/api/cameras/${c.id}/placement`, headers: JSONH, payload: { pos3d: { x: 10.126, z: -4 } } }); assert.equal(pl.statusCode, 200);
    assert.deepEqual((await t.app.inject({ method: 'GET', url: '/api/cameras' })).json().cameras[0].pos3d, { x: 10.13, z: -4 });
    assert.equal((await t.app.inject({ method: 'PUT', url: `/api/cameras/${c.id}/placement`, headers: JSONH, payload: { pos3d: { x: 'a' } } })).statusCode, 400);
    const f = await t.app.inject({ method: 'GET', url: `/api/streams/${c.id}/frame.jpg` }); assert.equal(f.statusCode, 200); assert.equal(f.rawPayload[0], 0xff); assert.equal(f.rawPayload[1], 0xd8);
    assert.equal((await t.app.inject({ method: 'GET', url: '/api/streams/nope/frame.jpg' })).statusCode, 404);
  } finally { await t.done(); }
});
test('ผัง: บันทึก/ประวัติ/รีเซ็ต ผ่าน API', async () => {
  const t = await make(); try {
    const ck = await login(t.app); const H = { ...JSONH, cookie: ck }; const lay = (await t.app.inject({ method: 'GET', url: '/api/layout' })).json().layout; lay.buildings[0].h += 4;
    assert.equal((await t.app.inject({ method: 'PUT', url: '/api/layout', headers: H, payload: { layout: lay } })).statusCode, 200);
    assert.equal((await t.app.inject({ method: 'GET', url: '/api/layout' })).json().layout.buildings[0].h, lay.buildings[0].h);
    assert.equal((await t.app.inject({ method: 'POST', url: '/api/layout/reset', headers: H, payload: {} })).statusCode, 200);
  } finally { await t.done(); }
});
