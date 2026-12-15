// The hospital campus as a real 3D model (three.js): the same layout as the flat view (campusLayout() of site-engine.js), so every building, road, car park, the construction site,
// the old children's ward, the dormitory, the dairy co-op, the back exit with its boom barrier … exists in both. This is the base for the hospital map.
// World mapping: three.x = layout.x − XE/2 (the campus is centred), three.z = layout.y (+z = the front of the hospital, where the camera starts), three.y = height (same units as the flat Z()).
// Static parts are merged into ONE mesh by bake(); only the moving things (cars, boom barriers, cranes, beacons, labels) stay separate and are animated by tick(t).

import { CAMPUS, campusLayout } from './site-engine.js';
import { bake, buildPerson } from './site-models3d.js';
import { HOSPITAL_NAME } from './site-deco.js';

const CAR_COLS = ['#e2e8f0', '#1f2937', '#dc2626', '#2563eb', '#f1f5f9', '#64748b', '#facc15', '#16a34a', '#9ca3af', '#7c3aed'];
const hash = (a, b = 0) => { let h = Math.imul((a * 73856093) ^ (b * 19349663) ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

/**
 * @param {ReturnType<typeof import('./site-models3d.js').makeKit>} kit
 * @param {{ font?: string, sub?: string }} [opt]
 * @returns {{ group: any, tick: (t: number) => void, size: { w: number, d: number, cx: number, cz: number }, dispose: () => void }}
 */
export function buildCampus(kit, opt = {}) {
  const { THREE, B, C, S, M } = kit; const L = campusLayout(); const OX = CAMPUS.XE / 2; const font = opt.font || 'sans-serif';
  const root = new THREE.Group(); const stat = new THREE.Group(); const dyn = new THREE.Group(); root.add(stat, dyn);
  const ticks = []; const texs = [];
  const X = (x) => x - OX;
  /** a box from layout rectangle (x0,y0)-(x1,y1), height h, standing on z0 */
  const bx = (g, x0, y0, x1, y1, h, col, z0 = 0, o) => B(g, Math.abs(x1 - x0), h, Math.abs(y1 - y0), col, X((x0 + x1) / 2), z0, (y0 + y1) / 2, o);
  const flat = (g, x0, y0, x1, y1, col, z0 = 0.01, th = 0.02) => bx(g, x0, y0, x1, y1, th, col, z0);
  const cyl = (g, r, h, col, x, y, z, seg = 10) => C(g, r, r, h, col, X(x), z, y, {}, 0, 0, seg);
  const cone = (g, r, h, col, x, y, z, seg = 8) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), M(col)); m.position.set(X(x), z + h / 2, y); g.add(m); return m; };
  /** roof with four slopes over a rectangle */
  const hip = (g, x0, y0, x1, y1, rh, col, z0) => { const m = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, rh, 4), M(col)); m.rotation.y = Math.PI / 4; m.scale.set(Math.abs(x1 - x0) * 1.04, 1, Math.abs(y1 - y0) * 1.04); m.position.set(X((x0 + x1) / 2), z0 + rh / 2, (y0 + y1) / 2); g.add(m); return m; };
  /** gable roof (ridge along x) */
  const gable = (g, x0, y0, x1, y1, rh, col, z0) => { const w = Math.abs(x1 - x0); const d = Math.abs(y1 - y0); const sh = new THREE.Shape(); sh.moveTo(-d / 2 - 0.08, 0); sh.lineTo(d / 2 + 0.08, 0); sh.lineTo(0, rh); sh.closePath(); const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: w + 0.1, bevelEnabled: false }), M(col)); m.rotation.y = Math.PI / 2; m.position.set(X(x0) - 0.05, z0, (y0 + y1) / 2); g.add(m); return m; };
  const LEAF = ['#3f7d3a', '#4a8a40', '#356f33', '#55953f', '#2f6b3a'];
  const tree = (g, x, y, s = 1, k = 0) => {   // trunk + a round crown of three blobs (broadleaf), every third one a conifer
    if (k % 3 === 0) { C(g, 0.06 * s, 0.09 * s, 0.4 * s, '#6b4f33', X(x), 0, y, {}, 0, 0, 6); for (let q = 0; q < 3; q++) { const c = new THREE.Mesh(new THREE.ConeGeometry((0.44 - q * 0.1) * s, (0.8 - q * 0.1) * s, 8), M(LEAF[(k + q) % 5])); c.position.set(X(x), (0.4 + 0.36 * q + 0.35) * s, y); g.add(c); } return; }
    C(g, 0.07 * s, 0.11 * s, 0.7 * s, '#6b4f33', X(x), 0, y, {}, 0, 0, 6);
    for (const [dx, dy, dz, r] of [[0, 1.05, 0, 0.5], [0.28, 0.85, 0.12, 0.36], [-0.26, 0.9, -0.14, 0.38]]) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 1), M(LEAF[(k + Math.round(dx * 10) + 5) % 5])); b.position.set(X(x) + dx * s, dy * s, y + dz * s); b.scale.y = 0.85; g.add(b); }
  };
  const bush = (g, x, y, s = 0.3) => { const m = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), M('#3f7f3a')); m.position.set(X(x), s * 0.8, y); m.scale.y = 0.8; g.add(m); };
  const lamp = (g, x, y, h = 1.25) => { C(g, 0.03, 0.04, h, '#64748b', X(x), 0, y, {}, 0, 0, 6); wb(g, 0.22, 0.05, 0.1, '#e2e8f0', X(x), h, y); };
  const car = (g, x, y, col, along = 'y', yaw = 0) => {   // a small car; `along` = the way its length points
    const c = new THREE.Group(); c.position.set(X(x), 0, y); if (along === 'x') c.rotation.y = Math.PI / 2; else c.rotation.y = yaw;
    B(c, 0.44, 0.17, 0.92, col, 0, 0.05, 0); B(c, 0.38, 0.15, 0.5, kit.mix(col, 1.15), 0, 0.2, -0.04); B(c, 0.39, 0.1, 0.34, '#bae6fd', 0, 0.22, -0.04); g.add(c); return c;
  };
  const WIN = [];   // every window / lamp head: rebuilt as ONE instanced mesh that glows at night
  const wb = (g, w, h, d, c, x, y, z) => { B(g, w, h, d, c, x, y, z); WIN.push([x, y + h / 2, z, w * 1.05, h * 1.05, Math.max(d, 0.06) * 1.7]); };
  /** windows on all four faces of a block */
  const facade = (g, x0, y0, x1, y1, floors, fh, z0 = 0, col = '#9ec9e8', step = 0.78, wW = 0.46) => {
    for (let f = 0; f < floors; f++) {
      const zz = z0 + f * fh + fh * 0.3;
      for (let x = x0 + 0.42; x < x1 - 0.3; x += step) { wb(g, wW, fh * 0.42, 0.05, col, X(x), zz, y1 + 0.02); wb(g, wW, fh * 0.42, 0.05, col, X(x), zz, y0 - 0.02); }
      for (let y = y0 + 0.42; y < y1 - 0.3; y += step) { wb(g, 0.05, fh * 0.42, wW, col, X(x1) + 0.02, zz, y); wb(g, 0.05, fh * 0.42, wW, col, X(x0) - 0.02, zz, y); }
    }
  };
  /** printed board (canvas texture on a plane) */
  const board = (g, text, w, h, x, y, z, bg, fg, ry = 0, sub = '') => {
    const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * (h / w)); const q = c.getContext('2d'); q.fillStyle = bg; q.fillRect(0, 0, c.width, c.height); q.fillStyle = fg; q.textAlign = 'center'; q.textBaseline = 'middle';
    let fs = Math.round(c.height * (sub ? 0.46 : 0.6)); q.font = `800 ${fs}px ${font}`; while (q.measureText(text).width > c.width * 0.92 && fs > 10) { fs -= 2; q.font = `800 ${fs}px ${font}`; }
    q.fillText(text, c.width / 2, sub ? c.height * 0.38 : c.height / 2); if (sub) { q.font = `600 ${Math.round(c.height * 0.22)}px ${font}`; q.fillStyle = 'rgba(255,255,255,.8)'; q.fillText(sub, c.width / 2, c.height * 0.76); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texs.push(t); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t })); m.position.set(X(x), z, y); m.rotation.y = ry; g.add(m); return m;
  };
  /** floating name tag (always faces the camera) */
  const tag = (text, x, y, z, col = '#0f766e') => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 120; const q = c.getContext('2d'); q.font = `700 54px ${font}`; const wd = Math.min(620, q.measureText(text).width + 56);
    q.fillStyle = col; q.beginPath(); q.roundRect((c.width - wd) / 2, 14, wd, 92, 46); q.fill(); q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(text, c.width / 2, 62, 600);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texs.push(t); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true })); sp.scale.set(wd / 120 * 0.9, 0.9, 1); sp.position.set(X(x), z, y); sp.renderOrder = 5; dyn.add(sp); return sp;
  };
  /** boom barrier: post + red/white arm that opens and closes; returns nothing (animated through ticks) */
  const boom = (x, y, ph = 0, lenArm = 1.5, dir = 1, vertical = false) => {
    const post = new THREE.Group(); post.position.set(X(x), 0, y); dyn.add(post); B(post, 0.3, 0.7, 0.3, '#cbd5e1', 0, 0, 0); B(post, 0.32, 0.06, 0.32, '#dc2626', 0, 0.7, 0); const arm = new THREE.Group(); arm.position.set(0, 0.6, 0); post.add(arm);
    for (let k = 0; k < 6; k++) B(arm, lenArm / 6, 0.07, 0.07, k % 2 ? '#f8fafc' : '#dc2626', dir * (lenArm / 12 + k * lenArm / 6), 0, 0);
    ticks.push((t) => { const open = Math.sqrt(Math.max(0, Math.sin(t / 3.8 + ph))); arm.rotation.z = dir * open * 1.2; });
  };

  /* ================================================================ ground, roads */
  const { XE, YE } = CAMPUS; const D = CAMPUS.D; const GX = L.world.GX; const GY = L.world.GY; const x0c = -1.0; const x1c = GX + 1.0; const y0c = -D - 1.0; const y1c = GY + 1.0;
  bx(stat, x0c, y0c, x1c, y1c, 0.1, '#6f9f4a', -0.1);                                       // lawn base
  bx(stat, -0.1, -D, XE, YE, 0.04, '#71a64d', -0.02);                                        // the campus itself
  { const c = document.createElement('canvas'); c.width = c.height = 256; const q = c.getContext('2d'); q.fillStyle = '#6f9f4a'; q.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { const v = hash(i, 3); q.fillStyle = v < 0.33 ? 'rgba(40,90,30,.28)' : v < 0.66 ? 'rgba(150,190,80,.25)' : 'rgba(30,70,25,.18)'; q.fillRect(hash(i, 7) * 256, hash(i, 11) * 256, 2 + hash(i, 5) * 3, 2 + hash(i, 13) * 3); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set((x1c - x0c) / 3.2, (y1c - y0c) / 3.2); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; texs.push(t);
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(x1c - x0c, y1c - y0c), new THREE.MeshStandardMaterial({ map: t, roughness: 1 })); gm.rotation.x = -Math.PI / 2; gm.position.set(X((x0c + x1c) / 2), 0.022, (y0c + y1c) / 2); gm.userData.ground = true; root.add(gm); }
  const [fy0, fy1] = L.road.front; const [ex0, ex1] = L.road.east;
  bx(stat, x0c, fy0, x1c, fy1, 0.04, '#3a414b', 0); bx(stat, ex0, y0c, ex1, y1c, 0.04, '#3a414b', 0);                            // public roads: front + east
  for (let x = x0c + 0.4; x < ex0 - 0.8; x += 1.8) flat(stat, x, (fy0 + fy1) / 2 - 0.04, x + 0.9, (fy0 + fy1) / 2 + 0.04, '#f8fafc', 0.05);
  for (let y = y0c + 0.4; y < fy0 - 0.8; y += 1.8) flat(stat, (ex0 + ex1) / 2 - 0.04, y, (ex0 + ex1) / 2 + 0.04, y + 0.9, '#f8fafc', 0.05);
  bx(stat, x0c, YE, ex0, fy0, 0.05, '#e5e7eb', 0); bx(stat, ex1 - 0.9, YE - 0.4, ex1, y0c, 0.05, '#e5e7eb', 0);                      // pavements
  for (const l of L.lanes) { flat(stat, l.x0, l.y0, l.x1, l.y1, '#4f5762', 0.03, 0.03); }                                           // campus lanes
  for (const l of L.lanes) { if (l.x1 - l.x0 > l.y1 - l.y0) { const my = (l.y0 + l.y1) / 2; for (let x = l.x0 + 0.3; x < l.x1 - 0.5; x += 1.3) flat(stat, x, my - 0.025, x + 0.55, my + 0.025, '#fde68a', 0.07, 0.01); } else { const mx = (l.x0 + l.x1) / 2; for (let y = l.y0 + 0.3; y < l.y1 - 0.5; y += 1.3) flat(stat, mx - 0.025, y, mx + 0.025, y + 0.55, '#fde68a', 0.07, 0.01); } }
  for (const a of L.aprons) flat(stat, a.x0, a.y0, a.x1, a.y1, '#4f5762', 0.035, 0.03);
  const isl = L.island; flat(stat, isl[0], isl[1], isl[2], isl[3], '#5f9e48', 0.04, 0.05); tree(stat, (isl[0] + isl[2]) / 2, (isl[1] + isl[3]) / 2, 0.8); bush(stat, isl[0] + 0.5, (isl[1] + isl[3]) / 2); bush(stat, isl[2] - 0.5, (isl[1] + isl[3]) / 2);
  for (const h of L.humps) { const hw = h.w / 2; B(stat, h.w, h.h, h.len, '#4f5762', X(h.x), 0.03, h.y0 + h.len / 2); for (let k = 0; k < 5; k++) B(stat, 0.2, 0.005, h.len, k % 2 ? '#facc15' : '#1f2937', X(h.x - hw + 0.25 + k * (h.w - 0.5) / 4), 0.03 + h.h, h.y0 + h.len / 2); }

  /* ================================================================ car parks */
  for (const lot of L.lots) {
    flat(stat, lot.x0, lot.y0, lot.x1, lot.y1, '#59616c', 0.03, 0.03);
    lot.rows.forEach((ry, ri) => {
      for (let x = lot.x0 + 0.1; x < lot.x1 - 0.5; x += 0.72) flat(stat, x, ry, x + 0.03, ry + 1.05, '#f8fafc', 0.06, 0.01);
      for (let x = lot.x0 + 0.38, k = 0; x < lot.x1 - 0.3; x += 0.72, k++) { const r = hash(Math.round(x * 10), Math.round(ry * 10)); if (r < 0.28) continue; if (lot.ems && ri === lot.emsAt) continue; car(stat, x, ry + 0.53, CAR_COLS[Math.floor(r * 97) % CAR_COLS.length]); }
    });
  }
  const sp = L.sidePark; flat(stat, sp.x0, sp.y0, sp.x1, sp.y1, '#59616c', 0.03, 0.03); for (let y = sp.y0 + 0.4; y < sp.y1 - 0.4; y += 0.78) if (hash(y * 7) > 0.3) car(stat, (sp.x0 + sp.x1) / 2, y, CAR_COLS[Math.floor(hash(y) * 97) % 10]);
  const bk = L.bikes; flat(stat, bk.x0, bk.y0 - 0.05, bk.x1, bk.y1, '#9ca3af', 0.04, 0.03);    // motorcycle parking, right behind the name wall
  for (let r = 0; r < 2; r++) for (let x = bk.x0 + 0.2; x < bk.x1 - 0.1; x += 0.28) { if (hash(x * 13, r) < 0.1) continue; const y = r ? bk.y1 - 0.2 : bk.y0 + 0.27; const col = CAR_COLS[Math.floor(hash(x * 5, r + 3) * 97) % 10]; B(stat, 0.09, 0.14, 0.34, col, X(x), 0.06, y); B(stat, 0.1, 0.05, 0.12, '#111827', X(x), 0.2, y - 0.03); B(stat, 0.04, 0.12, 0.04, '#94a3b8', X(x), 0.2, y + 0.12); }
  bx(stat, bk.x0, bk.y1 - 0.03, bk.x1, bk.y1 + 0.02, 0.1, '#f8fafc', 0.03);                    // the low white rail
  const gv = L.gravel; flat(stat, gv.x0, gv.y0, gv.x1, gv.y1, '#c9b38a', 0.03, 0.03); for (let y = gv.y0 + 0.5; y < gv.y1 - 0.7; y += 1.6) for (let x = gv.x0 + 0.4; x < gv.x1 - 0.6; x += 0.9) if (hash(x * 9, y * 9) > 0.62) car(stat, x, y, CAR_COLS[Math.floor(hash(x, y) * 97) % 10]);

  /* ================================================================ the two main buildings */
  const { er, main } = L.bld;
  { // emergency building (อาคารอุบัติเหตุฉุกเฉิน)
    bx(stat, er.x0, er.y0, er.x1, er.y1, er.h, '#f3f4f6'); bx(stat, er.x0 - 0.08, er.y0 - 0.08, er.x1 + 0.08, er.y1 + 0.08, 0.12, '#dc2626', er.h); bx(stat, er.x0 + 0.5, er.y0 + 0.5, er.x1 - 0.5, er.y1 - 0.5, 0.35, '#cbd5e1', er.h + 0.12);
    bx(stat, er.x0 + 0.05, er.y1, er.x1 - 0.05, er.y1 + 0.05, 0.12, '#dc2626', 1.0);          // red stripe
    facade(stat, er.x0, er.y0, er.x1, er.y1, 3, 1.1, 0.15, '#9ec9e8');
    B(stat, 1.1, 1.2, 0.05, '#7dd3fc', X(er.door[0]), 0.0, er.y1 + 0.03); bx(stat, er.door[0] - 1.2, er.y1, er.door[0] + 1.2, er.y1 + 0.95, 0.1, '#dc2626', 1.35);   // door + canopy
    for (const dx of [-1.0, 1.0]) B(stat, 0.07, 1.35, 0.07, '#94a3b8', X(er.door[0] + dx), 0, er.y1 + 0.9);
    B(stat, 0.8, 0.22, 0.05, '#dc2626', X(er.c[0]), er.h - 0.45, er.y1 + 0.04); B(stat, 0.22, 0.8, 0.05, '#dc2626', X(er.c[0]), er.h - 0.74, er.y1 + 0.04);
    tag('อาคารอุบัติเหตุฉุกเฉิน', er.c[0], er.c[1], er.h + 1.0, '#dc2626');
  }
  { // outpatient building (อาคารผู้ป่วยนอก): tall middle block + a 3-floor wing each side, canopy over the drive-through
    const wwd = 2.2; bx(stat, main.x0, main.y0, main.x0 + wwd, main.y1, 3.4, '#eef2f7'); bx(stat, main.x1 - wwd, main.y0, main.x1, main.y1, 3.4, '#eef2f7'); bx(stat, main.x0 + wwd, main.y0, main.x1 - wwd, main.y1, main.h, '#f8fafc');
    for (const [a, b, h] of [[main.x0 - 0.08, main.x0 + wwd + 0.08, 3.4], [main.x1 - wwd - 0.08, main.x1 + 0.08, 3.4], [main.x0 + wwd - 0.08, main.x1 - wwd + 0.08, main.h]]) bx(stat, a, main.y0 - 0.08, b, main.y1 + 0.08, 0.14, '#2b9a8e', h);
    facade(stat, main.x0, main.y0, main.x0 + wwd, main.y1, 3, 1.1, 0.2); facade(stat, main.x1 - wwd, main.y0, main.x1, main.y1, 3, 1.1, 0.2); facade(stat, main.x0 + wwd, main.y0, main.x1 - wwd, main.y1, 5, 1.0, 0.2, '#9ec9e8', 0.66, 0.38);
    for (let i = 0; i < 3; i++) { const cc = main.x0 + wwd + 0.9 + i * 1.2; cyl(stat, 0.05, 1.6, '#cbd5e1', cc, main.y1 + 0.0, 0); }
    B(stat, 2.4, 1.55, 0.06, '#7dd3fc', X(main.door[0]), 0.0, main.y1 + 0.04);
    const cp = L.canopy; bx(stat, cp.x0, cp.y0, cp.x1, cp.y1, 0.1, '#2b9a8e', 1.55); for (const [x, y] of [[cp.x0 + 0.12, cp.y0 + 0.12], [cp.x1 - 0.12, cp.y0 + 0.12], [cp.x0 + 0.12, cp.y1 - 0.12], [cp.x1 - 0.12, cp.y1 - 0.12]]) cyl(stat, 0.06, 1.55, '#cbd5e1', x, y, 0, 8);
    board(stat, HOSPITAL_NAME, 3.0, 0.5, main.door[0], main.y1 + 0.06, main.h + 0.0, '#0f766e', '#ffffff'); stat.children[stat.children.length - 1].position.y = main.h + 0.4;
    B(stat, 0.3, 0.9, 0.12, '#ef4444', X(main.door[0]), main.h + 0.55, main.y1 - 0.3); B(stat, 0.9, 0.3, 0.12, '#ef4444', X(main.door[0]), main.h + 0.85, main.y1 - 0.3);
    tag('อาคารผู้ป่วยนอก', main.c[0], main.c[1], main.h + 2.3);
  }

  /* ================================================================ inpatient towers + the connecting walkway */
  for (const t of L.towers) {
    const H = t.fl * t.fh; bx(stat, t.x0, t.y0, t.x1, t.y1, H, t.wall); bx(stat, t.x0 - 0.1, t.y0 - 0.1, t.x1 + 0.1, t.y1 + 0.1, 0.14, t.trim, H); bx(stat, t.x0 + 0.5, t.y0 + 0.5, t.x1 - 0.5, t.y1 - 0.5, 0.4, '#94a3b8', H + 0.14);
    for (let f = 0; f < t.fl; f++) { const zz = f * t.fh + 0.15;
      if (t.kind === 'balcony') { bx(stat, t.x0 - 0.18, t.y1, t.x1 + 0.02, t.y1 + 0.2, 0.05, '#f1e6cf', zz + 0.02); bx(stat, t.x1, t.y0, t.x1 + 0.2, t.y1 + 0.2, 0.05, '#f1e6cf', zz + 0.02); }
      else { for (let x = t.x0 + 0.2; x < t.x1; x += 0.5) B(stat, 0.08, t.fh * 0.7, 0.12, t.trim, X(x), zz, t.y1 + 0.05); for (let y = t.y0 + 0.2; y < t.y1; y += 0.5) B(stat, 0.12, t.fh * 0.7, 0.08, t.trim, X(t.x1) + 0.05, zz, y); } }
    facade(stat, t.x0, t.y0, t.x1, t.y1, t.fl, t.fh, 0.18, '#9ec9e8', 0.62, 0.32);
    tag(t.name, (t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2, H + 1.4, t.trim);
  }
  { const c = L.corr; const z = c.z; const hw = c.hw;   // two storeys on columns: ground walkway + covered deck
    const legs = [[c.ax - hw, c.yS, c.ax + hw, c.yE], [c.xL, c.yj - 0.6, c.ax - hw, c.yj + 0.6], [c.ax + hw, c.yj - 0.6, c.xR, c.yj + 0.6], [c.ax + hw, c.yj2 - 0.6, c.xR2, c.yj2 + 0.6]];
    for (const [a, b, cc, d] of legs) { bx(stat, a, b, cc, d, 0.08, '#cbd5e1', 0.02); bx(stat, a, b, cc, d, 0.1, '#94a3b8', z); bx(stat, a - 0.04, b - 0.04, cc + 0.04, d + 0.04, 0.08, '#475569', z + 0.82); bx(stat, a, b, cc, d, 0.5, '#bae6fd', z + 0.1, { t: 1 });
      const lenX = cc - a; const lenY = d - b; if (lenY > lenX) for (let y = b + 0.4; y < d; y += 1.8) for (const x of [a + 0.06, cc - 0.06]) cyl(stat, 0.05, z, '#94a3b8', x, y, 0, 6); else for (let x = a + 0.4; x < cc; x += 1.8) for (const y of [b + 0.06, d - 0.06]) cyl(stat, 0.05, z, '#94a3b8', x, y, 0, 6); }
  }

  /* ================================================================ name wall, hedges, lamps */
  { const s = L.sign; bx(stat, s.x0, s.y, s.x0 + s.w, s.y + 0.18, 1.1, '#0f766e', 0); board(stat, HOSPITAL_NAME, s.w - 0.1, 0.5, s.x0 + s.w / 2, s.y + 0.2, 0.62, '#0f766e', '#ffffff', 0, 'ยินดีต้อนรับ'); bx(stat, s.x0 - 0.05, s.y - 0.05, s.x0 + s.w + 0.05, s.y + 0.23, 0.1, '#e2e8f0', 1.1); }
  const gapsF = [[L.sign.gap[0], L.sign.gap[1]], [L.entry[0] - 1.3, L.entry[0] + 1.3], [8.0, 9.7]];
  for (let x = 0.4; x < XE - 0.4; x += 0.85) if (!gapsF.some(([a, b]) => x > a && x < b)) bush(stat, x, YE + 0.05, 0.34);
  for (let y = -D + 0.6; y < YE; y += 0.85) { if (y > L.rear.y[0] - 0.4 && y < L.rear.y[1] + 0.4) continue; if (L.lanes.some((l) => l.x1 >= XE - 0.2 && y > l.y0 && y < l.y1)) continue; bush(stat, XE - 0.15, y, 0.34); }
  for (let x = 1; x < XE; x += 4.2) lamp(stat, x, YE + 0.9); for (let y = -D + 2; y < YE; y += 5) lamp(stat, XE + 1.0, y);

  /* ================================================================ the construction site (new building, fenced, with cranes) */
  { const s = L.site; const sx0 = s.x0; const sx1 = s.x1; const sy0 = s.y0; const sy1 = s.y1;
    flat(stat, sx0, sy0, sx1, sy1, '#cbbd9d', 0.03, 0.03); flat(stat, s.gate[0], sy1 - 0.1, s.gate[1], sy1 + 0.8, '#9ca3af', 0.035, 0.03);
    // hoarding: white corrugated panels, a south gate with an arch, blue + yellow boards
    const fh = 0.5; const fen = (a, b, c, d) => bx(stat, a, b, c, d, fh, '#f1f5f9', 0);
    fen(sx0, sy0, sx1, sy0 + 0.05); fen(sx0, sy0, sx0 + 0.05, sy1); fen(sx1 - 0.05, sy0, sx1, sy1); fen(sx0, sy1 - 0.05, s.gate[0], sy1); fen(s.gate[1], sy1 - 0.05, sx1, sy1);
    bx(stat, sx0, sy0, sx1, sy0 + 0.05, 0.07, '#f59e0b', fh); bx(stat, s.gate[0] - 0.05, sy1 - 0.1, s.gate[0] + 0.05, sy1 + 0.0, 0.9, '#475569'); bx(stat, s.gate[1] - 0.05, sy1 - 0.1, s.gate[1] + 0.05, sy1 + 0.0, 0.9, '#475569'); bx(stat, s.gate[0], sy1 - 0.1, s.gate[1], sy1, 0.12, '#f59e0b', 0.85);
    board(stat, 'ก่อสร้างอาคารใหม่', 1.3, 0.34, (s.gate[0] + s.gate[1]) / 2, sy1 + 0.0, 1.05, '#f59e0b', '#1f2937');
    board(stat, 'ป้ายโครงการ', 1.0, 0.5, sx0 + 1.0, sy1 + 0.02, 0.5, '#2563eb', '#ffffff'); board(stat, 'SAFETY FIRST', 0.9, 0.3, sx1 - 0.9, sy1 + 0.02, 0.4, '#facc15', '#1f2937');
    // the building frame (X 1.85–5.05, Y 0.5–5.5 in site coordinates; 5 floors, columns 4 × 6, slabs, stair/lift core, brick infill, green net, hoist)
    const bx0 = 1.85 + s.dx; const bx1 = 5.05 + s.dx; const by0 = 0.5 + s.dy - 4.0; const by1 = 5.5 + s.dy - 4.0; const fl = 5; const sfh = 0.78;
    for (let f = 0; f <= fl; f++) { const full = f <= 4 ? 1 : 0; bx(stat, bx0, by0, bx1 - (full ? 0 : 1.2), by1 - (full ? 0 : 1.6), 0.08, '#b6bcc6', f * sfh); }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) { const x = bx0 + 0.1 + i * (bx1 - bx0 - 0.2) / 3; const y = by0 + 0.1 + j * (by1 - by0 - 0.2) / 5; const top = (i === 3 || j === 5) ? 4 : 5; B(stat, 0.1, top * sfh, 0.1, '#aab1bb', X(x), 0, y); }
    bx(stat, bx0 + 0.1, by0 + 0.1, bx0 + 0.75, by0 + 0.85, fl * sfh + 0.3, '#8b95a3', 0);                         // stair + lift core
    for (let f = 0; f < 2; f++) { bx(stat, bx0, by0, bx1, by0 + 0.06, sfh - 0.08, '#c2603f', f * sfh + 0.08); bx(stat, bx0, by0, bx0 + 0.06, by1, sfh - 0.08, '#c2603f', f * sfh + 0.08); }
    for (let f = 2; f < 4; f++) { bx(stat, bx0 + 0.02, by1 - 0.02, bx1 - 0.02, by1 + 0.06, sfh - 0.08, '#4ade80', f * sfh + 0.08, { t: 1 }); bx(stat, bx1 - 0.02, by0, bx1 + 0.06, by1, sfh - 0.08, '#4ade80', f * sfh + 0.08, { t: 1 }); }   // safety net on the two faces you see
    bx(stat, bx1 + 0.1, by1 - 0.5, bx1 + 0.4, by1 - 0.2, 4 * sfh + 0.4, '#f59e0b', 0); for (let f = 0; f < 4; f++) bx(stat, bx1 + 0.1, by1 - 0.5, bx1 + 0.4, by1 - 0.2, 0.04, '#475569', f * sfh + 0.4);   // hoist
    for (let k = 0; k < 7; k++) B(stat, 0.025, 0.28, 0.025, '#c2410c', X(bx0 + 0.3 + k * 0.2), 5 * sfh + 0.06, by0 + 0.4 + (k % 2) * 0.5);   // rebar sticking out of the top
    // earth mound, material piles, container office
    const mound = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.5, 9), M('#a98d63')); mound.position.set(X(sx1 - 1.3), 0.25, sy1 - 1.0); mound.scale.set(1.3, 1, 1); stat.add(mound);
    bx(stat, sx0 + 0.3, sy1 - 1.4, sx0 + 1.4, sy1 - 0.7, 0.45, '#2563eb', 0); bx(stat, sx0 + 0.3, sy1 - 1.4, sx0 + 1.4, sy1 - 0.7, 0.05, '#1e3a8a', 0.45);
    for (let k = 0; k < 4; k++) bx(stat, sx0 + 0.3 + k * 0.28, sy0 + 0.4, sx0 + 0.5 + k * 0.28, sy0 + 1.3, 0.18, '#9ca3af', 0);   // steel / formwork stacks
    for (const [cx, cy] of [[sx0 + 0.4, sy1 - 1.8], [sx1 - 0.5, sy0 + 0.8], [s.gate[1] + 0.2, sy1 + 0.5]]) { C(dyn, 0.08, 0.12, 0.3, '#f97316', X(cx), 0, cy, {}, 0, 0, 8); }   // cones
    // tower crane (mast + rotating jib + counter-weight + hook) and a mobile crane
    const tcx = 6.05 + s.dx; const tcy = 1.2 + s.dy - 4.0; const mast = new THREE.Group(); mast.position.set(X(tcx), 0, tcy); stat.add(mast); for (let k = 0; k < 8; k++) { B(mast, 0.2, 0.7, 0.2, k % 2 ? '#f59e0b' : '#facc15', 0, k * 0.7, 0); }
    const jib = new THREE.Group(); jib.position.set(X(tcx), 5.6, tcy); dyn.add(jib); B(jib, 4.6, 0.16, 0.16, '#f59e0b', 0.6, 0, 0); B(jib, 1.0, 0.45, 0.4, '#475569', -1.6, -0.1, 0); B(jib, 0.28, 0.4, 0.28, '#1f2937', 0, 0.16, 0); C(jib, 0.01, 0.01, 1.4, '#374151', 2.2, -1.4, 0, {}, 0, 0, 4); B(jib, 0.18, 0.14, 0.18, '#ef4444', 2.2, -1.5, 0);
    ticks.push((t) => { jib.rotation.y = -0.9 + Math.sin(t * 0.25) * 0.55; });
    const mc = new THREE.Group(); mc.position.set(X(sx0 + 0.9), 0, sy0 + 1.8); mc.rotation.y = 0.5; stat.add(mc); B(mc, 0.5, 0.2, 1.1, '#facc15', 0, 0.12, 0); B(mc, 0.4, 0.22, 0.3, '#fde047', 0, 0.32, 0.4); const boomA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.7), M('#f59e0b')); boomA.position.set(0, 1.0, -0.25); boomA.rotation.x = -0.9; mc.add(boomA);
    const dg = new THREE.Group(); dg.position.set(X(sx1 - 1.4), 0, sy0 + 1.6); dg.rotation.y = -0.7; stat.add(dg); B(dg, 0.55, 0.22, 0.9, '#f59e0b', 0, 0.1, 0); B(dg, 0.5, 0.2, 0.3, '#fde047', 0, 0.32, 0.2); const dar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.9), M('#d97706')); dar.position.set(0, 0.55, -0.7); dar.rotation.x = 0.5; dg.add(dar);   // excavator
    const tp = new THREE.Group(); tp.position.set(X(s.gate[0] - 0.7), 0, sy1 + 0.9); tp.rotation.y = 0.2; stat.add(tp); B(tp, 0.55, 0.18, 1.25, '#f97316', 0, 0.12, 0); B(tp, 0.5, 0.3, 0.4, '#fb923c', 0, 0.3, 0.4);   // tipper
    tag('อาคารกำลังก่อสร้าง', (bx0 + bx1) / 2, (by0 + by1) / 2, 5 * sfh + 1.8, '#d97706');
  }

  /* ================================================================ the back of the hospital */
  const bk2 = L.back;
  { const w = bk2.ward; bx(stat, w.x0, w.y0, w.x1, w.y1, w.h, '#f1e7cd'); bx(stat, w.x0 - 0.08, w.y0 - 0.08, w.x1 + 0.08, w.y1 + 0.08, 0.1, '#e5d6ae', w.h); hip(stat, w.x0 - 0.2, w.y0 - 0.2, w.x1 + 0.2, w.y1 + 0.2, 1.05, '#b3302a', w.h + 0.1);
    facade(stat, w.x0, w.y0, w.x1, w.y1, 3, 0.62, 0.1, '#8fc1de', 0.9, 0.44); for (let k = 0; k < 4; k++) B(stat, 0.3, 0.2, 0.18, '#e5e7eb', X(w.x0 + 1.4 + k * 1.9), 0.9, w.y1 + 0.1);   // aircon units
    bx(stat, 14.4, w.y1, 17.6, w.y1 + 0.9, 0.08, '#b3302a', 0.85); for (const x of [14.5, 17.5]) cyl(stat, 0.06, 0.85, '#e2e8f0', x, w.y1 + 0.82, 0, 6); B(stat, 0.7, 0.95, 0.05, '#7dd3fc', X(16), 0, w.y1 + 0.03);   // porch
    board(stat, w.name, 2.3, 0.4, 16, w.y1 + 0.05, w.h + 0.05, '#0891b2', '#ffffff'); tag('วอร์ดเด็ก (ตึกเก่า)', (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, w.h + 2.0, '#be185d'); }
  { const d = bk2.dorm; bx(stat, d.x0, d.y0, d.x1, d.y1, d.h, '#e9d5ff'); bx(stat, d.x0 - 0.08, d.y0 - 0.08, d.x1 + 0.08, d.y1 + 0.08, 0.14, '#7c3aed', d.h); facade(stat, d.x0, d.y0, d.x1, d.y1, 4, 0.62, 0.12, '#93c5fd', 0.8, 0.4);
    for (const x of [d.x0 + 1.0, d.x0 + 2.0]) cyl(stat, 0.28, 0.5, '#94a3b8', x, d.y0 + 0.9, d.h + 0.14, 10); bx(stat, d.x1 - 2.2, d.y0 + 0.6, d.x1 - 1.2, d.y0 + 1.4, 0.4, '#cbd5e1', d.h + 0.14);
    board(stat, d.name, 1.5, 0.4, (d.x0 + d.x1) / 2, d.y1 + 0.05, d.h - 0.35, '#7c3aed', '#ffffff'); tag('หอพัก', (d.x0 + d.x1) / 2, (d.y0 + d.y1) / 2, d.h + 1.6, '#7c3aed'); }
  { const c = bk2.coop; bx(stat, c.x0, c.y0, c.x1, c.y1, c.h, '#e8eef5'); gable(stat, c.x0 - 0.1, c.y0, c.x1 + 0.1, c.y1, 0.7, '#3a414b', c.h); bx(stat, c.x0 + 0.1, c.y1, c.x1 - 0.1, c.y1 + 0.05, 0.18, '#16a34a', 0.9);   // dairy co-op (moved to the west)
    for (let x = c.x0 + 0.5; x < c.x1 - 0.4; x += 1.2) B(stat, 0.55, 0.5, 0.05, '#9ec9e8', X(x), 0.5, c.y1 + 0.03); B(stat, 0.9, 0.9, 0.05, '#7dd3fc', X(c.x0 + 0.5), 0, c.y1 + 0.03);
    for (const x of [c.x1 + 0.45, c.x1 + 1.25]) { cyl(stat, 0.35, 1.9, '#e5e7eb', x, c.y0 + 0.6, 0, 12); cone(stat, 0.38, 0.3, '#9ca3af', x, c.y0 + 0.6, 1.9, 12); }   // silos
    const tk = new THREE.Group(); tk.position.set(X(c.x0 + 2.0), 0, c.y1 + 0.9); tk.rotation.y = Math.PI / 2; stat.add(tk); B(tk, 0.5, 0.18, 1.5, '#475569', 0, 0.1, 0); C(tk, 0.28, 0.28, 1.2, '#e5e7eb', 0, 0.3, -0.1, {}, Math.PI / 2, 0, 12); B(tk, 0.5, 0.4, 0.4, '#16a34a', 0, 0.12, 0.8);   // milk tanker
    board(stat, c.name, 2.6, 0.34, (c.x0 + c.x1) / 2, c.y1 + 0.07, c.h + 0.0, '#16a34a', '#ffffff'); tag('สหกรณ์โคนมแม่โจ้', (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, c.h + 1.8, '#16a34a'); }
  for (const p of bk2.ponds) { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28), M('#5aa9d6')); m.rotation.x = -Math.PI / 2; m.scale.set(p.rx, p.ry, 1); m.position.set(X(p.c[0]), 0.05, p.c[1]); stat.add(m); const r = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.1, 28), M('#8a7a55')); r.rotation.x = -Math.PI / 2; r.scale.set(p.rx, p.ry, 1); r.position.set(X(p.c[0]), 0.055, p.c[1]); stat.add(r);
    for (let k = 0; k < 4; k++) { const rx = p.c[0] + (hash(k, p.k) - 0.5) * p.rx * 2.1; B(stat, 0.03, 0.4, 0.03, '#6b8e3a', X(rx), 0.05, p.c[1] + p.ry * (k % 2 ? 1.05 : -1.05)); } }   // ponds + reeds
  for (const p of bk2.plots) { bx(stat, p.x0, p.y0, p.x1, p.y1, 0.05, '#7a5a3a', 0); for (let y = p.y0 + 0.2; y < p.y1 - 0.1; y += 0.34) bx(stat, p.x0 + 0.12, y, p.x1 - 0.12, y + 0.16, 0.09, p.col, 0.05); }   // vegetable beds
  for (const s of bk2.sheds) { bx(stat, s.x0, s.y0, s.x1, s.y1, s.h, s.col); gable(stat, s.x0 - 0.05, s.y0, s.x1 + 0.05, s.y1, 0.3, '#4f5762', s.h); }
  flat(stat, bk2.lot.x0, bk2.lot.y0, bk2.lot.x1, bk2.lot.y1, '#59616c', 0.03, 0.03); for (let x = bk2.lot.x0 + 0.5; x < bk2.lot.x1 - 0.3; x += 0.72) if (hash(x * 3, 9) > 0.3) car(stat, x, bk2.lot.rows[0] + 0.1, CAR_COLS[Math.floor(hash(x, 4) * 97) % 10]);
  for (const t of bk2.trees) tree(stat, t.x, t.y, t.s, Math.round(t.x * 3));
  { const f = bk2.fence; const rail = (a, b, c, d) => { bx(stat, a, b, c, d, 0.03, '#94a3b8', 0.4); bx(stat, a, b, c, d, 0.03, '#94a3b8', 0.12); }; const [gx0, gx1] = [bk2.exit.x0, bk2.exit.x1];   // wire fence round the back and the west edge (a gap at the exit)
    rail(f.x0, f.y0, f.x0 + 0.03, f.y1); rail(f.x0, f.y0, gx0, f.y0 + 0.03); rail(gx1, f.y0, f.x1, f.y0 + 0.03); for (let y = f.y0; y < f.y1; y += 1.4) B(stat, 0.05, 0.5, 0.05, '#64748b', X(f.x0), 0, y); for (let x = f.x0; x < f.x1; x += 1.4) if (x < gx0 - 0.2 || x > gx1 + 0.2) B(stat, 0.05, 0.5, 0.05, '#64748b', X(x), 0, f.y0); }
  { const e = bk2.exit; const cx = (e.x0 + e.x1) / 2; bx(stat, e.x0 - 0.4, e.y + 0.55, e.x0 - 0.05, e.y + 1.0, 0.8, '#e2e8f0', 0); bx(stat, e.x0 - 0.45, e.y + 0.5, e.x0 + 0.0, e.y + 1.05, 0.08, '#dc2626', 0.8);   // exit booth
    boom(e.x0, e.y, 0, e.x1 - e.x0, 1); board(stat, 'ทางออกด้านหลัง', 1.2, 0.3, e.x0 - 1.0, e.y + 0.1, 0.95, '#dc2626', '#ffffff'); tag('ทางออกด้านหลัง (ไม้กั้น)', cx, e.y, 1.5, '#dc2626'); lamp(stat, e.x1 + 0.4, e.y + 0.6); lamp(stat, e.x0 - 0.6, e.y - 0.6); }
  for (const g of L.gates) { bx(stat, g.booth - 0.15, g.y - 0.4, g.booth + 0.25, g.y + 0.0, 0.8, '#e2e8f0', 0); bx(stat, g.booth - 0.2, g.y - 0.45, g.booth + 0.3, g.y + 0.05, 0.08, '#dc2626', 0.8); boom(g.x0, g.y, 1.5, g.x1 - g.x0, 1); board(stat, 'เฉพาะเจ้าหน้าที่', 1.1, 0.26, g.sx + 0.9, g.y + 0.6, 0.9, '#475569', '#ffffff'); }

  /* ================================================================ life: cars on the roads (the flat view's drive routes), the ambulance's beacon */
  L.drives.forEach((path, i) => {
    const pts = path.map(([x, y]) => new THREE.Vector3(X(x), 0, y)); const seg = []; let total = 0; for (let k = 1; k < pts.length; k++) { const l = pts[k].distanceTo(pts[k - 1]); seg.push(l); total += l; }
    const c = car(dyn, 0, 0, CAR_COLS[(i * 3 + 1) % CAR_COLS.length]); const sp0 = 1.1 + (i % 3) * 0.25; const off = (i * 7.3) % total;
    ticks.push((t) => { let d = (t * sp0 + off) % total; let k = 0; while (k < seg.length - 1 && d > seg[k]) { d -= seg[k]; k++; } const f = Math.min(1, d / seg[k]); const a = pts[k]; const b = pts[k + 1]; c.position.set(a.x + (b.x - a.x) * f, 0, a.z + (b.z - a.z) * f); c.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); });
  });
  { const lot = L.lots[0]; if (lot.ems) { const x = lot.x0 + 0.38 + lot.emsAt * 0.72; const amb = new THREE.Group(); amb.position.set(X(lot.x0 + 3.2), 0, lot.rows[0] + 0.55); dyn.add(amb); B(amb, 0.5, 0.3, 1.1, '#f8fafc', 0, 0.06, 0); B(amb, 0.52, 0.06, 0.4, '#dc2626', 0, 0.18, 0.1); const r = B(amb, 0.2, 0.06, 0.1, '#ef4444', -0.1, 0.36, -0.2, { e: 0.1 }); const bl = B(amb, 0.2, 0.06, 0.1, '#3b82f6', 0.1, 0.36, -0.2, { e: 0.1 }); r.material = r.material.clone(); bl.material = bl.material.clone();
      ticks.push((t) => { const on = Math.floor(t * 4) % 2 === 0; r.material.emissiveIntensity = on ? 1.4 : 0.1; bl.material.emissiveIntensity = on ? 0.1 : 1.4; }); void x; } }


  /* ================================================================ colour + life: flowers, flag, pavilion, fountain, people, clouds, birds, butterflies */
  const FLOWER = ['#ff5ea8', '#ffd93b', '#ff7a3d', '#ffffff', '#c084fc', '#ff4d4d'];
  const bed = (x0, y0, x1, y1, n, seed) => { for (let i = 0; i < n; i++) { const x = x0 + hash(i, seed) * (x1 - x0); const y = y0 + hash(i, seed + 5) * (y1 - y0); const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), M(FLOWER[Math.floor(hash(i, seed + 9) * 6)])); m.position.set(X(x), 0.1, y); stat.add(m); B(stat, 0.02, 0.07, 0.02, '#3f9b3a', X(x), 0.03, y); } };
  bed(0.6, YE - 1.0, 8.0, YE - 0.45, 46, 1); bed(15.2, YE - 1.0, 23.5, YE - 0.45, 40, 2); bed(1.0, 3.0, 7.0, 10.5, 40, 3); bed(9.8, 8.9, 16.0, 10.7, 30, 4); bed(isl[0] + 0.2, isl[1] + 0.1, isl[2] - 0.2, isl[3] - 0.1, 20, 5); bed(bk2.lot.x0, -13.6, 17, -12.0, 24, 6);
  for (const [x, y] of [[main.x0 - 0.5, main.y1 + 0.5], [main.x1 + 0.5, main.y1 + 0.5], [er.x0 - 0.5, er.y1 + 0.5]]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), M('#2fbf5b')); b.position.set(X(x), 0.28, y); b.scale.y = 0.8; stat.add(b); }
  { // Thai pavilion (ศาลา) on the front lawn
    const px0 = 12.2; const px1 = 14.0; const py0 = 9.3; const py1 = 10.3; bx(stat, px0, py0, px1, py1, 0.08, '#d6b98a', 0); for (const [x, y] of [[px0 + 0.1, py0 + 0.1], [px1 - 0.1, py0 + 0.1], [px0 + 0.1, py1 - 0.1], [px1 - 0.1, py1 - 0.1]]) cyl(stat, 0.05, 0.75, '#fef3c7', x, y, 0.08, 6); hip(stat, px0 - 0.15, py0 - 0.15, px1 + 0.15, py1 + 0.15, 0.55, '#d9482b', 0.83); B(stat, 0.9, 0.04, 0.4, '#8b5a2b', X((px0 + px1) / 2), 0.2, (py0 + py1) / 2); }
  { // Thai flag
    const fx = 15.0; const fyy = YE - 0.2; C(stat, 0.025, 0.035, 2.2, '#cbd5e1', X(fx), 0, fyy, {}, 0, 0, 6); const fl = new THREE.Group(); fl.position.set(X(fx) + 0.02, 1.95, fyy); dyn.add(fl);
    [['#e11d48', 0.06], ['#ffffff', 0.06], ['#1d4ed8', 0.12], ['#ffffff', 0.06], ['#e11d48', 0.06]].reduce((yy, [c, h]) => { B(fl, 0.62, h, 0.015, c, 0.31, yy, 0); return yy - h; }, 0.18);
    ticks.push((t) => { fl.rotation.y = Math.sin(t * 2.2) * 0.14; fl.rotation.z = Math.sin(t * 3.1) * 0.03; }); }
  { // fountain with a jumping spray
    const fx = 15.4; const fyy = 9.8; cyl(stat, 0.42, 0.16, '#e2e8f0', fx, fyy, 0, 16); cyl(stat, 0.36, 0.17, '#38bdf8', fx, fyy, 0, 16); cyl(stat, 0.07, 0.5, '#cbd5e1', fx, fyy, 0.16, 8);
    const drops = []; for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), M('#bae6fd')); dyn.add(m); drops.push(m); }
    ticks.push((t) => drops.forEach((m, i) => { const ph = (t * 0.9 + i / 10) % 1; const a = (i / 10) * 6.283; const r = 0.28 * Math.sin(ph * Math.PI); m.position.set(X(fx) + Math.cos(a) * r, 0.66 + 0.5 * Math.sin(ph * Math.PI), fyy + Math.sin(a) * r); })); }
  { // sprinkler-like swaying flowers' butterflies
    const bf = []; for (let i = 0; i < 7; i++) { const g = new THREE.Group(); const c = ['#fde047', '#fb7185', '#60a5fa', '#f97316'][i % 4]; const w1 = B(g, 0.1, 0.01, 0.09, c, -0.05, 0, 0); const w2 = B(g, 0.1, 0.01, 0.09, c, 0.05, 0, 0); dyn.add(g); bf.push([g, w1, w2, 2 + hash(i, 1) * 4, 2 + hash(i, 2) * 5, 1 + hash(i, 3) * 1.6, 5.5 + hash(i, 4) * 3.5, hash(i, 5) * 6]); }
    ticks.push((t) => bf.forEach(([g, w1, w2, cx, cz, r, h, ph]) => { const a = t * 0.6 + ph; g.position.set(X(cx + 2.0 * (ph % 3)) + Math.cos(a) * r, 0.5 + 0.25 * Math.sin(t * 1.7 + ph), cz + (ph % 4) * 1.6 + Math.sin(a * 1.3) * r * 0.8); g.rotation.y = -a; w1.rotation.z = Math.sin(t * 22 + ph) * 0.9; w2.rotation.z = -w1.rotation.z; void h; })); }
  { // clouds drifting over the campus + a few birds
    const clouds = []; for (let i = 0; i < 7; i++) { const g = new THREE.Group(); for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.7 + hash(i, k) * 0.5, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.93 })); m.position.set(k * 1.4 - 2, hash(i, k + 7) * 0.5, hash(i, k + 3) * 1.2); m.scale.y = 0.55; g.add(m); } g.position.set(-30 + i * 11, 26 + (i % 3) * 3, -58 + (i * 13) % 40); g.userData.sp = 0.35 + hash(i, 9) * 0.35; g.userData.x0 = g.position.x + 40; dyn.add(g); clouds.push(g); }
    ticks.push((t) => clouds.forEach((g) => { g.position.x = ((g.userData.x0 + t * g.userData.sp * 0.9) % 90) - 40; }));
    const birds = []; for (let i = 0; i < 5; i++) { const g = new THREE.Group(); const w1 = B(g, 0.6, 0.03, 0.18, '#ffffff', -0.3, 0, 0); const w2 = B(g, 0.6, 0.03, 0.18, '#ffffff', 0.3, 0, 0); dyn.add(g); birds.push([g, w1, w2, i]); }
    ticks.push((t) => birds.forEach(([g, w1, w2, i]) => { const a = t * (0.22 + i * 0.03) + i * 1.3; g.position.set(Math.cos(a) * (9 + i * 2.2), 7.5 + Math.sin(t + i) * 0.5, -6 + Math.sin(a) * (11 + i * 1.5)); g.rotation.y = -a; w1.rotation.z = Math.sin(t * 9 + i) * 0.5; w2.rotation.z = -w1.rotation.z; })); }
  { // people: patients, relatives, doctors, nurses, staff, workers walking the real paths (to and fro); the deck people walk on the upper floor
    const P = L.paths; const front = [[1.0, YE + 0.35], [XE - 1.0, YE + 0.35]]; const ROLES = ['admin', 'head', 'officer', 'committee', 'researcher', 'user'];
    const routes = [[P.gA, 0.1], [P.gB, 0.1], [P.gC, 0.1], [P.gD, 0.1], [P.deckA, L.corr.z + 0.1], [P.deckB, L.corr.z + 0.1], [P.deckC, L.corr.z + 0.1], [P.deckD, L.corr.z + 0.1], [P.toEr, 0.05], [P.lotE, 0.05], [P.bikeW, 0.05], [P.inA, 0.1], [P.inB, 0.1], [front, 0.05], [P.s1, 0.05], [P.s2, 0.05], [P.s3, 0.05], [P.s5, 0.05],
      [[[main.door[0] - 1.5, main.y1 + 0.7], [main.door[0] + 1.5, main.y1 + 0.7]], 0.05], [[[er.door[0] - 1.5, er.y1 + 0.7], [er.door[0] + 1.5, er.y1 + 0.7]], 0.05], [[[11.0, -22.4 + 5.0], [20, -22.4 + 5.0]], 0.05], [[[2.0, -17.0], [6.5, -17.0]], 0.05], [[[12, -24.0], [21, -24.0]], 0.05]];
    const walkers = [];
    routes.forEach(([pts, z], ri) => { if (!pts || pts.length < 2) return; for (let n = 0; n < (ri < 14 ? 2 : 1); n++) {
      const kind = ['nurse', 'doctor', 'patient', '', 'patient'][(ri + n) % 5]; const role = kind ? '' : ROLES[(ri + n) % ROLES.length]; const pe = buildPerson(kit, role, ri * 11 + n * 5 + 3, kind, true); pe.group.scale.setScalar(0.5); dyn.add(pe.group);
      const v = pts.map(([x, y]) => new THREE.Vector3(X(x), z, y)); const seg = []; let tot = 0; for (let k = 1; k < v.length; k++) { const l = v[k].distanceTo(v[k - 1]); seg.push(l); tot += l; } walkers.push({ pe, v, seg, tot: Math.max(0.5, tot), off: hash(ri, n) * 20, sp: 0.35 + hash(ri, n + 4) * 0.3 }); } });
    ticks.push((t) => walkers.forEach((w) => { const L2 = w.tot * 2; let d = (t * w.sp + w.off) % L2; const back = d > w.tot; if (back) d = L2 - d; let k = 0; while (k < w.seg.length - 1 && d > w.seg[k]) { d -= w.seg[k]; k++; } const f = Math.min(1, d / w.seg[k]); const a = w.v[k]; const b = w.v[k + 1]; w.pe.group.position.set(a.x + (b.x - a.x) * f, a.y, a.z + (b.z - a.z) * f); const dx = b.x - a.x; const dz = b.z - a.z; w.pe.group.rotation.y = Math.atan2(back ? -dx : dx, back ? -dz : dz); w.pe.pose(t * 6 + w.off, true); })); }

  /* ================================================================ game layer: places (menu / picking / pins / outline) + night glow */
  const PL = [
    { id: 'main', name: 'อาคารผู้ป่วยนอก', icon: '🏥', col: '#2b9a8e', b: [main.x0, main.y0, main.x1, main.y1, main.h + 0.6] },
    { id: 'er', name: 'อาคารอุบัติเหตุฉุกเฉิน', icon: '🚑', col: '#dc2626', b: [er.x0, er.y0, er.x1, er.y1, er.h + 0.5] },
    { id: 'ipd1', name: L.towers[0].name, icon: '🛏️', col: '#b68f3c', b: [L.towers[0].x0, L.towers[0].y0, L.towers[0].x1, L.towers[0].y1, L.towers[0].fl * L.towers[0].fh + 0.4] },
    { id: 'ipd2', name: L.towers[1].name, icon: '🌙', col: '#9266d8', b: [L.towers[1].x0, L.towers[1].y0, L.towers[1].x1, L.towers[1].y1, L.towers[1].fl * L.towers[1].fh + 0.4] },
    { id: 'site', name: 'ไซต์ก่อสร้างอาคารใหม่', icon: '🏗️', col: '#d97706', b: [L.site.x0, L.site.y0, L.site.x1, L.site.y1, 4.6] },
    { id: 'ward', name: 'วอร์ดเด็ก (ตึกเก่า)', icon: '🧸', col: '#be185d', b: [bk2.ward.x0, bk2.ward.y0, bk2.ward.x1, bk2.ward.y1, bk2.ward.h + 1.1] },
    { id: 'dorm', name: 'หอพัก', icon: '🛌', col: '#7c3aed', b: [bk2.dorm.x0, bk2.dorm.y0, bk2.dorm.x1, bk2.dorm.y1, bk2.dorm.h + 0.3] },
    { id: 'coop', name: 'สหกรณ์โคนมแม่โจ้', icon: '🥛', col: '#16a34a', b: [bk2.coop.x0, bk2.coop.y0, bk2.coop.x1 + 1.6, bk2.coop.y1, 1.9] },
    { id: 'exit', name: 'ทางออกด้านหลัง (ไม้กั้น)', icon: '🚧', col: '#ef4444', b: [bk2.exit.x0 - 0.6, bk2.exit.y - 0.7, bk2.exit.x1, bk2.exit.y + 1.1, 1.0] },
  ];
  const outlines = {}; const pins = {}; const badges = {}; const placeObjs = PL.map((p) => {
    const [x0, y0, x1, y1, h] = p.b; const w = x1 - x0; const d = y1 - y0; const cx = X((x0 + x1) / 2); const cz = (y0 + y1) / 2;
    const pick = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })); pick.position.set(cx, h / 2, cz); pick.userData.place = p.id; dyn.add(pick);
    const ol = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.15, h + 0.15, d + 0.15)), new THREE.LineBasicMaterial({ color: p.col })); ol.position.copy(pick.position); ol.visible = false; dyn.add(ol); outlines[p.id] = ol;
    const pin = new THREE.Group(); pin.position.set(cx, h + 3.1, cz); dyn.add(pin); const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), new THREE.MeshBasicMaterial({ color: p.col })); head.position.y = 0.45; pin.add(head); const tip = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.55, 12), new THREE.MeshBasicMaterial({ color: p.col })); tip.rotation.x = Math.PI; tip.position.y = 0.0; pin.add(tip);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' })); dot.position.set(0, 0.45, 0.28); pin.add(dot); pins[p.id] = pin; pin.userData.y0 = h + 3.1;
    return { id: p.id, name: p.name, icon: p.icon, col: p.col, x: cx, z: cz, h, w, d, pick };
  });
  ticks.push((t) => { PL.forEach((p, i) => { const pin = pins[p.id]; pin.position.y = pin.userData.y0 + Math.abs(Math.sin(t * 2.2 + i * 0.7)) * 0.35; pin.rotation.y = t * 1.2 + i; }); });
  const badgeTex = (n, col) => { const c = document.createElement('canvas'); c.width = 128; c.height = 128; const q = c.getContext('2d'); q.fillStyle = '#ffffff'; q.beginPath(); q.arc(64, 64, 58, 0, 7); q.fill(); q.fillStyle = col; q.beginPath(); q.arc(64, 64, 48, 0, 7); q.fill(); q.fillStyle = '#fff'; q.font = `800 ${String(n).length > 2 ? 46 : 62}px ${font}`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(String(n), 64, 68); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const setCounts = (m) => { for (const p of PL) { const n = m && m[p.id]; if (badges[p.id]) { dyn.remove(badges[p.id]); badges[p.id].material.map.dispose(); badges[p.id].material.dispose(); delete badges[p.id]; } if (n > 0) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex(n, p.col), depthWrite: false, transparent: true })); sp.scale.set(0.8, 0.8, 1); const o = placeObjs.find((q) => q.id === p.id); sp.position.set(o.x + 0.7, o.h + 4.2, o.z); sp.renderOrder = 6; dyn.add(sp); badges[p.id] = sp; } } };
  const highlight = (id) => { for (const k in outlines) outlines[k].visible = k === id; };
  const glow = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ffd978' }), WIN.length); { const m = new THREE.Matrix4(); WIN.forEach(([x, y, z, w, h, d], i) => { m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(w, h, d)); glow.setMatrixAt(i, m); }); glow.instanceMatrix.needsUpdate = true; } glow.visible = false; root.add(glow);
  const setNight = (on) => { glow.visible = !!on; };

  /* ================================================================ response: ripple on select, hover pin grow, rain */
  let hl = null; const ripples = []; const pulse = (id) => { const o = placeObjs.find((q) => q.id === id); if (!o) return; const r = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.0, 40), new THREE.MeshBasicMaterial({ color: o.col, transparent: true, opacity: 0.8, depthWrite: false })); r.rotation.x = -Math.PI / 2; r.position.set(o.x, 0.09, o.z); r.userData.t0 = -1; r.userData.r = Math.max(o.w, o.d) * 0.7; dyn.add(r); ripples.push(r); };
  const _hl = highlight; const highlight2 = (id) => { hl = id; _hl(id); };
  ticks.push((t) => { for (const p of PL) { const pin = pins[p.id]; const target = hl === p.id ? 1.5 : 1; pin.scale.setScalar(pin.scale.x + (target - pin.scale.x) * 0.18); }
    for (let i = ripples.length - 1; i >= 0; i--) { const r = ripples[i]; if (r.userData.t0 < 0) r.userData.t0 = t; const k = (t - r.userData.t0) / 1.3; if (k >= 1) { dyn.remove(r); r.geometry.dispose(); r.material.dispose(); ripples.splice(i, 1); continue; } r.scale.setScalar(1 + k * r.userData.r * 2.2); r.material.opacity = 0.8 * (1 - k); } });
  const RN = 1100; const rainGeo = new THREE.BufferGeometry(); const rp = new Float32Array(RN * 6); for (let i = 0; i < RN; i++) { const x = (hash(i, 1) - 0.5) * 70; const z = -14 + (hash(i, 2) - 0.5) * 80; const y = hash(i, 3) * 26; rp.set([x, y, z, x - 0.05, y - 0.7, z], i * 6); }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3)); const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#cfe3f5', transparent: true, opacity: 0.55 })); rain.visible = false; rain.frustumCulled = false; root.add(rain);
  ticks.push((t) => { if (!rain.visible) return; const a = rainGeo.attributes.position; for (let i = 0; i < RN; i++) { const y = ((rp[i * 6 + 1] - 0.5 + 26) % 26); const d = y - rp[i * 6 + 1]; rp[i * 6 + 1] = y; rp[i * 6 + 4] += d; } a.needsUpdate = true; });
  const setRain = (on) => { rain.visible = !!on; };
  root.traverse((o) => { if (!o.isMesh) return; const m = o.material; const ok = m && m.isMeshStandardMaterial && !m.transparent && !o.userData.place; o.castShadow = !!ok && !o.userData.ground; o.receiveShadow = !!ok; });

  bake(kit, stat); root.traverse((o) => { if (o.isMesh && o.material && o.material.isMeshStandardMaterial && !o.material.transparent && !o.userData.place) { o.castShadow = !o.userData.ground; o.receiveShadow = true; } });
  const w = x1c - x0c; const d = y1c - y0c;
  return { places: placeObjs, highlight: highlight2, pulse, setRain, setNight, setCounts, group: root, tick: (t) => { for (const f of ticks) f(t); }, size: { w, d, cx: X((x0c + x1c) / 2), cz: (y0c + y1c) / 2 }, dispose: () => { texs.forEach((t) => t.dispose()); glow.geometry.dispose(); glow.material.dispose(); } };
}
