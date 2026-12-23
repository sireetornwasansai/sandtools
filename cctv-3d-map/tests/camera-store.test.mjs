import test from 'node:test'; import assert from 'node:assert/strict';
import { createCameraStore, toPublic, toAdmin, CameraError } from '../src/camera-store.js'; import { tmpDir, rmDir } from './helpers.mjs';
test('CRUD, ตรวจ URL ซ้ำ, ปิดรหัสผ่าน, pos3d', async () => {
  const dir = await tmpDir(); try {
    const s = createCameraStore({ dataDir: dir });
    const c = await s.create({ name: 'หน้าประตู', rtspUrl: 'rtsp://admin:secret@10.0.0.5:554/s' });
    assert.ok(!JSON.stringify(toPublic(c)).includes('rtspUrl')); assert.ok(!toAdmin(c).rtspUrl.includes('secret')); assert.ok(toAdmin(c).rtspUrl.includes('****'));
    await assert.rejects(s.create({ name: 'ซ้ำ', rtspUrl: 'rtsp://admin:secret@10.0.0.5:554/s' }), /URL นี้อยู่แล้ว/);
    await assert.rejects(s.create({ name: '', rtspUrl: 'demo://testsrc?ch=1' }), CameraError);
    const u = await s.update(c.id, { name: 'หน้าประตูใหญ่', rtspUrl: toAdmin(c).rtspUrl }); assert.ok(u.rtspUrl.includes('secret'), 'ส่ง **** กลับมาต้องคงรหัสเดิม');
    await assert.rejects(s.create({ name: 'x', rtspUrl: 'rtsp://admin:****@10.9.9.9/s' }), /ปิดบัง/);
    const r = await s.setPlacement(c.id, { x: 1.234, z: -5.678 }); assert.deepEqual((await s.get(c.id)).pos3d, { x: 1.23, z: -5.68 }); assert.ok(r.ids.includes(c.id));
    await assert.rejects(s.setPlacement(c.id, { x: 'a', z: 1 }), CameraError); await assert.rejects(s.setPlacement('nope', { x: 1, z: 1 }), /ไม่พบ/);
    assert.equal(await s.remove([c.id]), 1); assert.equal((await s.list()).length, 0);
  } finally { await rmDir(dir); }
});
test('กล้อง main/sub กลุ่มเดียวกันได้ตำแหน่งเดียวกัน', async () => {
  const dir = await tmpDir(); try {
    const s = createCameraStore({ dataDir: dir });
    const a = await s.create({ name: 'A main', rtspUrl: 'demo://testsrc?ch=1', role: 'main', group: 'g1' }); const b = await s.create({ name: 'A sub', rtspUrl: 'demo://testsrc?ch=2', role: 'sub', group: 'g1' });
    await s.setPlacement(a.id, { x: 3, z: 4 }); assert.deepEqual((await s.get(b.id)).pos3d, { x: 3, z: 4 });
  } finally { await rmDir(dir); }
});
