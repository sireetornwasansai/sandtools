// จอรวมกล้อง: ตารางแบ่งหน้า ใช้ frame.jpg (sub) รีเฟรชเป็นระยะ, คลิกเพื่อดูสด MJPEG, ปุ่มตั้งจุดวางบนแผนที่ 3D
import { api, h, toast, navBar, liveView, STATUS_TH, ensureAdmin } from '/common.js';
import { openPlacement } from '/camera-placement.js';
const $ = (s) => document.querySelector(s);
const st = { cams: [], page: 0, per: 20, q: '', flt: 'all', cfg: null };
let timer = null;

async function boot() {
  st.cfg = await api('/api/config'); $('#navSlot').innerHTML = navBar('monitor', st.cfg);
  $('#q').oninput = (e) => { st.q = e.target.value.toLowerCase(); st.page = 0; render(); };
  $('#flt').onchange = (e) => { st.flt = e.target.value; st.page = 0; render(); };
  $('#per').onchange = (e) => { st.per = +e.target.value; st.page = 0; render(); };
  $('#prev').onclick = () => { st.page--; render(); }; $('#next').onclick = () => { st.page++; render(); };
  await load(); setInterval(load, 8000);
  const want = new URLSearchParams(location.search).get('cam'); if (want) { const c = st.cams.find((x) => x.id === want); if (c) openBig(c); }
}
async function load() { try { st.cams = (await api('/api/cameras')).cameras; } catch (e) { toast(e.message, 'err'); return; } if (!document.querySelector('.modal-bg')) render(true); }
const FLT = { all: () => true, online: (c) => c.status === 'online', offline: (c) => c.status === 'offline', nopin: (c) => !c.pos3d };
function render(soft) {
  const list = st.cams.filter((c) => FLT[st.flt](c) && (!st.q || c.name.toLowerCase().includes(st.q)));
  const pages = Math.max(1, Math.ceil(list.length / st.per)); st.page = Math.min(Math.max(0, st.page), pages - 1);
  const slice = list.slice(st.page * st.per, st.page * st.per + st.per);
  $('#pageInfo').textContent = `หน้า ${st.page + 1}/${pages} · ${list.length} กล้อง`; $('#prev').disabled = st.page === 0; $('#next').disabled = st.page >= pages - 1;
  const g = $('#grid'); clearInterval(timer);
  const sig = slice.map((c) => c.id + c.status + (c.pos3d ? 1 : 0)).join('|');
  if (soft && g.dataset.sig === sig) return; g.dataset.sig = sig; g.innerHTML = '';
  if (!slice.length) { g.append(h('div', { class: 'empty' }, st.cams.length ? 'ไม่พบกล้องตามตัวกรอง' : 'ยังไม่มีกล้อง — ไปที่ “ตั้งค่ากล้อง” เพื่อเพิ่ม/สแกน (ทดสอบได้ด้วย demo://testsrc?ch=1)')); return; }
  const imgs = [];
  for (const c of slice) {
    const img = h('img', { alt: c.name, loading: 'lazy' }); const off = h('div', { class: 'off' }, c.enabled ? 'กำลังเชื่อมต่อ…' : 'ปิดใช้งาน'); if (c.enabled) imgs.push({ img, off, c });
    g.append(h('div', { class: 'mc' }, h('div', { class: 'vid', onclick: () => openBig(c) }, img, off),
      h('div', { class: 'info' }, h('span', { class: 'dot ' + c.status }), h('b', { title: c.name }, c.name), c.pos3d ? h('span', { class: 'badge pinned' }, '📍') : h('span', { class: 'badge nopin' }, 'ไม่มีหมุด')),
      h('div', { class: 'acts' }, h('button', { class: 'btn small', onclick: () => place(c) }, '📍 ตั้งจุดวางบนแผนที่ 3D'), h('a', { class: 'btn small', href: `/?cam=${encodeURIComponent(c.id)}`, style: 'flex:0' }, '🗺️'))));
  }
  const tick = () => imgs.forEach(({ img, off, c }) => { const u = `/api/streams/${encodeURIComponent(c.id)}/frame.jpg?q=sub&_=${Date.now()}`; const p = new Image(); p.onload = () => { img.src = u; off.classList.add('hide'); }; p.onerror = () => { off.classList.remove('hide'); off.textContent = 'ไม่มีสัญญาณภาพ'; }; p.src = u; });
  tick(); timer = setInterval(tick, 2500);
}
async function place(c) { try { await ensureAdmin(); } catch { return; } openPlacement(c, { onSaved: load }); }
function openBig(c) {
  let live = liveView(c.id, { quality: 'main' }); const bg = h('div', { class: 'modal-bg' });
  const close = () => { live.stop(); bg.remove(); document.removeEventListener('keydown', k); }; const k = (e) => e.key === 'Escape' && close();
  bg.append(h('div', { class: 'modal big' }, h('h2', {}, `${c.name} `, h('span', { class: 'badge ' + c.status, style: 'margin-left:8px' }, STATUS_TH[c.status] || c.status), h('span', { style: 'flex:1' }), h('button', { class: 'btn small', onclick: () => { live.setQuality('sub'); } }, 'Sub'), ' ', h('button', { class: 'btn small', onclick: () => live.setQuality('main') }, 'Main'), ' ', h('button', { class: 'btn small', onclick: () => { close(); place(c); } }, '📍 ตั้งจุดวาง'), ' ', h('button', { class: 'btn small', onclick: close }, '✕')), h('div', { class: 'body' }, live.el)));
  bg.addEventListener('click', (e) => e.target === bg && close()); document.addEventListener('keydown', k); document.body.append(bg);
}
boot().catch((e) => toast(e.message, 'err'));
