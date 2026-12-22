// งาน ffmpeg ระดับต่ำ: สร้างอาร์กิวเมนต์ตามชนิด URL, ดึงเฟรมเดียว, วิเคราะห์ภาพดำ/เสีย, แปลข้อความ error เป็นภาษาไทย
import { spawn } from 'node:child_process';
import { isDemoUrl, splitUrl } from './rtsp-url.js';

export class FrameError extends Error { constructor(msg, code = 'ERR') { super(msg); this.name = 'FrameError'; this.code = code; } }

/** แปลข้อความ stderr ของ ffmpeg เป็นภาษาไทยที่เข้าใจง่าย */
export function translateFfmpegError(stderr = '') {
  const s = String(stderr);
  const rules = [
    [/401 Unauthorized|Unauthorized|authorization failed|Authentication failed/i, 'รหัสผ่านหรือชื่อผู้ใช้กล้องไม่ถูกต้อง (401 Unauthorized)', 'AUTH'],
    [/403 Forbidden/i, 'กล้องปฏิเสธการเข้าถึง (403 Forbidden)', 'AUTH'],
    [/404 Not Found|Server returned 404|method DESCRIBE failed: 404/i, 'ไม่พบช่องสัญญาณ/พาธนี้บนกล้อง (404 Not Found)', 'NOT_FOUND'],
    [/Connection refused/i, 'กล้องปฏิเสธการเชื่อมต่อ (Connection refused) — ตรวจ IP และพอร์ต', 'REFUSED'],
    [/No route to host|Network is unreachable|Host is unreachable/i, 'เข้าถึงเครือข่ายของกล้องไม่ได้ (No route to host) — ตรวจ IP/สายเครือข่าย', 'UNREACHABLE'],
    [/timed out|Connection timed out|Operation timed out|ETIMEDOUT/i, 'เชื่อมต่อกล้องหมดเวลา (Timeout) — กล้องอาจปิดอยู่หรืออยู่คนละเครือข่าย', 'TIMEOUT'],
    [/Name or service not known|Could not resolve|Temporary failure in name resolution|getaddrinfo/i, 'ไม่รู้จักชื่อโฮสต์ของกล้อง (DNS)', 'DNS'],
    [/Invalid data found when processing input|moov atom not found|Invalid argument/i, 'ข้อมูลภาพจากกล้องไม่ถูกต้อง/ไม่รองรับรูปแบบนี้', 'BAD_DATA'],
    [/Protocol not found|Unsupported protocol/i, 'ffmpeg ไม่รองรับโปรโตคอลนี้', 'PROTOCOL'],
    [/No such file or directory|ENOENT/i, 'ไม่พบโปรแกรม ffmpeg — ติดตั้ง ffmpeg หรือกำหนด FFMPEG_PATH', 'NO_FFMPEG'],
    [/Demo channel not found/i, 'ไม่พบช่องสัญญาณทดสอบนี้ (demo)', 'NOT_FOUND'],
  ];
  for (const [re, msg, code] of rules) if (re.test(s)) return { message: msg, code };
  const last = s.trim().split(/\r?\n/).filter(Boolean).pop() || 'ไม่ทราบสาเหตุ';
  return { message: 'ดึงภาพจากกล้องไม่สำเร็จ: ' + last.slice(0, 160), code: 'ERR' };
}

/** demo://testsrc?ch=2&size=640x360 — ใช้ lavfi ของ ffmpeg สร้างภาพทดสอบ ไม่ต้องมีกล้องจริง */
export function parseDemo(url, cfg) {
  const m = /^demo:\/\/([^?]*)\??(.*)$/i.exec(url); const q = new URLSearchParams(m ? m[2] : ''); const src = (m && m[1]) || 'testsrc';
  const ch = parseInt(q.get('ch') || '1', 10); const max = cfg.demoChannels ?? 4;
  if (!Number.isFinite(ch) || ch < 1 || ch > max) throw new FrameError('ไม่พบช่องสัญญาณทดสอบนี้ (demo)', 'NOT_FOUND');
  return { src, ch, label: q.get('label') || `DEMO CH${ch}` };
}

/** อาร์กิวเมนต์ -i + ตัวกรองภาพตามชนิดแหล่ง ; profile = { width, fps, quality } */
export function buildInput(url, cfg, profile) {
  if (isDemoUrl(url)) {
    const d = parseDemo(url, cfg); const w = Math.max(160, profile.width); const h = Math.round((w * 9) / 16 / 2) * 2; const rate = Math.max(1, profile.fps);
    const gens = ['testsrc2', 'smptebars', 'testsrc', 'rgbtestsrc']; const gen = d.src === 'testsrc' ? gens[(d.ch - 1) % gens.length] : (gens.includes(d.src) ? d.src : 'testsrc2');
    const text = `${d.label.replace(/[^A-Za-z0-9 _.-]/g, '')}  %{localtime\\:%d/%m/%Y %T}`;
    return { pre: ['-re', '-f', 'lavfi'], input: `${gen}=size=${w}x${h}:rate=${rate}`, vf: `drawtext=text='${text}':x=12:y=10:fontsize=${Math.round(h / 16)}:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=6` };
  }
  const p = splitUrl(url); const pre = ['-protocol_whitelist', 'rtsp,rtp,udp,tcp,http,https,tls,crypto'];
  if (p.scheme === 'rtsp:' || p.scheme === 'rtsps:') pre.push('-rtsp_transport', cfg.rtspTransport || 'tcp', '-timeout', String((cfg.connectTimeoutMs || 8000) * 1000));
  else pre.push('-rw_timeout', String((cfg.connectTimeoutMs || 8000) * 1000));
  return { pre, input: url, vf: `scale='min(${profile.width},iw)':-2` };
}

function run(cfg, args, { timeoutMs, stdin } = {}) {
  return new Promise((resolve, reject) => {
    let proc; try { proc = spawn(cfg.ffmpegPath, args, { stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { return reject(new FrameError(translateFfmpegError(e.message).message, 'NO_FFMPEG')); }
    const out = []; let err = ''; let done = false;
    const timer = setTimeout(() => { if (done) return; done = true; proc.kill('SIGKILL'); reject(new FrameError('เชื่อมต่อกล้องหมดเวลา (Timeout) — กล้องอาจปิดอยู่หรืออยู่คนละเครือข่าย', 'TIMEOUT')); }, timeoutMs || 8000);
    proc.stdout.on('data', (d) => out.push(d)); proc.stderr.on('data', (d) => { err += d.toString(); if (err.length > 8000) err = err.slice(-4000); });
    proc.stdin.on('error', () => {}); if (stdin) proc.stdin.end(stdin); else proc.stdin.end();
    proc.on('error', (e) => { if (done) return; done = true; clearTimeout(timer); const t = translateFfmpegError(e.code === 'ENOENT' ? 'ENOENT' : e.message); reject(new FrameError(t.message, t.code)); });
    proc.on('close', (code) => { if (done) return; done = true; clearTimeout(timer); const buf = Buffer.concat(out); if (code === 0 && buf.length) resolve(buf); else { const t = translateFfmpegError(err); reject(new FrameError(t.message, t.code)); } });
  });
}

/** ดึงเฟรมจริงหนึ่งภาพ (JPEG) */
export async function grabFrame(url, cfg, { profile, timeoutMs } = {}) {
  const prof = profile || cfg.subProfile; const inp = buildInput(url, cfg, prof);   // demo ที่ไม่มีช่องจะโยนที่นี่
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', ...inp.pre, '-i', inp.input, '-an', '-frames:v', '1', '-vf', inp.vf, '-q:v', String(prof.quality || 5), '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'];
  return run(cfg, args, { timeoutMs: timeoutMs || (cfg.connectTimeoutMs || 8000) + 4000 });
}

/** วิเคราะห์เฟรม: ถอดรหัส JPEG → เทา 32x18 → ค่าเฉลี่ย/ส่วนเบี่ยงเบน เพื่อตัดภาพดำ/ภาพเสีย */
export async function analyzeJpeg(buf, cfg) {
  if (!Buffer.isBuffer(buf) || buf.length < 200 || buf[0] !== 0xff || buf[1] !== 0xd8) return { ok: false, reason: 'ไฟล์ภาพเสีย', mean: 0, std: 0 };
  let raw; try { raw = await run(cfg, ['-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', 'pipe:0', '-vf', 'scale=32:18', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { timeoutMs: 6000, stdin: buf }); } catch { return { ok: false, reason: 'ถอดรหัสภาพไม่ได้', mean: 0, std: 0 }; }
  let sum = 0; for (const v of raw) sum += v; const mean = sum / raw.length; let sq = 0; for (const v of raw) sq += (v - mean) ** 2; const std = Math.sqrt(sq / raw.length);
  if (mean < 6 && std < 4) return { ok: false, reason: 'ภาพดำสนิท', mean, std };
  if (std < 1.2 && (mean > 250 || mean < 12)) return { ok: false, reason: 'ภาพว่างเปล่า', mean, std };
  return { ok: true, mean: +mean.toFixed(1), std: +std.toFixed(1) };
}
export const jpegSize = (buf) => { for (let i = 2; i + 9 < buf.length;) { if (buf[i] !== 0xff) { i++; continue; } const m = buf[i + 1]; if (m >= 0xc0 && m <= 0xc3) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }; i += 2 + buf.readUInt16BE(i + 2); } return null; };
