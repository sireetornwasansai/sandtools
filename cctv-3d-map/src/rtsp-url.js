// จัดการ URL กล้อง: ทำให้เป็นรูปแบบมาตรฐาน (encode อักขระพิเศษในรหัสผ่านโดยไม่ encode ซ้ำ) และ mask รหัสผ่าน
const SCHEMES = new Set(['rtsp:', 'rtsps:', 'http:', 'https:', 'demo:']);
export const MASK = '****';

/** encode เฉพาะอักขระที่ยังไม่ถูก encode — "%41" คงเดิม, "%" เดี่ยว → "%25", "=" "@" "#" ":" "/" "?" ถูก encode */
export function encodeUserPart(s) {
  return String(s).replace(/%(?![0-9a-fA-F]{2})|[^A-Za-z0-9\-._~!$&'()*+,;%]/g, (c) => { const bytes = Buffer.from(c, 'utf8'); return [...bytes].map((b) => '%' + b.toString(16).toUpperCase().padStart(2, '0')).join(''); });
}

/** แยก URL เป็นส่วนๆ แบบที่ทนรหัสผ่านที่มี @ # = : ได้ (new URL() ทนไม่ได้) — userinfo = ทุกอย่างก่อน "@" ตัวสุดท้ายของ authority */
export function splitUrl(raw) {
  const s = String(raw || '').trim(); const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/(.*)$/s.exec(s); if (!m) return null;
  const scheme = m[1].toLowerCase() + ':'; const rest = m[2];
  // authority จบที่ "/" แรกหลัง "@" ตัวสุดท้ายที่อยู่ก่อน path จริง: หา path จากตำแหน่ง "/" แรกที่อยู่หลัง "@" ตัวสุดท้าย (ถ้ามี @)
  const lastAt = rest.lastIndexOf('@'); const slashAfter = (from) => { const i = rest.indexOf('/', from); return i < 0 ? rest.length : i; };
  let userinfo = ''; let hostAndPath = rest;
  if (lastAt >= 0) {
    // "@" ที่อยู่ใน path (เช่น /stream@2) ไม่ใช่ userinfo: ถ้ามี "/" ก่อน "@" ตัวสุดท้าย และ "/" นั้นอยู่หลัง ":" แรก ให้ถือว่าเป็น path เมื่อไม่มีรูปแบบ user:pass ก่อนหน้า
    const firstSlash = rest.indexOf('/'); const inPath = firstSlash >= 0 && firstSlash < lastAt && !/^[^/]*:[^/]*$/.test(rest.slice(0, firstSlash)) ? true : false;
    if (!inPath) { userinfo = rest.slice(0, lastAt); hostAndPath = rest.slice(lastAt + 1); }
  }
  const end = slashAfter(0); void end;
  const pi = (() => { const a = hostAndPath.search(/[/?#]/); return a < 0 ? hostAndPath.length : a; })();
  const hostport = hostAndPath.slice(0, pi); const tail = hostAndPath.slice(pi);
  let user = ''; let pass; if (userinfo) { const ci = userinfo.indexOf(':'); if (ci >= 0) { user = userinfo.slice(0, ci); pass = userinfo.slice(ci + 1); } else user = userinfo; }
  return { scheme, user, pass, hostport, tail };
}
export function joinUrl(p) {
  const ui = p.user || p.pass !== undefined ? `${encodeUserPart(p.user)}${p.pass !== undefined ? ':' + encodeUserPart(p.pass) : ''}@` : '';
  return `${p.scheme}//${ui}${p.hostport}${p.tail}`;
}

/** ตรวจ + ทำให้เป็นมาตรฐาน ; โยน Error ภาษาไทยถ้าไม่ถูกต้อง */
export function normalizeCameraUrl(raw) {
  const p = splitUrl(raw); if (!p) throw new Error('URL กล้องไม่ถูกต้อง (ตัวอย่าง rtsp://user:pass@192.168.1.10:554/stream หรือ demo://testsrc)');
  if (!SCHEMES.has(p.scheme)) throw new Error(`ไม่รองรับโปรโตคอล ${p.scheme} (รองรับ rtsp, rtsps, http, https, demo)`);
  if (!p.hostport) throw new Error('URL กล้องไม่มีชื่อโฮสต์');
  if (/[\s\x00-\x1f]/.test(p.hostport + p.tail)) throw new Error('URL กล้องมีอักขระที่ไม่อนุญาต');
  if (p.scheme !== 'demo:' && /^[-]/.test(p.hostport)) throw new Error('URL กล้องไม่ถูกต้อง');
  return joinUrl(p);
}
/** ปิดบังรหัสผ่านเสมอ (และ username ถูกคงไว้) — ใช้กับทุก API ที่ส่งออกไปนอกเซิร์ฟเวอร์ */
export function maskUrl(raw) {
  const p = splitUrl(raw); if (!p) return String(raw ?? '').replace(/:\/\/[^/@]*@/, `://${MASK}@`);
  if (p.pass !== undefined) p.pass = MASK; return joinUrl({ ...p, user: decodeSafe(p.user), pass: p.pass === undefined ? undefined : MASK }).replace(encodeUserPart(MASK), MASK);
}
const decodeSafe = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
export const hasMaskedPassword = (raw) => { const p = splitUrl(raw); return !!p && p.pass === MASK; };
/** แทนรหัสผ่านที่ถูก mask ด้วยรหัสผ่านจริงของ URL เดิม (ใช้ตอนแก้ไขกล้องจากหน้า admin) */
export function restoreMaskedPassword(newUrl, oldUrl) { const n = splitUrl(newUrl); const o = splitUrl(oldUrl); if (n && o && n.pass === MASK && o.pass !== undefined) return joinUrl({ ...n, pass: o.pass }); return newUrl; }
export const isDemoUrl = (u) => /^demo:\/\//i.test(u);
/** แทน userinfo ของ URL ด้วย "user:pass" ที่ให้มา (ใช้กับ CCTV_CREDENTIALS) */
export function withCredential(url, cred) { const p = splitUrl(url); if (!p) return url; const ci = cred.indexOf(':'); p.user = ci < 0 ? cred : cred.slice(0, ci); p.pass = ci < 0 ? undefined : cred.slice(ci + 1); return joinUrl({ ...p, user: p.user, pass: p.pass }); }
