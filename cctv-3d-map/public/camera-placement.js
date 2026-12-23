// หน้าต่างตั้งจุดวางกล้องบนแผนที่ 3D: ซ้าย = ภาพสดจากกล้อง, ขวา = แผนที่ 3D คลิกพื้นเพื่อปักหมุด
import { api, h, toast, liveView, esc } from '/common.js';
import { createMap3D } from '/map3d.js';

export async function openPlacement(cam, { onSaved } = {}) {
  const [layRes, camsRes] = await Promise.all([api('/api/layout'), api('/api/cameras')]); const layout = layRes.layout;
  const others = camsRes.cameras.filter((c) => c.id !== cam.id && (!cam.group || c.group !== cam.group));
  let pos = cam.pos3d ? { ...cam.pos3d } : null; let dirty = false; let map = null; let live = null;

  const stage = h('div', { class: 'pl-map' });
  const coord = h('span', { class: 'muted' }); const saved = h('span', { class: 'pl-saved hide' }, 'บันทึกแล้ว ✓');
  const btnSave = h('button', { class: 'btn primary', disabled: true }, '💾 บันทึกจุดวาง');
  const btnClear = h('button', { class: 'btn' }, 'ล้างหมุด');
  const q = { sub: h('button', { class: 'btn small on' }, 'ภาพเบา (Sub)'), main: h('button', { class: 'btn small' }, 'ภาพชัด (Main)') };
  const liveBox = h('div', { class: 'pl-live' });
  const bg = h('div', { class: 'modal-bg' });
  const close = () => { if (dirty && !confirm('ยังไม่ได้บันทึกจุดวาง ปิดหน้าต่างเลยหรือไม่?')) return; live?.stop(); map?.dispose?.(); bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const mount = () => { live?.stop(); live = liveView(cam.id, { quality: q.sub.classList.contains('on') ? 'sub' : 'main' }); liveBox.innerHTML = ''; liveBox.append(live.el); };
  for (const k of ['sub', 'main']) q[k].onclick = () => { q.sub.classList.toggle('on', k === 'sub'); q.main.classList.toggle('on', k === 'main'); mount(); };

  bg.append(h('div', { class: 'modal pl-modal' },
    h('h2', {}, `📍 ตั้งจุดวางกล้อง: ${cam.name}`, h('span', { style: 'flex:1' }), h('button', { class: 'btn small', onclick: close }, '✕ ปิด')),
    h('div', { class: 'pl-split' },
      h('div', { class: 'pl-left' }, h('div', { class: 'row', style: 'margin-bottom:6px' }, h('b', {}, 'ภาพจากกล้อง'), h('span', { style: 'flex:1' }), q.sub, q.main), liveBox, h('div', { class: 'muted', style: 'margin-top:8px;font-size:12.5px' }, 'ดูภาพทางซ้ายว่ากล้องมองเห็นบริเวณไหน แล้วคลิกตำแหน่งติดตั้งกล้องบนพื้นของแผนที่ 3D ทางขวา')),
      h('div', { class: 'pl-right' }, h('div', { class: 'row', style: 'margin-bottom:6px' }, h('b', {}, 'แผนที่ 3D — คลิกเพื่อปักหมุด'), h('span', { style: 'flex:1' }), coord), stage)),
    h('div', { class: 'foot' }, saved, btnClear, btnSave, h('button', { class: 'btn', onclick: close }, 'ปิด'))));
  document.body.append(bg); document.addEventListener('keydown', onKey); mount();

  const sync = () => { coord.textContent = pos ? `ตำแหน่ง x ${pos.x.toFixed(1)} · z ${pos.z.toFixed(1)} ม.` : 'ยังไม่ได้เลือกตำแหน่ง'; btnSave.disabled = !pos || !dirty; map?.setTempPin(cam, pos); };
  map = createMap3D(stage, { layout, cameras: others, compact: true, pickOpts: false, onClick: ({ ground }) => { if (!ground) return; pos = { x: Math.round(ground.x * 100) / 100, z: Math.round(ground.z * 100) / 100 }; dirty = true; saved.classList.add('hide'); sync(); } });
  window.__placementMap = map;
  btnClear.onclick = () => { pos = null; dirty = true; sync(); };
  btnSave.onclick = async () => {
    btnSave.disabled = true;
    try { await api(`/api/cameras/${encodeURIComponent(cam.id)}/placement`, { method: 'PUT', body: { pos3d: pos } }); dirty = false; saved.classList.remove('hide'); toast('บันทึกจุดวางกล้องแล้ว', 'ok'); onSaved?.(pos); sync(); }
    catch (e) { toast(e.message, 'err'); btnSave.disabled = false; }
  };
  sync(); if (pos) map.flyTo?.({ x: pos.x, z: pos.z, dist: 70 });
  return { close };
}
