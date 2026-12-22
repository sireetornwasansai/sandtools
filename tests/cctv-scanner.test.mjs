import test from 'node:test'; import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import path from 'node:path';
import { expandChannels, parseIps, groupOf, Scanner } from '../src/cctv-scanner.js'; import { loadConfig } from '../src/config.js'; import { tmpDir, rmDir } from './helpers.mjs';
test('expandChannels / groupOf / parseIps', () => {
  assert.deepEqual(expandChannels(['1', '2']).map((c) => c.ch), ['1', '2']); assert.equal(expandChannels(['x02'], { maxWildcard: 5 }).length, 5);
  assert.equal(groupOf('1.1.1.1', '101').group, groupOf('1.1.1.1', '102').group); assert.equal(groupOf('1.1.1.1', '101').role, 'main'); assert.equal(groupOf('1.1.1.1', '102').role, 'sub'); assert.deepEqual(parseIps('1.1.1.1, 2.2.2.2'), ['1.1.1.1', '2.2.2.2']);
});
test('สแกน demo:// พบช่องจริง, หยุดเมื่อไม่พบติดกัน, ผลไม่มีรหัสผ่าน', async () => {
  const dir = await tmpDir(); try {
    const cfg = loadConfig({ CCTV_DEMO_CHANNELS: '3', CCTV_SCAN_CREDENTIALS: '' }, { useFiles: false }); const sc = new Scanner({ cfg, dataDir: dir });
    await sc.start({ ips: 'demo', channels: '1,2,3,4,5,6', template: 'demo://testsrc?ch={ch}', stopAfterMiss: 2 });
    for (let i = 0; i < 100 && sc.running; i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(sc.running, false); assert.equal(sc.results.length, 3);
    const saved = await readFile(path.join(dir, 'scan-results.json'), 'utf8'); assert.ok(!/password|:\w+@/.test(saved));
    await assert.rejects(sc.start({ ips: '', channels: '1' }), /IP/);
  } finally { await rmDir(dir); }
});
