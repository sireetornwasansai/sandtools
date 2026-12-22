// ตัวแก้ไขผัง 3D สำหรับผู้ดูแล: เลือกวัตถุในฉาก → ลากย้าย/ปรับกว้างลึกสูง/หมุน, พิมพ์ตัวเลข, เพิ่มจากแม่แบบ, วาดถนน/พื้นที่, Undo/Redo, บันทึกส่วนต่าง, ประวัติ/ย้อนกลับ
import { api, esc, h, toast } from '/common.js';
import { checkLayout } from '/layout-check.mjs';
import { obbPoly, rad } from '/geometry.mjs';

const snap = (v, step = 0.5) => Math.round(v / step) * step;
const r2 = (v) => Math.round(v * 100) / 100;
const clone = (o) => JSON.parse(JSON.stringify(o));
const uid = (p) => `${p}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
const TEMPLATES = {
  building: { col: 'buildings', make: () => ({ id: uid('bld'), name: 'อาคารใหม่', w: 20, d: 14, h: 12, floors: 3, roofType: 'flat', color: '#d9e2ec', rotation: 0, zone: 'บริการ' }) },
  guard: { col: 'landmarks', make: () => ({ id: uid('guard'), type: 'guard', name: 'ป้อมยาม', w: 3, d: 3, rotation: 0 }) },
  parking: { col: 'landmarks', make: () => ({ id: uid('park'), type: 'parking', name: 'ลานจอดรถ', w: 30, d: 14, rotation: 0 }) },
  pond: { col: 'landmarks', make: () => ({ id: uid('pond'), type: 'pond', name: 'บ่อน้ำ', w: 14, d: 9, rotation: 0 }) },
  tree: { col: 'landmarks', make: () => ({ id: uid('tree'), type: 'tree', name: 'ต้นไม้', scale: 1.1, rotation: 0 }) },
  car: { col: 'landmarks', make: () => ({ id: uid('car'), type: 'car', name: 'รถยนต์', color: '#2563eb', rotation: 0 }) },
  text: { col: 'landmarks', make: () => ({ id: uid('txt'), type: 'text', name: 'ข้อความ', text: 'ข้อความ', size: 6, color: '#ffffff', rotation: 0 }) },
  gate: { col: 'landmarks', make: () => ({ id: uid('gate'), type: 'gate', name: 'ไม้กั้น', w: 6, d: 1, rotation: 0 }) },
  fence: { col: 'landmarks', pts: true, make: (c) => ({ id: uid('fence'), type: 'fence', name: 'รั้ว', pts: [[r2(c.x - 10), r2(c.z)], [r2(c.x + 10), r2(c.z)]] }) },
};
const LM_FIELDS = { parking: ['w', 'd', 'rotation'], pond: ['w', 'd', 'rotation'], field: ['w', 'd', 'rotation'], guard: ['w', 'd', 'rotation'], gate: ['w', 'd', 'rotation'], sign: ['w', 'rotation'], pavilion: ['w', 'd', 'rotation'], fountain: ['w'], flag: [], tree: ['scale'], car: ['rotation'], text: ['size', 'rotation'], fence: [], area: [] };

export function startEditor({ map, getLayout, onLayout, mount }) {
  const T = map.THREE; let work = clone(getLayout()); let saved = JSON.stringify(work); const undo = []; const redo = []; let sel = null; let mode = { kind: 'select' }; let drag = null; let handles = []; let rebuildT = 0;
  const api2 = { active: true }; const ov = new T.Group(); map.overlay.add(ov); const draw = { pts: [], line: null };
  let issues = []; let history = [];

  /* ---------- UI ---------- */
  const bar = h('div', { class: 'edbar' }); const panel = h('div', { class: 'edpanel' }); mount.append(bar, panel);
  const btn = (txt, fn, cls = '', title = '') => h('button', { class: 'btn small ' + cls, onclick: fn, title }, txt);
  const bUndo = btn('↶ ย้อน', () => doUndo(), '', 'Ctrl+Z'); const bRedo = btn('↷ ทำซ้ำ', () => doRedo(), '', 'Ctrl+Y'); const bSave = btn('💾 บันทึก', () => save(), 'primary'); const dirtyBadge = h('span', { class: 'badge' }, 'ไม่มีการเปลี่ยนแปลง');
  const addSel = h('select', { style: 'width:auto', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) addTemplate(v); } }, h('option', { value: '' }, '＋ เพิ่มวัตถุ…'), ...[['building', 'อาคาร'], ['guard', 'ป้อมยาม'], ['parking', 'ลานจอดรถ'], ['pond', 'บ่อน้ำ'], ['tree', 'ต้นไม้'], ['car', 'รถยนต์'], ['gate', 'ไม้กั้น'], ['fence', 'รั้ว (เส้น)'], ['text', 'ข้อความบนพื้น']].map(([v, t]) => h('option', { value: v }, t)));
  const bRoad = btn('🛣️ วาดถนน', () => startDraw('road'), '', 'คลิกวางจุด · ดับเบิลคลิก/Enter = จบ · Esc = ยกเลิก'); const bArea = btn('⬠ วาดพื้นที่ปิด', () => startDraw('area'), '', 'คลิกวางจุดอย่างน้อย 3 จุด · ดับเบิลคลิก/Enter = จบ');
  const bCheck = btn('✔ ตรวจผัง', () => runCheck(true)); const bHist = btn('🕘 ประวัติ', () => showHistory()); const bReset = btn('♻ รีเซ็ตเป็นค่าเริ่มต้น', () => resetAll(), 'danger'); const bExit = h('a', { class: 'btn small', href: '/' }, '✕ ออก');
  bar.append(bUndo, bRedo, h('span', { class: 'muted' }, '|'), addSel, bRoad, bArea, h('span', { class: 'muted' }, '|'), bCheck, bSave, dirtyBadge, bHist, bReset, bExit);

  function refreshBar() { const d = JSON.stringify(work) !== saved; dirtyBadge.textContent = d ? '● ยังไม่ได้บันทึก' : 'บันทึกแล้ว'; dirtyBadge.style.color = d ? '#fcd34d' : '#86efac'; bUndo.disabled = !undo.length; bRedo.disabled = !redo.length; bRoad.classList.toggle('on', mode.kind === 'road'); bArea.classList.toggle('on', mode.kind === 'area'); }
  window.addEventListener('beforeunload', (e) => { if (JSON.stringify(work) !== saved) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- ข้อมูล ---------- */
  const findObj = (s) => (s ? work[s.col].find((o) => o.id === s.id) : null);
  function commit(label) { redo.length = 0; undo.push(label.snapshot); if (undo.length > 100) undo.shift(); }
  function mutate(fn, { rebuild = true, snapshot = true } = {}) { if (snapshot) { redo.length = 0; undo.push(JSON.stringify(work)); if (undo.length > 100) undo.shift(); } fn(work); if (rebuild) scheduleRebuild(); refreshBar(); renderPanel(); }
  function scheduleRebuild() { clearTimeout(rebuildT); rebuildT = setTimeout(() => { onLayout(clone(work)); drawHandles(); scheduleCheck(); }, 120); }
  let checkT = 0; function scheduleCheck() { clearTimeout(checkT); checkT = setTimeout(() => runCheck(false), 300); }
  function runCheck(show) { issues = checkLayout(work, work.roads); renderPanel(); if (show) toast(issues.length ? `พบ ${issues.length} ปัญหาในผัง` : '✔ ผังผ่านการตรวจ 0 ปัญหา', issues.length ? 'err' : 'ok'); }
  function applySnapshot(json) { work = JSON.parse(json); if (sel && !findObj(sel)) sel = null; onLayout(clone(work)); drawHandles(); refreshBar(); renderPanel(); scheduleCheck(); }
  function doUndo() { if (!undo.length) return; redo.push(JSON.stringify(work)); applySnapshot(undo.pop()); }
  function doRedo() { if (!redo.length) return; undo.push(JSON.stringify(work)); applySnapshot(redo.pop()); }

  function groundCenter() { const t = map.controls.target; return { x: snap(t.x, 1), z: snap(t.z, 1) }; }
  function addTemplate(name) { const t = TEMPLATES[name]; const c = groundCenter(); const o = t.make(c); if (!t.pts) { o.x = c.x; o.z = c.z; } mutate((w) => { w[t.col].push(o); }); select({ col: t.col, id: o.id }); toast('เพิ่มแล้ว — ลากเพื่อย้าย / ดึงจุดจับเพื่อปรับขนาด', 'ok'); }
  function removeSel() { if (!sel) return; const s = sel; mutate((w) => { w[s.col] = w[s.col].filter((o) => o.id !== s.id); }); sel = null; drawHandles(); renderPanel(); }
  function duplicateSel() { const o = findObj(sel); if (!o) return; const c = clone(o); c.id = uid(sel.col === 'buildings' ? 'bld' : sel.col === 'roads' ? 'road' : 'lm'); c.name = (o.name || '') + ' (สำเนา)'; if (c.pts) c.pts = c.pts.map(([x, z]) => [x + 6, z + 6]); else { c.x += 6; c.z += 6; } const s = { col: sel.col, id: c.id }; mutate((w) => { w[s.col].push(c); }); select(s); }

  /* ---------- การเลือก + จุดจับ ---------- */
  function select(s) { sel = s; drawHandles(); renderPanel(); }
  const hm = (color, geo) => new T.Mesh(geo, new T.MeshBasicMaterial({ color, depthTest: false, transparent: true })); const SPH = new T.SphereGeometry(1, 14, 10); const CUBE = new T.BoxGeometry(1.6, 1.6, 1.6);
  function drawHandles() {
    while (ov.children.length) { const c = ov.children[0]; ov.remove(c); c.geometry?.dispose?.(); } handles = []; const o = findObj(sel); if (!o) { map.requestRender(); return; }
    const add = (m, info) => { m.userData.handle = info; m.renderOrder = 50; ov.add(m); handles.push(m); return m; };
    if (o.pts) { o.pts.forEach(([x, z], i) => { const m = add(hm('#fbbf24', SPH), { kind: 'vertex', i }); m.position.set(x, 1.2, z); }); const ln = new T.Line(new T.BufferGeometry().setFromPoints([...o.pts, ...(sel.col === 'landmarks' && o.type === 'area' ? [o.pts[0]] : [])].map(([x, z]) => new T.Vector3(x, 0.6, z))), new T.LineBasicMaterial({ color: '#fbbf24', depthTest: false })); ln.renderOrder = 49; ov.add(ln); }
    else if (o.w !== undefined || o.scale !== undefined || sel.col === 'buildings') {
      const w = o.w || 3; const d = o.d || 3; const hh = sel.col === 'buildings' ? o.h : 2; const g = new T.Group(); g.position.set(o.x, 0, o.z); g.rotation.y = -rad(o.rotation || 0); g.userData.frame = true; ov.add(g);
      const edges = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(w, hh, d)), new T.LineBasicMaterial({ color: '#38bdf8', depthTest: false })); edges.position.y = hh / 2; edges.renderOrder = 49; g.add(edges);
      const mk = (info, px, py, pz, color, geo = CUBE) => { const m = hm(color, geo); m.position.set(px, py, pz); m.userData.handle = info; m.renderOrder = 50; g.add(m); handles.push(m); return m; };
      if (o.w !== undefined && o.type !== 'tree' && o.type !== 'car') { mk({ kind: 'size', ax: 'x', sg: 1 }, w / 2, 0.8, 0, '#22d3ee'); mk({ kind: 'size', ax: 'x', sg: -1 }, -w / 2, 0.8, 0, '#22d3ee'); if (o.d !== undefined) { mk({ kind: 'size', ax: 'z', sg: 1 }, 0, 0.8, d / 2, '#22d3ee'); mk({ kind: 'size', ax: 'z', sg: -1 }, 0, 0.8, -d / 2, '#22d3ee'); } }
      if (sel.col === 'buildings') mk({ kind: 'height' }, 0, hh + 1.2, 0, '#a3e635', SPH);
      mk({ kind: 'rotate' }, 0, 0.8, d / 2 + 5, '#f472b6', SPH);
    }
    map.requestRender();
  }
  map.extraTick.add(() => { const k = map.camera.position.distanceTo(map.controls.target) * 0.012; for (const hnd of handles) hnd.scale.setScalar(Math.max(0.5, k)); if (handles.length) map.requestRender(); });

  /* ---------- ลาก ---------- */
  const ray = new T.Raycaster(); const ndc = new T.Vector2();
  function ndcOf(e) { const r = map.dom.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, map.camera); }
  function ground(e, y = 0) { ndcOf(e); const p = new T.Vector3(); return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -y), p) ? p : null; }
  function hitHandle(e) { ndcOf(e); const hits = ray.intersectObjects(handles, false); return hits[0]?.object || null; }
  const toLocal = (o, p) => { const c = Math.cos(rad(o.rotation || 0)); const s = Math.sin(rad(o.rotation || 0)); const dx = p.x - o.x; const dz = p.z - o.z; return { x: dx * c + dz * s, z: -dx * s + dz * c, c, s }; };

  function previewTransform(o) { const g = sel.col === 'buildings' ? map.buildingGroup(o.id) : map.landmarkGroup(o.id); if (!g) return; g.position.x = o.x ?? g.position.x; g.position.z = o.z ?? g.position.z; g.rotation.y = -rad(o.rotation || 0); const base = drag.base; if (base && base.w) g.scale.set(o.w / base.w, sel.col === 'buildings' ? o.h / base.h : 1, (o.d || 1) / (base.d || 1)); }
  function onDown(e) {
    if (e.button !== 0) return;
    if (mode.kind === 'road' || mode.kind === 'area') { e.stopImmediatePropagation(); map.controls.enabled = false; drawing = true; return; }
    const hnd = hitHandle(e);
    if (hnd) { map.controls.enabled = false; e.stopImmediatePropagation(); const o = findObj(sel); drag = { type: hnd.userData.handle.kind, info: hnd.userData.handle, base: clone(o), start: ground(e), snapshot: JSON.stringify(work), moved: false, y0: e.clientY, h0: o.h }; return; }
    const hit = map.pick(e, { cameras: false, roads: true }); if (hit && sel && hit.id === sel.id && sel.col !== 'roads' && !findObj(sel).pts) { map.controls.enabled = false; e.stopImmediatePropagation(); const o = findObj(sel); drag = { type: 'move', base: clone(o), start: ground(e), snapshot: JSON.stringify(work), moved: false }; return; }
    pending = { x: e.clientX, y: e.clientY, hit };
  }
  let pending = null; let drawing = false;
  function onMove(e) {
    if (mode.kind === 'road' || mode.kind === 'area') { updateDrawPreview(e); return; }
    if (!drag) return; const o = findObj(sel); if (!o) return; const p = ground(e); if (!p && drag.type !== 'height') return; drag.moved = true; const b = drag.base; const free = e.shiftKey ? 0.01 : 0.5;
    if (drag.type === 'move') { o.x = r2(snap(b.x + p.x - drag.start.x, free)); o.z = r2(snap(b.z + p.z - drag.start.z, free)); previewTransform(o); }
    else if (drag.type === 'vertex') { o.pts[drag.info.i] = [r2(snap(p.x, free)), r2(snap(p.z, free))]; const m = handles.find((q) => q.userData.handle.kind === 'vertex' && q.userData.handle.i === drag.info.i); if (m) m.position.set(o.pts[drag.info.i][0], 1.2, o.pts[drag.info.i][1]); }
    else if (drag.type === 'rotate') { const ang = Math.atan2(p.z - b.z, p.x - b.x) * 180 / Math.PI - 90; o.rotation = r2(((snap(-ang + 180 + 180, e.shiftKey ? 0.1 : 5) % 360) + 360) % 360); if (o.rotation > 180) o.rotation -= 360; const g = sel.col === 'buildings' ? map.buildingGroup(o.id) : map.landmarkGroup(o.id); if (g) g.rotation.y = -rad(o.rotation); }
    else if (drag.type === 'size') { const L0 = toLocal(b, p); const ax = drag.info.ax; const sg = drag.info.sg; const dim = ax === 'x' ? 'w' : 'd'; const fixed = -sg * (b[dim] / 2); const moving = snap(ax === 'x' ? L0.x : L0.z, free); const nw = Math.max(1, Math.abs(moving - fixed)); const mid = (moving + fixed) / 2; const c = Math.cos(rad(b.rotation || 0)); const s = Math.sin(rad(b.rotation || 0)); o[dim] = r2(nw); if (ax === 'x') { o.x = r2(b.x + mid * c); o.z = r2(b.z + mid * s); } else { o.x = r2(b.x - mid * s); o.z = r2(b.z + mid * c); } previewTransform(o); }
    else if (drag.type === 'height') { const dy = (drag.y0 - e.clientY) * (map.camera.position.distanceTo(map.controls.target) / 700); o.h = r2(Math.max(2, snap(drag.h0 + dy, e.shiftKey ? 0.1 : 0.5))); o.floors = Math.max(1, Math.round(o.h / 3.6)); previewTransform(o); }
    renderPanel(true); map.requestRender();
  }
  function onUp(e) {
    if (drawing) { drawing = false; const p = ground(e); if (p) { const pt = [r2(snap(p.x, e.shiftKey ? 0.01 : 1)), r2(snap(p.z, e.shiftKey ? 0.01 : 1))]; if (!draw.pts.length || Math.hypot(pt[0] - draw.pts.at(-1)[0], pt[1] - draw.pts.at(-1)[1]) > 0.5) draw.pts.push(pt); updateDrawPreview(e); } map.controls.enabled = true; return; }
    if (drag) { map.controls.enabled = true; const d = drag; drag = null; if (d.moved) { redo.length = 0; undo.push(d.snapshot); if (undo.length > 100) undo.shift(); scheduleRebuild(); refreshBar(); renderPanel(); } return; }
    if (pending) { const pd = pending; pending = null; if (Math.hypot(e.clientX - pd.x, e.clientY - pd.y) < 5) { if (pd.hit) { const col = pd.hit.type === 'building' ? 'buildings' : pd.hit.type === 'road' ? 'roads' : 'landmarks'; select({ col, id: pd.hit.id }); } else select(null); } }
  }
  map.dom.addEventListener('pointerdown', onDown, true); window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); map.dom.addEventListener('dblclick', (e) => { if (mode.kind === 'road' || mode.kind === 'area') { e.preventDefault(); finishDraw(); } });
  window.addEventListener('keydown', (e) => { const tag = (e.target.tagName || '').toLowerCase(); if (['input', 'textarea', 'select'].includes(tag)) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); } else if (e.key === 'Delete' || e.key === 'Backspace') { if (sel) { e.preventDefault(); removeSel(); } } else if (e.key === 'Escape') { if (mode.kind !== 'select') cancelDraw(); else select(null); } else if (e.key === 'Enter' && mode.kind !== 'select') finishDraw(); });

  /* ---------- วาดถนน/พื้นที่ ---------- */
  function startDraw(kind) { if (mode.kind === kind) { cancelDraw(); return; } cancelDraw(); mode = { kind }; draw.pts = []; select(null); map.dom.style.cursor = 'crosshair'; toast(kind === 'road' ? 'คลิกวางจุดของถนน · ดับเบิลคลิกหรือกด Enter เพื่อจบ · Esc ยกเลิก' : 'คลิกวางมุมของพื้นที่ (≥3 จุด) · ดับเบิลคลิกหรือ Enter เพื่อจบ'); refreshBar(); }
  function cancelDraw() { mode = { kind: 'select' }; draw.pts = []; if (draw.line) { ov.remove(draw.line); draw.line = null; } map.dom.style.cursor = ''; map.controls.enabled = true; refreshBar(); map.requestRender(); }
  function updateDrawPreview(e) { const p = ground(e); const pts = [...draw.pts]; if (p) pts.push([snap(p.x, 1), snap(p.z, 1)]); if (draw.line) { ov.remove(draw.line); draw.line.geometry.dispose(); draw.line = null; } if (pts.length >= 2) { draw.line = new T.Line(new T.BufferGeometry().setFromPoints(pts.map(([x, z]) => new T.Vector3(x, 0.8, z))), new T.LineBasicMaterial({ color: '#fbbf24', depthTest: false })); draw.line.renderOrder = 49; ov.add(draw.line); } map.requestRender(); }
  function finishDraw() {
    const kind = mode.kind; const pts = draw.pts; const need = kind === 'road' ? 2 : 3; if (pts.length < need) { toast(`ต้องมีอย่างน้อย ${need} จุด`, 'err'); return; }
    const o = kind === 'road' ? { id: uid('road'), name: 'ถนนใหม่', pts: pts.map((p) => [...p]), w: 7, kind: 'internal' } : { id: uid('area'), type: 'area', name: 'พื้นที่ใหม่', pts: pts.map((p) => [...p]), color: '#cbd5e1' }; const col = kind === 'road' ? 'roads' : 'landmarks'; cancelDraw(); mutate((w) => { w[col].push(o); }); select({ col, id: o.id });
  }

  /* ---------- แผงคุณสมบัติ ---------- */
  function numField(label, o, key, { min = -2000, max = 2000, step = 0.5 } = {}) { const inp = h('input', { type: 'number', value: o[key] ?? 0, min, max, step }); inp.addEventListener('change', () => { let v = parseFloat(inp.value); if (!Number.isFinite(v)) return; v = Math.min(max, Math.max(min, v)); mutate((w) => { findIn(w)[key] = r2(v); }); }); return h('div', {}, h('label', { class: 'f' }, label), inp); }
  const findIn = (w) => w[sel.col].find((o) => o.id === sel.id);
  function txtField(label, o, key, maxLen = 80) { const inp = h('input', { type: 'text', value: o[key] ?? '', maxlength: maxLen }); inp.addEventListener('change', () => mutate((w) => { findIn(w)[key] = inp.value.slice(0, maxLen); })); return h('div', {}, h('label', { class: 'f' }, label), inp); }
  function colField(label, o, key) { const inp = h('input', { type: 'color', value: o[key] || '#cccccc', style: 'height:34px;padding:2px' }); inp.addEventListener('change', () => mutate((w) => { findIn(w)[key] = inp.value; })); return h('div', {}, h('label', { class: 'f' }, label), inp); }
  function renderPanel(light = false) {
    const o = findObj(sel);
    if (light && o && panel.querySelector('[data-live]')) { for (const [k, inp] of [...panel.querySelectorAll('[data-live]')].map((i) => [i.dataset.live, i])) if (o[k] !== undefined) inp.value = o[k]; return; }
    panel.innerHTML = ''; const kids = [];
    kids.push(h('h4', {}, 'วัตถุที่เลือก'));
    if (!o) kids.push(h('p', { class: 'muted' }, 'คลิกอาคาร/วัตถุ/ถนนในแผนที่เพื่อแก้ไข · เพิ่มวัตถุจากเมนู “＋ เพิ่มวัตถุ…” · วาดถนนหรือพื้นที่ด้วยปุ่มด้านบน'), h('p', { class: 'muted', style: 'font-size:12.5px' }, 'ลากตัววัตถุ = ย้าย · จุดฟ้า = กว้าง/ลึก · จุดเขียว = ความสูง · จุดชมพู = หมุน (Shift = ละเอียด)'));
    else {
      kids.push(h('div', { class: 'badge' }, `${{ buildings: 'อาคาร', landmarks: 'สิ่งปลูกสร้าง/ภูมิทัศน์', roads: 'ถนน' }[sel.col]} · ${o.id}`));
      kids.push(txtField('ชื่อ', o, 'name'));
      if (sel.col === 'buildings') {
        kids.push(h('div', { class: 'grid2' }, numField('ตำแหน่ง x (ม.)', o, 'x'), numField('ตำแหน่ง z (ม.)', o, 'z'), numField('กว้าง w', o, 'w', { min: 1, max: 400 }), numField('ลึก d', o, 'd', { min: 1, max: 400 }), numField('สูง h', o, 'h', { min: 1, max: 300 }), numField('จำนวนชั้น', o, 'floors', { min: 1, max: 100, step: 1 }), numField('หมุน (°)', o, 'rotation', { min: -360, max: 360, step: 5 })));
        const rs = h('select', {}, ...[['flat', 'ดาดฟ้าเรียบ'], ['pitched', 'ปั้นหยา'], ['gable', 'จั่ว']].map(([v, t]) => h('option', { value: v, selected: o.roofType === v }, t))); rs.addEventListener('change', () => mutate((w) => { findIn(w).roofType = rs.value; }));
        kids.push(h('label', { class: 'f' }, 'หลังคา'), rs, colField('สีอาคาร', o, 'color'), txtField('โซน', o, 'zone', 40));
      } else if (sel.col === 'roads') {
        kids.push(numField('ความกว้างถนน (ม.)', o, 'w', { min: 1, max: 60 })); const ks = h('select', {}, ...[['internal', 'ถนนภายใน'], ['public', 'ถนนสาธารณะ']].map(([v, t]) => h('option', { value: v, selected: (o.kind || 'internal') === v }, t))); ks.addEventListener('change', () => mutate((w) => { findIn(w).kind = ks.value; })); kids.push(h('label', { class: 'f' }, 'ชนิด'), ks);
        kids.push(h('div', { class: 'row', style: 'margin-top:8px' }, btn('＋ เพิ่มจุด', () => mutate((w) => { const r = findIn(w); const a = r.pts.at(-2); const b = r.pts.at(-1); r.pts.splice(r.pts.length - 1, 0, [r2((a[0] + b[0]) / 2), r2((a[1] + b[1]) / 2)]); drawHandlesSoon(); })), btn('− ลบจุดสุดท้าย', () => mutate((w) => { const r = findIn(w); if (r.pts.length > 2) r.pts.pop(); drawHandlesSoon(); }))));
      } else {
        kids.push(h('div', { class: 'badge' }, 'ชนิด: ' + o.type));
        if (!o.pts) kids.push(h('div', { class: 'grid2' }, numField('ตำแหน่ง x (ม.)', o, 'x'), numField('ตำแหน่ง z (ม.)', o, 'z'), ...(LM_FIELDS[o.type] || []).map((k) => numField({ w: 'กว้าง w', d: 'ลึก d', rotation: 'หมุน (°)', scale: 'สเกล', size: 'ขนาดตัวอักษร' }[k], o, k, { min: k === 'rotation' ? -360 : 0.2, max: k === 'rotation' ? 360 : 400, step: k === 'scale' ? 0.1 : k === 'rotation' ? 5 : 0.5 }))));
        else kids.push(h('div', { class: 'row', style: 'margin-top:8px' }, btn('＋ เพิ่มจุด', () => mutate((w) => { const r = findIn(w); const a = r.pts.at(-2); const b = r.pts.at(-1); r.pts.splice(r.pts.length - 1, 0, [r2((a[0] + b[0]) / 2), r2((a[1] + b[1]) / 2)]); drawHandlesSoon(); })), btn('− ลบจุดสุดท้าย', () => mutate((w) => { const r = findIn(w); if (r.pts.length > (o.type === 'area' ? 3 : 2)) r.pts.pop(); drawHandlesSoon(); }))));
        if (o.type === 'text') kids.push(txtField('ข้อความ', o, 'text')); if (['car', 'text', 'area'].includes(o.type)) kids.push(colField('สี', o, 'color'));
      }
      kids.push(h('div', { class: 'row', style: 'margin-top:12px' }, btn('⧉ ทำสำเนา', duplicateSel), btn('🗑 ลบ', removeSel, 'danger')));
    }
    kids.push(h('h4', {}, `ผลตรวจผัง (${issues.length ? issues.length + ' ปัญหา' : 'ผ่าน'})`)); kids.push(issues.length ? h('div', { class: 'edissues' }, issues.slice(0, 12).map((i) => h('div', {}, '• ' + i.msg))) : h('div', { class: 'muted', style: 'font-size:12.5px' }, 'ไม่พบอาคารซ้อนทับ/ชิดถนนเกินไป'));
    panel.append(...kids);
    if (o && !o.pts) { for (const k of ['x', 'z', 'w', 'd', 'h', 'rotation']) { const el = [...panel.querySelectorAll('input[type=number]')].find((i) => false && i); void el; } }
    const live = panel.querySelectorAll('input[type=number]'); const keys = sel && o && !o.pts ? (sel.col === 'buildings' ? ['x', 'z', 'w', 'd', 'h', 'floors', 'rotation'] : ['x', 'z', ...(LM_FIELDS[o.type] || [])]) : []; live.forEach((i, idx) => { if (keys[idx]) i.dataset.live = keys[idx]; });
  }
  const drawHandlesSoon = () => setTimeout(drawHandles, 150);

  /* ---------- บันทึก/ประวัติ/รีเซ็ต ---------- */
  async function save() {
    runCheck(false); if (issues.length && !confirm(`ผังยังมี ${issues.length} ปัญหา (เช่น อาคารชิดถนน/ซ้อนทับ)\nต้องการบันทึกต่อไปหรือไม่?`)) return;
    bSave.disabled = true; try { const r = await api('/api/layout', { method: 'PUT', body: { layout: work } }); saved = JSON.stringify(work); toast('บันทึกผังแล้ว (เก็บเฉพาะส่วนที่เปลี่ยน) · ' + new Date(r.updatedAt).toLocaleTimeString('th-TH'), 'ok'); refreshBar(); } catch (e) { toast('บันทึกไม่สำเร็จ: ' + e.message, 'err'); } finally { bSave.disabled = false; }
  }
  async function showHistory() {
    let list = []; try { list = (await api('/api/layout/history')).history; } catch (e) { toast(e.message, 'err'); return; }
    const bg = h('div', { class: 'modal-bg' }); const close = () => bg.remove();
    const rows = list.length ? list.map((x) => h('tr', {}, h('td', {}, new Date(x.savedAt).toLocaleString('th-TH')), h('td', {}, { save: 'ก่อนบันทึกทับ', 'before-restore': 'ก่อนย้อนกลับ', 'before-reset': 'ก่อนรีเซ็ต' }[x.reason] || x.reason), h('td', {}, `${(x.size / 1024).toFixed(1)} KB`), h('td', {}, btn('ย้อนกลับเป็นเวอร์ชันนี้', async () => { if (!confirm('ย้อนกลับผังเป็นเวอร์ชันนี้? (เวอร์ชันปัจจุบันจะถูกสำรองไว้ในประวัติ)')) return; try { const r = await api('/api/layout/restore', { method: 'POST', body: { file: x.file } }); work = clone(r.layout); saved = JSON.stringify(work); undo.length = redo.length = 0; sel = null; onLayout(clone(work)); drawHandles(); refreshBar(); renderPanel(); scheduleCheck(); toast('ย้อนกลับแล้ว', 'ok'); close(); } catch (e) { toast(e.message, 'err'); } })))) : [h('tr', {}, h('td', { colspan: 4, class: 'muted' }, 'ยังไม่มีประวัติ — ประวัติจะถูกสร้างเมื่อบันทึกทับครั้งถัดไป'))];
    bg.append(h('div', { class: 'modal', style: 'width:min(640px,96vw)' }, h('h2', {}, '🕘 ประวัติผัง (เก็บ 50 เวอร์ชันล่าสุด)'), h('div', { class: 'body' }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'เวลา'), h('th', {}, 'สาเหตุ'), h('th', {}, 'ขนาด'), h('th', {}, ''))), h('tbody', {}, rows))), h('div', { class: 'foot' }, btn('ปิด', close)))); document.body.append(bg);
  }
  async function resetAll() { if (!confirm('รีเซ็ตผังเป็นค่าเริ่มต้นทั้งหมด? (การแก้ไขที่บันทึกไว้จะถูกสำรองในประวัติก่อน)')) return; try { const r = await api('/api/layout/reset', { method: 'POST', body: {} }); work = clone(r.layout); saved = JSON.stringify(work); undo.length = redo.length = 0; sel = null; onLayout(clone(work)); drawHandles(); refreshBar(); renderPanel(); scheduleCheck(); toast('รีเซ็ตเป็นค่าเริ่มต้นแล้ว', 'ok'); } catch (e) { toast(e.message, 'err'); } }

  refreshBar(); runCheck(false); renderPanel();
  Object.assign(api2, { select, getWork: () => work, undo: doUndo, redo: doRedo });
  return api2;
}
