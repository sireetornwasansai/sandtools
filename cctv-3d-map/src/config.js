// โหลดค่าตั้งจาก config.env / .env (ตัวแปรสภาพแวดล้อมของระบบมีลำดับสูงสุด)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function parseEnvFile(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('='); if (i < 1) continue;
    const key = line.slice(0, i).trim(); let val = line.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    else val = val.replace(/\s+#.*$/, '');
    out[key] = val;
  }
  return out;
}

const int = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };
const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

/** env = ตัวแปรเพิ่มเติม (ใช้ในการทดสอบ) ; ไฟล์ config.env/.env ถูกอ่านเฉพาะเมื่อ useFiles=true */
export function loadConfig(env = process.env, { useFiles = true, rootDir = ROOT } = {}) {
  let fileVars = {};
  if (useFiles) for (const f of ['.env', 'config.env']) { try { fileVars = { ...fileVars, ...parseEnvFile(readFileSync(path.join(rootDir, f), 'utf8')) }; } catch { /* ไม่มีไฟล์ */ } }
  const e = { ...fileVars, ...env };
  return {
    rootDir,
    port: int(e.PORT, 3000), host: e.HOST || '0.0.0.0',
    dataDir: path.resolve(rootDir, e.DATA_DIR || 'data'),
    siteName: e.SITE_NAME || 'โรงพยาบาลสันทราย',
    authMode: e.MAP_AUTH_MODE === 'local' ? 'local' : 'password',   // local = ข้ามล็อกอินเฉพาะ localhost
    adminPassword: e.MAP_ADMIN_PASSWORD || '',
    sessionSecret: e.MAP_SESSION_SECRET || '',
    sessionHours: int(e.MAP_SESSION_HOURS, 12),
    cookieSecure: e.MAP_COOKIE_SECURE === 'true',
    streamsRequireLogin: e.MAP_STREAMS_REQUIRE_LOGIN === 'true',
    ffmpegPath: e.FFMPEG_PATH || 'ffmpeg',
    idleStopMs: int(e.CCTV_IDLE_STOP_MS, 60000),
    healthIntervalMs: int(e.CCTV_HEALTH_INTERVAL_MS, 60000),
    subProfile: { width: int(e.CCTV_SUB_WIDTH, 640), fps: int(e.CCTV_SUB_FPS, 5), quality: int(e.CCTV_SUB_QUALITY, 7) },
    mainProfile: { width: int(e.CCTV_MAIN_WIDTH, 1280), fps: int(e.CCTV_MAIN_FPS, 10), quality: int(e.CCTV_MAIN_QUALITY, 4) },
    rtspTransport: e.CCTV_RTSP_TRANSPORT || 'tcp',
    connectTimeoutMs: int(e.CCTV_CONNECT_TIMEOUT_MS, 8000),
    scan: {
      ips: list(e.CCTV_SCAN_IPS), template: e.CCTV_RTSP_TEMPLATE || 'rtsp://admin:pass@{ip}:554/Streaming/Channels/{ch}',
      channels: list(e.CCTV_SCAN_CHANNELS || 'x02,x01'), stopAfterMiss: int(e.CCTV_SCAN_STOP_AFTER_MISS, 3),
      credentials: list(e.CCTV_CREDENTIALS), concurrency: int(e.CCTV_SCAN_CONCURRENCY, 4), timeoutMs: int(e.CCTV_SCAN_TIMEOUT_MS, 6000), maxWildcard: int(e.CCTV_SCAN_MAX_WILDCARD, 16),
    },
    demoChannels: int(e.CCTV_DEMO_CHANNELS, 4),
  };
}
