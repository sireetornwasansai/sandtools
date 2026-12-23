// ตัวช่วยร่วมของทุกหน้า: เรียก API, แสดงข้อความแจ้งเตือน, ล็อกอินผู้ดูแล
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, { method, headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  let data = null; try { data = await res.json(); } catch { /* ไม่ใช่ JSON */ }
  if (!res.ok) { const e = new Error(data?.error || `ผิดพลาด (${res.status})`); e.status = res.status; throw e; }
  return data;
}
export function toast(msg, kind = '') { let w = document.querySelector('.toast-wrap'); if (!w) { w = document.createElement('div'); w.className = 'toast-wrap'; document.body.appendChild(w); } const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; w.appendChild(t); setTimeout(() => t.remove(), kind === 'err' ? 7000 : 3500); }
export function h(tag, attrs = {}, ...kids) { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') el.className = v; else if (k === 'dataset') Object.assign(el.dataset, v); else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v); else if (v === true) el.setAttribute(k, ''); else if (v !== false && v != null) el.setAttribute(k, v); } for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid))); return el; }

/** ตรวจสถานะผู้ดูแล ; ถ้ายังไม่ล็อกอินแสดงกล่องล็อกอินแล้วคืนค่าเมื่อสำเร็จ */
export async function ensureAdmin({ force = true } = {}) {
  const cfg = await api('/api/config'); if (cfg.isAdmin) return cfg; if (!force) return cfg;
  await new Promise((resolve) => {
    const pw = h('input', { type: 'password', placeholder: 'รหัสผ่านผู้ดูแล', autocomplete: 'current-password' }); const err = h('div', { class: 'muted', style: 'color:#fca5a5;min-height:18px;margin-top:6px' });
    const go = async () => { try { await api('/api/auth/login', { method: 'POST', body: { password: pw.value } }); bg.remove(); resolve(); } catch (e) { err.textContent = e.message; pw.select(); } };
    pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    const bg = h('div', { class: 'modal-bg' }, h('div', { class: 'modal', style: 'width:min(380px,94vw)' }, h('h2', {}, '🔐 เข้าสู่ระบบผู้ดูแล'), h('div', { class: 'body' }, h('div', { class: 'muted' }, 'หน้านี้สำหรับผู้ดูแลระบบเท่านั้น'), h('label', { class: 'f' }, 'รหัสผ่าน'), pw, err), h('div', { class: 'foot' }, h('a', { class: 'btn', href: '/' }, 'กลับแผนที่'), h('button', { class: 'btn primary', onclick: go }, 'เข้าสู่ระบบ'))));
    document.body.appendChild(bg); pw.focus();
  });
  return api('/api/config');
}
export const STATUS_TH = { online: 'ออนไลน์', offline: 'ออฟไลน์', unknown: 'ยังไม่ทราบ', disabled: 'ปิดใช้งาน' };
export function navBar(cur, cfg) {
  const link = (href, id, text) => `<a href="${href}" class="${cur === id ? 'cur' : ''}">${text}</a>`;
  return `<nav class="nav row">${link('/', 'map', '🗺️ แผนที่ 3D')}${link('/monitor.html', 'monitor', '📺 จอรวมกล้อง')}${link('/cameras.html', 'cameras', '⚙️ ตั้งค่ากล้อง')}${link('/index.html?edit=1', 'edit', '✏️ แก้ไขผัง')}</nav>`;
}
/** ภาพสด MJPEG ใน <img> พร้อมข้อความเมื่อโหลดไม่ได้ ; คืน { el, stop() } */
export function liveView(camId, { quality = 'sub', className = '' } = {}) {
  const wrap = h('div', { class: 'live ' + className }); const img = h('img', { alt: 'ภาพสด' }); const err = h('div', { class: 'err hide' }); wrap.append(img, err);
  let stopped = false; let retry = 0;
  const start = () => { if (stopped) return; err.classList.add('hide'); img.src = `/api/streams/${encodeURIComponent(camId)}/stream.mjpeg?q=${quality}&_=${Date.now()}`; };
  img.addEventListener('error', async () => { if (stopped) return; try { const r = await fetch(`/api/streams/${encodeURIComponent(camId)}/frame.jpg?q=${quality}`); if (!r.ok) { const d = await r.json().catch(() => ({})); err.textContent = '⚠️ ' + (d.error || 'เปิดภาพสดไม่ได้'); } else err.textContent = '⚠️ สตรีมขาดช่วง กำลังเชื่อมต่อใหม่…'; } catch { err.textContent = '⚠️ เชื่อมต่อเซิร์ฟเวอร์ไม่ได้'; } err.classList.remove('hide'); retry++; setTimeout(start, Math.min(10000, 1500 * retry)); });
  img.addEventListener('load', () => { retry = 0; err.classList.add('hide'); });
  start(); return { el: wrap, stop() { stopped = true; img.removeAttribute('src'); img.src = ''; }, setQuality(q) { quality = q; start(); } };
}
