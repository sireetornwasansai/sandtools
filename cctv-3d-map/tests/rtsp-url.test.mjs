import test from 'node:test'; import assert from 'node:assert/strict';
import { normalizeCameraUrl, maskUrl, restoreMaskedPassword, withCredential, isDemoUrl, MASK } from '../src/rtsp-url.js';
test('รหัสผ่านที่มี @ # = ถูกเข้ารหัสและไม่เข้ารหัสซ้ำ', () => { assert.equal(normalizeCameraUrl('rtsp://admin:p@ss=w#rd%41@10.0.0.5:554/s'), 'rtsp://admin:p%40ss%3Dw%23rd%41@10.0.0.5:554/s'); });
test('maskUrl ปิดรหัสผ่านเสมอ', () => { const m = maskUrl('rtsp://admin:secret@10.0.0.5/s'); assert.ok(m.includes(MASK)); assert.ok(!m.includes('secret')); });
test('restoreMaskedPassword คืนรหัสเดิมเมื่อผู้ใช้ไม่แก้', () => { assert.ok(restoreMaskedPassword('rtsp://admin:****@10.0.0.5/s', 'rtsp://admin:secret@10.0.0.5/s').includes('secret')); });
test('withCredential/demo', () => { assert.ok(withCredential('rtsp://10.0.0.5/s', 'u:p').includes('u:p@')); assert.ok(isDemoUrl('demo://testsrc?ch=1')); assert.throws(() => normalizeCameraUrl('ftp://x/y')); });
