// หน้าตั้งค่ากล้อง (ผู้ดูแล): สถิติ/กรอง, เพิ่ม-แก้ไข-ลบ-ทดสอบ, สแกนหากล้องอัตโนมัติ (SSE) + เพิ่มแบบ Bulk
import { api, esc, h, toast, ensureAdmin, navBar, STATUS_TH } from '/common.js';
import { openPlacement } from '/camera-placement.js';
const $ = (s) => document.querySelector(s);
const st = { cams: [], filter: 'all', q: '', sel: new Set(), scan: { results: [], sel: new Set() } };

async function boot() {
  const cfg = await ensureAdmin(); $('#navSlot').innerHTML = navBar('cameras', cfg);
  $('#btnLogout').onclick = async () => { await api('/api/auth/logout', { method: 'POST', body: {} }); location.href = '/'; };
  document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => { document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b)); $('#tabList').classList.toggle('hide', b.dataset.t !== 'list'); $('#tabScan').classList.toggle('hide', b.dataset.t !== 'scan'); }; });
  $('#q').oninput = (e) => { st.q = e.target.value.toLowerCase(); renderList(); }; $('#btnAdd').onclick = () => editCamera(null); $('#btnBulkDel').onclick = bulkDelete;
  $('#chkAll').onchange = (e) => { const vis = visible(); if (e.target.checked) vis.forEach((c) => st.sel.add(c.id)); else st.sel.clear(); renderList(); };
  initScan(); await load(); setInterval(load, 10000);
}
async function load() { try { st.cams = (await api('/api/admin/cameras')).cameras; renderStats(); renderList(); } catch (e) { toast(e.message, 'err'); } }
const FILTERS = [['all', 'ทั้งหมด', () => true], ['online', 'ออนไลน์', (c) => c.status === 'online'], ['offline', 'ออฟไลน์', (c) => c.status === 'offline'], ['disabled', 'ปิดใช้งาน', (c) => !c.enabled], ['nopin', 'ยังไม่ระบุจุดวาง', (c) => !c.pos3d]];
function renderStats() { $('#stats').innerHTML = ''; for (const [k, t, f] of FILTERS) $('#stats').append(h('button', { class: 'stat' + (st.filter === k ? ' on' : ''), onclick: () => { st.filter = k; renderStats(); renderList(); } }, h('b', {}, st.cams.filter(f).length), h('span', {}, t))); }
const visible = () => { const f = FILTERS.find((x) => x[0] === st.filter)[2]; return st.cams.filter((c) => f(c) && (!st.q || (c.name + c.rtspUrl).toLowerCase().includes(st.q))); };
function renderList() {
  const tb = $('#tbl tbody'); tb.innerHTML = ''; const list = visible();
  if (!list.length) tb.append(h('tr', {}, h('td', { colspan: 6, class: 'muted', style: 'text-align:center;padding:30px' }, st.cams.length ? 'ไม่พบกล้องตามตัวกรอง' : 'ยังไม่มีกล้อง — กด “＋ เพิ่มกล้อง” หรือใช้แท็บสแกน (ทดสอบได้ด้วย demo://testsrc)')));
  for (const c of list) {
    const chk = h('input', { type: 'checkbox', checked: st.sel.has(c.id), onchange: (e) => { e.target.checked ? st.sel.add(c.id) : st.sel.delete(c.id); $('#btnBulkDel').disabled = !st.sel.size; } });
    tb.append(h('tr', {}, h('td', {}, chk), h('td', {}, h('b', {}, c.name), c.role ? h('span', { class: 'badge', style: 'margin-left:6px' }, c.role === 'main' ? 'Main' : 'Sub') : null, c.note ? h('div', { class: 'muted', style: 'font-size:12px' }, c.note) : null), h('td', { class: 'url', title: c.rtspUrl }, c.rtspUrl), h('td', {}, h('span', { class: 'badge ' + c.status }, STATUS_TH[c.status] || c.status)), h('td', {}, c.pos3d ? h('span', { class: 'badge pinned' }, `📍 x ${c.pos3d.x}, z ${c.pos3d.z}`) : h('span', { class: 'badge nopin' }, 'ยังไม่ปักหมุด')),
      h('td', { style: 'white-space:nowrap' }, h('button', { class: 'btn small', onclick: () => testCam(c) }, 'ทดสอบ'), ' ', h('button', { class: 'btn small', onclick: () => openPlacement(c, { onSaved: load }) }, '📍 จุดวาง'), ' ', h('button', { class: 'btn small', onclick: () => editCamera(c) }, 'แก้ไข'), ' ', h('button', { class: 'btn small danger', onclick: () => delCam(c) }, 'ลบ'))));
  }
  $('#btnBulkDel').disabled = !st.sel.size;
}
async function testCam(c) { toast(`กำลังทดสอบ ${c.name}…`); const r = await api(`/api/admin/cameras/${c.id}/test`, { method: 'POST', body: {} }); toast(r.ok ? `✔ ${c.name}: ดึงภาพได้ (${r.width}×${r.height}, ${r.ms} ms)` : `✖ ${c.name}: ${r.error}`, r.ok ? 'ok' : 'err'); }
async function delCam(c) { if (!confirm(`ลบกล้อง "${c.name}" ?`)) return; try { await api(`/api/admin/cameras/${c.id}`, { method: 'DELETE' }); st.sel.delete(c.id); toast('ลบแล้ว', 'ok'); load(); } catch (e) { toast(e.message, 'err'); } }
async function bulkDelete() { const ids = [...st.sel]; if (!ids.length || !confirm(`ลบกล้องที่เลือก ${ids.length} ตัว ?`)) return; try { const r = await api('/api/admin/cameras/bulk-delete', { method: 'POST', body: { ids } }); st.sel.clear(); toast(`ลบแล้ว ${r.deleted} ตัว`, 'ok'); load(); } catch (e) { toast(e.message, 'err'); } }

function editCamera(c) {
  const f = { name: h('input', { type: 'text', value: c?.name || '', maxlength: 80 }), url: h('input', { type: 'text', value: c?.rtspUrl || '', placeholder: 'rtsp://user:pass@192.168.1.10:554/Streaming/Channels/102  หรือ  demo://testsrc?ch=1', autocomplete: 'off', spellcheck: 'false' }), note: h('input', { type: 'text', value: c?.note || '', maxlength: 300 }), en: h('input', { type: 'checkbox', checked: c ? c.enabled : true, style: 'width:auto' }), role: h('select', {}, ...[['', 'ไม่ระบุ'], ['sub', 'Sub-stream (เบา)'], ['main', 'Main-stream (ชัด)']].map(([v, t]) => h('option', { value: v, selected: (c?.role || '') === v }, t))) };
  const res = h('div', { class: 'muted', style: 'min-height:20px;margin-top:6px' });
  const bg = h('div', { class: 'modal-bg' }); const close = () => bg.remove();
  const payload = () => ({ name: f.name.value, rtspUrl: f.url.value.trim(), note: f.note.value, enabled: f.en.checked, role: f.role.value });
  bg.append(h('div', { class: 'modal', style: 'width:min(560px,96vw)' }, h('h2', {}, c ? 'แก้ไขกล้อง' : 'เพิ่มกล้อง'), h('div', { class: 'body' }, h('label', { class: 'f' }, 'ชื่อกล้อง'), f.name, h('label', { class: 'f' }, 'URL กล้อง (รหัสผ่านที่มี @ # = ใส่ได้เลย ระบบจัดการให้)'), f.url, c ? h('div', { class: 'muted', style: 'font-size:12px;margin-top:3px' }, 'รหัสผ่านแสดงเป็น **** — คงไว้เพื่อใช้รหัสเดิม หรือพิมพ์ใหม่เพื่อเปลี่ยน') : null, h('div', { class: 'row', style: 'margin-top:8px' }, h('div', { style: 'flex:1' }, h('label', { class: 'f' }, 'ชนิดสตรีม'), f.role), h('label', { class: 'row', style: 'margin-top:20px' }, f.en, 'เปิดใช้งาน')), h('label', { class: 'f' }, 'หมายเหตุ'), f.note, res),
    h('div', { class: 'foot' }, h('button', { class: 'btn', onclick: async () => { res.textContent = 'กำลังทดสอบ…'; res.style.color = ''; try { const r = await api('/api/admin/cameras/test', { method: 'POST', body: { rtspUrl: f.url.value, id: c?.id } }); res.textContent = r.ok ? `✔ ดึงภาพได้ (${r.width}×${r.height}, ${r.ms} ms)` : '✖ ' + r.error; res.style.color = r.ok ? '#86efac' : '#fca5a5'; } catch (e) { res.textContent = e.message; res.style.color = '#fca5a5'; } } }, 'ทดสอบ URL'), h('button', { class: 'btn', onclick: close }, 'ยกเลิก'), h('button', { class: 'btn primary', onclick: async () => { try { if (c) await api(`/api/admin/cameras/${c.id}`, { method: 'PUT', body: payload() }); else await api('/api/admin/cameras', { method: 'POST', body: payload() }); toast('บันทึกแล้ว', 'ok'); close(); load(); } catch (e) { res.textContent = e.message; res.style.color = '#fca5a5'; } } }, 'บันทึก'))));
  document.body.append(bg); f.name.focus();
}

/* ---------------- สแกน ---------------- */
function initScan() {
  $('#btnDemoFill').onclick = () => { $('#scIps').value = 'demo'; $('#scTpl').value = 'demo://testsrc?ch={ch}'; $('#scCh').value = '1,2,3,4,5'; $('#scMiss').value = 3; };
  $('#btnScan').onclick = startScan; $('#btnScanStop').onclick = () => api('/api/cctv/scan/stop', { method: 'POST', body: {} }); $('#btnAddSel').onclick = addSelected;
  api('/api/cctv/scan/last').then((d) => { for (const r of d.results || []) addResult(r); showState(d.state); }).catch(() => {});
  const es = new EventSource('/api/cctv/scan/events');
  es.addEventListener('result', (e) => addResult(JSON.parse(e.data))); for (const t of ['hello', 'start', 'progress', 'done']) es.addEventListener(t, (e) => { const d = JSON.parse(e.data); showState(d.state); if (t === 'done') toast(`สแกนเสร็จ — พบ ${d.count} ช่อง`, 'ok'); });
}
function showState(s) { if (!s) return; $('#btnScan').disabled = s.running; $('#btnScanStop').disabled = !s.running; $('#scBar').style.width = s.total ? Math.round((s.done / s.total) * 100) + '%' : '0'; $('#scState').textContent = s.running ? `กำลังสแกน… ${s.done}/${s.total} · พบ ${s.found}${s.current ? ' · ' + s.current : ''}` : s.finishedAt ? `เสร็จสิ้น · พบ ${s.found} ช่อง${s.error ? ' · ' + s.error : ''}` : ''; }
async function startScan() { st.scan.results = []; st.scan.sel.clear(); renderScan(); try { await api('/api/cctv/scan', { method: 'POST', body: { ips: $('#scIps').value, channels: $('#scCh').value, template: $('#scTpl').value || undefined, stopAfterMiss: parseInt($('#scMiss').value, 10) || 3 } }); } catch (e) { toast(e.message, 'err'); } }
function addResult(r) { if (st.scan.results.some((x) => x.id === r.id)) return; st.scan.results.push(r); renderScan(); }
function renderScan() {
  const g = $('#scGrid'); g.innerHTML = ''; $('#scCount').textContent = st.scan.results.length ? `พบ ${st.scan.results.length} ช่อง` : 'ยังไม่มีผลสแกน';
  const have = new Set(st.cams.map((c) => c.name));
  for (const r of st.scan.results) { const label = `${r.ip} ช่อง ${r.ch}${r.role ? ' (' + (r.role === 'main' ? 'Main' : 'Sub') + ')' : ''}`; const chk = h('input', { type: 'checkbox', checked: st.scan.sel.has(r.id), onchange: (e) => { e.target.checked ? st.scan.sel.add(r.id) : st.scan.sel.delete(r.id); $('#btnAddSel').disabled = !st.scan.sel.size; } });
    g.append(h('div', { class: 'sc' + (st.scan.sel.has(r.id) ? ' sel' : '') }, h('img', { src: r.preview, alt: label, loading: 'lazy' }), h('div', { class: 'in' }, h('label', {}, chk, h('b', {}, label)), h('div', { class: 'muted', style: 'font-size:12px' }, `${r.width || '?'}×${r.height || '?'} · ${r.maskedUrl}`), have.has(label) ? h('span', { class: 'badge' }, 'เพิ่มแล้ว') : null))); }
  $('#btnAddSel').disabled = !st.scan.sel.size;
}
async function addSelected() { const ids = [...st.scan.sel]; try { const r = await api('/api/cctv/cameras/from-scan/bulk', { method: 'POST', body: { ids } }); toast(`เพิ่มแล้ว ${r.added.length} ตัว${r.skipped.length ? ` · ข้าม ${r.skipped.length} (${r.skipped[0].reason})` : ''}`, r.added.length ? 'ok' : 'err'); st.scan.sel.clear(); await load(); renderScan(); } catch (e) { toast(e.message, 'err'); } }
boot().catch((e) => toast(e.message, 'err'));
