// หน้าหลัก: แผนที่ 3D เต็มจอ + แผงรายการอาคาร/กล้อง + ดูภาพสดจากหมุดกล้อง (+ โหมดแก้ไขผังเมื่อ ?edit=1)
import { createMap3D } from '/map3d.js';
import { api, esc, h, toast, ensureAdmin, navBar, liveView, STATUS_TH } from '/common.js';

const $ = (s) => document.querySelector(s);
const state = { layout: null, cameras: [], selectedB: null, selectedC: null, live: null, tab: 'b', q: '' };
let map; let editor = null;
const isEdit = new URLSearchParams(location.search).get('edit') === '1';

async function boot() {
  const [cfg, lay, cams] = await Promise.all([api('/api/config'), api('/api/layout'), api('/api/cameras')]);
  document.title = `แผนที่ 3 มิติ ${cfg.siteName}`; $('#siteTitle').textContent = '🏥 ' + cfg.siteName; $('#navSlot').innerHTML = navBar(isEdit ? 'edit' : 'map', cfg);
  state.layout = lay.layout; state.cameras = cams.cameras;
  map = createMap3D($('#stage'), { layout: state.layout, cameras: state.cameras, onClick: onMapClick, onHover: null });
  window.__map = map;   // ใช้ตรวจสอบ/ดีบัก
  renderPanel(); bindUi();
  setInterval(refreshCameras, 8000);
  if (isEdit) { try { await ensureAdmin(); $('#modeBadge').textContent = 'โหมดแก้ไขผัง'; const { startEditor } = await import('/layout-editor.js'); editor = startEditor({ map, getLayout: () => state.layout, onLayout: (l) => { state.layout = l; map.setLayout(l); map.setCameras(state.cameras); renderPanel(); }, mount: $('#editorSlot') }); } catch (e) { toast(e.message, 'err'); } }
  const sel = new URLSearchParams(location.search).get('cam'); if (sel) openCamera(sel);
}

function onMapClick({ hit }) {
  if (editor?.active) return;
  if (!hit) { closeCard(); return; }
  if (hit.type === 'camera') openCamera(hit.id); else if (hit.type === 'building') openBuilding(hit.id);
}

/* ---------------- แผงรายการ ---------------- */
function renderPanel() {
  const q = state.q.trim().toLowerCase(); const zones = new Map();
  for (const b of state.layout.buildings) { if (q && !(b.name + ' ' + (b.zone || '')).toLowerCase().includes(q)) continue; const z = b.zone || 'อื่นๆ'; if (!zones.has(z)) zones.set(z, []); zones.get(z).push(b); }
  $('#tabB').innerHTML = [...zones].map(([z, list]) => `<div class="grp">${esc(z)}</div>` + list.map((b) => `<div class="item ${state.selectedB === b.id ? 'sel' : ''}" data-b="${esc(b.id)}"><span>🏢</span><div class="grow"><div class="nm">${esc(b.name)}</div><div class="sub">${b.floors} ชั้น · สูง ${b.h} ม.</div></div></div>`).join('')).join('') || '<p class="muted" style="padding:10px">ไม่พบอาคารที่ค้นหา</p>';
  const cams = state.cameras.filter((c) => !q || c.name.toLowerCase().includes(q)); $('#camCount').textContent = state.cameras.length;
  $('#tabC').innerHTML = cams.map((c) => `<div class="item ${state.selectedC === c.id ? 'sel' : ''}" data-c="${esc(c.id)}"><span class="dot ${esc(c.status)}"></span><div class="grow"><div class="nm">${esc(c.name)}</div><div class="sub">${c.pos3d ? esc(STATUS_TH[c.status] || '') : 'ยังไม่ปักหมุดบนแผนที่'}</div></div></div>`).join('') || '<p class="muted" style="padding:10px">ยังไม่มีกล้อง — เพิ่มที่หน้า <a href="/cameras.html">ตั้งค่ากล้อง</a></p>';
}
function bindUi() {
  $('#btnPanel').onclick = () => $('#panel').classList.toggle('closed');
  document.querySelectorAll('.p-tabs button').forEach((b) => { b.onclick = () => { document.querySelectorAll('.p-tabs button').forEach((x) => x.classList.toggle('on', x === b)); for (const t of ['B', 'C', 'L']) $('#tab' + t).classList.toggle('hide', b.dataset.tab.toUpperCase() !== t); }; });
  $('#q').addEventListener('input', (e) => { state.q = e.target.value; renderPanel(); });
  $('#tabB').addEventListener('click', (e) => { const it = e.target.closest('[data-b]'); if (it) openBuilding(it.dataset.b); });
  $('#tabC').addEventListener('click', (e) => { const it = e.target.closest('[data-c]'); if (it) openCamera(it.dataset.c); });
  for (const [id, key] of [['lyLabels', 'labels'], ['lyTrees', 'trees'], ['lyPins', 'pins'], ['lyCars', 'cars']]) $('#' + id).addEventListener('change', (e) => map.setLayers({ [key]: e.target.checked }));
  $('#btnReset').onclick = () => { map.controls.autoRotate = false; $('#btnSpin').classList.remove('on'); map.resetView(); closeCard(); };
  $('#btnTop').onclick = () => map.flyTo({ x: map.controls.target.x, z: map.controls.target.z, dist: 360, polar: 0.02, az: 0 });
  $('#btnSpin').onclick = (e) => { map.controls.autoRotate = !map.controls.autoRotate; map.controls.autoRotateSpeed = 0.6; e.currentTarget.classList.toggle('on', map.controls.autoRotate); };
  map.controls.addEventListener('change', () => {}); map.extraTick.add(() => { if (map.controls.autoRotate) map.requestRender(); });
}

/* ---------------- อาคาร ---------------- */
function camsNear(b) { return state.cameras.filter((c) => c.pos3d && Math.abs(c.pos3d.x - b.x) < b.w / 2 + 22 && Math.abs(c.pos3d.z - b.z) < b.d / 2 + 22); }
function openBuilding(id) {
  const b = state.layout.buildings.find((x) => x.id === id); if (!b) return; state.selectedB = id; state.selectedC = null; closeCam(); map.selectId(id); map.focusBuilding(id); renderPanel();
  const near = camsNear(b);
  const card = $('#card'); card.classList.remove('hide');
  card.innerHTML = `<div class="row"><h3 style="flex:1">${esc(b.name)}</h3><button class="btn small" id="cardX">✕</button></div><span class="badge">${esc(b.zone || 'อื่นๆ')}</span>${b.construction ? ' <span class="badge unknown">กำลังก่อสร้าง</span>' : ''}
  <div class="kv"><span>จำนวนชั้น</span><span>${b.floors} ชั้น</span><span>ความสูง</span><span>${b.h} ม.</span><span>ขนาด</span><span>${b.w} × ${b.d} ม.</span><span>หลังคา</span><span>${{ flat: 'ดาดฟ้าเรียบ', pitched: 'ปั้นหยา', gable: 'จั่ว' }[b.roofType] || b.roofType}</span><span>กล้องใกล้เคียง</span><span>${near.length} ตัว</span></div>
  ${near.map((c) => `<div class="item" data-cc="${esc(c.id)}"><span class="dot ${esc(c.status)}"></span><div class="grow nm">${esc(c.name)}</div><span>▶</span></div>`).join('')}`;
  $('#cardX').onclick = closeCard; card.querySelectorAll('[data-cc]').forEach((el) => { el.onclick = () => openCamera(el.dataset.cc); });
}
function closeCard() { $('#card').classList.add('hide'); state.selectedB = null; map.selectId(null); renderPanel(); }

/* ---------------- กล้อง + ภาพสด ---------------- */
function openCamera(id) {
  const c = state.cameras.find((x) => x.id === id); if (!c) return; state.selectedC = id; state.selectedB = null; $('#card').classList.add('hide');
  if (c.pos3d) map.focusCamera(id); renderPanel(); map.highlight(id);
  closeCam(); document.body.classList.add('has-cam'); const win = $('#camWin'); win.classList.remove('hide'); let q = 'sub';
  win.innerHTML = `<div class="hd"><span class="dot ${esc(c.status)}"></span><strong>${esc(c.name)}</strong><span class="badge ${esc(c.status)}">${esc(STATUS_TH[c.status] || '')}</span><button class="btn small" id="camX">✕</button></div><div id="liveSlot"></div>
  <div class="row"><button class="btn small" id="qSub">SUB (เบา)</button><button class="btn small" id="qMain">MAIN (ชัด)</button><span class="sp" style="flex:1"></span><a class="btn small" href="/monitor.html?cam=${encodeURIComponent(id)}">เต็มหน้าจอ</a></div>${c.note ? `<p class="muted" style="margin:8px 2px 0">${esc(c.note)}</p>` : ''}${c.pos3d ? '' : '<p class="muted" style="margin:8px 2px 0">ยังไม่ได้ปักหมุดกล้องนี้บนแผนที่ — ผู้ดูแลตั้งจุดวางได้ที่หน้า <a href="/monitor.html">จอรวมกล้อง</a></p>'}`;
  state.live = liveView(id, { quality: q }); $('#liveSlot').append(state.live.el); $('#camX').onclick = () => { closeCam(); state.selectedC = null; renderPanel(); };
  $('#qSub').onclick = () => state.live.setQuality('sub'); $('#qMain').onclick = () => state.live.setQuality('main');
}
function closeCam() { state.live?.stop(); state.live = null; $('#camWin').classList.add('hide'); $('#camWin').innerHTML = ''; document.body.classList.remove('has-cam'); }
async function refreshCameras() { try { const d = await api('/api/cameras'); const sig = (l) => JSON.stringify(l.map((c) => [c.id, c.name, c.status, c.pos3d])); if (sig(d.cameras) !== sig(state.cameras)) { state.cameras = d.cameras; map.setCameras(state.cameras); renderPanel(); } } catch { /* ออฟไลน์ชั่วคราว */ } }

boot().catch((e) => { console.error(e); toast('โหลดแผนที่ไม่สำเร็จ: ' + e.message, 'err'); });
