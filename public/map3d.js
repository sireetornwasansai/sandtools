// แผนที่ 3 มิติโรงพยาบาล (three.js) — สร้างฉากจากข้อมูลผัง (layout) + หมุดกล้อง ; ใช้ร่วมกันทั้งหน้าหลัก ตัวแก้ไขผัง และ Modal ตั้งจุดวางกล้อง
import * as THREE from '/vendor/three/build/three.module.js';
import { OrbitControls } from '/vendor/three/examples/jsm/controls/OrbitControls.js';
import { obbPoly, roadPolys, pointInPoly, polysOverlap, rad } from './geometry.mjs';
import { SITE, WORLD, ROAD_W } from './map-layout.mjs';

export { THREE };
export const FONT = "'Noto Sans Thai','Sarabun','Leelawadee UI','Tahoma',sans-serif";
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const CAR_COLORS = ['#e5e7eb', '#9ca3af', '#1f2937', '#ef4444', '#2563eb', '#f59e0b', '#10b981', '#f8fafc', '#6b7280', '#7c3aed'];
export const STATUS_COLOR = { online: '#22c55e', offline: '#ef4444', unknown: '#f59e0b', disabled: '#94a3b8' };

function canvasTex(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function labelSprite(text, { color = '#0f172a', bg = 'rgba(255,255,255,0.92)', size = 7, border = '#334155', icon = '' } = {}) {
  const pad = 22; const fs = 46; const c = document.createElement('canvas'); const ctx = c.getContext('2d'); ctx.font = `600 ${fs}px ${FONT}`; const label = icon ? icon + ' ' + text : text;
  const tw = Math.ceil(ctx.measureText(label).width); c.width = tw + pad * 2; c.height = fs + pad; const g = c.getContext('2d'); g.font = `600 ${fs}px ${FONT}`;
  g.fillStyle = bg; g.strokeStyle = border; g.lineWidth = 4; g.beginPath(); g.roundRect(3, 3, c.width - 6, c.height - 6, 20); g.fill(); g.stroke(); g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(label, pad, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }); const sp = new THREE.Sprite(m);
  sp.scale.set((c.width / c.height) * size, size, 1); sp.renderOrder = 20; sp.userData.aspect = c.width / c.height; sp.userData.disposeMap = t; return sp;
}
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.0, ...o });

export function createMap3D(container, opts = {}) {
  const compact = !!opts.compact; const W = () => Math.max(1, container.clientWidth); const H = () => Math.max(1, container.clientHeight);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1.5 : 2)); renderer.setSize(W(), H());
  renderer.shadowMap.enabled = !compact; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none'; container.appendChild(renderer.domElement);

  const scene = new THREE.Scene(); const skyTop = new THREE.Color('#5aa7e8'); const skyBot = new THREE.Color('#dcecf7');
  scene.background = canvasTex(8, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#4a9ae3'); gr.addColorStop(0.6, '#bcd9f0'); gr.addColorStop(1, '#eef5fb'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  scene.fog = new THREE.Fog('#d7e6f2', 380, 900); void skyTop; void skyBot;
  const camera = new THREE.PerspectiveCamera(42, W() / H(), 1, 2500);
  scene.add(new THREE.HemisphereLight('#dbeafe', '#6b8f5a', 1.0));
  const sun = new THREE.DirectionalLight('#fff4de', 2.6); sun.position.set(110, 170, 80); sun.castShadow = !compact; sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera; sc.left = -180; sc.right = 180; sc.top = 180; sc.bottom = -180; sc.near = 10; sc.far = 520; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6; sun.target.position.set(0, 0, -30); scene.add(sun, sun.target);

  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 12; controls.maxDistance = 460; controls.screenSpacePanning = false;
  const cx = (WORLD.x0 + WORLD.x1) / 2; const cz = (WORLD.z0 + WORLD.z1) / 2;
  const HOME = { target: new THREE.Vector3(cx + 2, 0, cz + 4), dist: 235, polar: 0.9, az: -0.62 };
  const place = (target, dist, polar, az) => { controls.target.copy(target); camera.position.set(target.x + dist * Math.sin(polar) * Math.sin(az), target.y + dist * Math.cos(polar), target.z + dist * Math.sin(polar) * Math.cos(az)); controls.update(); };
  place(HOME.target, HOME.dist, HOME.polar, HOME.az);
  controls.addEventListener('change', () => { const t = controls.target; const pad = 30; const nx = Math.min(WORLD.x1 + pad, Math.max(WORLD.x0 - pad, t.x)); const nz = Math.min(WORLD.z1 + pad, Math.max(WORLD.z0 - pad, t.z)); if (nx !== t.x || nz !== t.z) { camera.position.x += nx - t.x; camera.position.z += nz - t.z; t.x = nx; t.z = nz; } });

  /* ---------- วัสดุ/พื้นผิวที่ใช้ซ้ำ ---------- */
  const grassTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#7fb069'; g.fillRect(0, 0, w, h); const r = rng(7); for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${40 + r() * 40},${110 + r() * 60},${40 + r() * 30},${0.12 + r() * 0.16})`; g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3); } }, { repeat: true });
  grassTex.repeat.set(70, 70);
  const asphaltTex = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#3d444f'; g.fillRect(0, 0, w, h); const r = rng(3); for (let i = 0; i < 900; i++) { const v = 50 + r() * 40; g.fillStyle = `rgba(${v},${v},${v + 4},0.35)`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); } }, { repeat: true });
  const M = { asphalt: new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.95 }), line: mat('#f4f1e6', { roughness: 0.7 }), yellow: mat('#f2c230'), glass: mat('#7fb6d6', { roughness: 0.15, metalness: 0.5 }), water: mat('#4aa3d6', { roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.88 }), metal: mat('#9aa3ad', { roughness: 0.4, metalness: 0.7 }), dark: mat('#1f2937'), wheel: mat('#111827'), white: mat('#f8fafc'), red: mat('#dc2626'), concrete: mat('#c8ccd2'), wood: mat('#8b5a2b'), trunk: mat('#6b4a2b'), leaf: mat('#3f9b4b', { roughness: 1 }), leaf2: mat('#2f7d3e', { roughness: 1 }) };
  const BOX = new THREE.BoxGeometry(1, 1, 1); const CYL = new THREE.CylinderGeometry(1, 1, 1, 16); const PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mesh = (geo, material, sx, sy, sz, x, y, z, parent, shadow = true) => { const m = new THREE.Mesh(geo, material); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent && parent.add(m); return m; };
  const box = (parent, w, h, d, material, x, y0, z, shadow = true) => mesh(BOX, material, w, h, d, x, y0 + h / 2, z, parent, shadow);
  const cyl = (parent, r, h, material, x, y0, z) => mesh(CYL, material, r, h, r, x, y0 + h / 2, z, parent);
  const flat = (parent, w, d, material, x, y, z, rotY = 0) => { const m = mesh(PLANE, material, w, 1, d, x, y, z, parent, false); m.rotation.y = rotY; return m; };

  const world = new THREE.Group(); scene.add(world); const overlay = new THREE.Group(); scene.add(overlay); const pins = new THREE.Group(); scene.add(pins);
  const state = { layout: null, cameras: [], layers: { labels: true, trees: true, pins: true, cars: true, ...(opts.layers || {}) }, buildingGroups: new Map(), labelSprites: [], treeMeshes: [], carGroups: [], pickables: [], pinObjs: new Map(), selected: null, pulse: new Set(), disposables: [] };
  const track = (o) => { state.disposables.push(o); return o; };

  /* ---------- ส่วนประกอบของฉาก ---------- */
  function facadeTex(color, cols, rows) {
    const key = color; let base = facadeTex.cache.get(key);
    if (!base) { base = canvasTex(64, 64, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(0, h - 5, w, 5); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, 0, w, 3); const wx = 12; const wy = 14; const ww = 40; const wh = 30; g.fillStyle = '#516a80'; g.fillRect(wx - 2, wy - 2, ww + 4, wh + 4); const gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, '#a9d4ee'); gr.addColorStop(1, '#4f86a8'); g.fillStyle = gr; g.fillRect(wx, wy, ww, wh); g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx + 14, wy); g.lineTo(wx + 22, wy); g.lineTo(wx + 8, wy + wh); g.fill(); g.fillStyle = '#516a80'; g.fillRect(wx + ww / 2 - 1, wy, 2, wh); }, { repeat: true }); facadeTex.cache.set(key, base); }
    const t = base.clone(); t.needsUpdate = true; t.repeat.set(Math.max(1, cols), Math.max(1, rows)); t.wrapS = t.wrapT = THREE.RepeatWrapping; track(t); return t;
  }
  facadeTex.cache = new Map();

  function buildBuilding(b) {
    const g = new THREE.Group(); g.position.set(b.x, 0, b.z); g.rotation.y = -rad(b.rotation || 0); g.userData = { type: 'building', id: b.id };
    const wallH = b.h; const color = b.color || '#cbd5e1'; const cols = Math.round(b.w / 4.2); const colsD = Math.round(b.d / 4.2); const rows = Math.max(1, b.floors || 1);
    if (b.construction) { buildConstruction(g, b); }
    else {
      const side = (len, c) => new THREE.MeshStandardMaterial({ map: facadeTex(color, c, rows), roughness: 0.8 }); const roofColor = b.roofType === 'flat' ? '#8d949d' : b.roofType === 'gable' ? '#2f9e5f' : '#9a4a2b';
      const top = mat(b.roofType === 'flat' ? '#a9afb7' : color); const bottom = mat('#555'); const body = new THREE.Mesh(BOX, [side(b.d, colsD), side(b.d, colsD), top, bottom, side(b.w, cols), side(b.w, cols)]);
      body.scale.set(b.w, wallH, b.d); body.position.y = wallH / 2; body.castShadow = true; body.receiveShadow = true; body.userData = { pick: true }; g.add(body);
      box(g, b.w + 0.1, 0.5, b.d + 0.1, mat('#e6e8eb'), 0, wallH * 0.0 + 0.0, 0);   // ฐานชิดพื้น
      if (b.roofType === 'flat') { const par = mat('#d9dde2'); const t = 0.4; const ph = 0.9; box(g, b.w, ph, t, par, 0, wallH, b.d / 2 - t / 2); box(g, b.w, ph, t, par, 0, wallH, -b.d / 2 + t / 2); box(g, t, ph, b.d - 2 * t, par, b.w / 2 - t / 2, wallH, 0); box(g, t, ph, b.d - 2 * t, par, -b.w / 2 + t / 2, wallH, 0);
        const r = rng(hashStr(b.id)); const n = Math.min(4, Math.max(1, Math.round((b.w * b.d) / 500))); for (let i = 0; i < n; i++) { const w = 1.6 + r() * 2; const d = 1.4 + r() * 1.6; box(g, w, 1.1, d, mat('#8b929b'), (r() - 0.5) * (b.w - 6), wallH, (r() - 0.5) * (b.d - 6)); } }
      else if (b.roofType === 'pitched') { const rh = Math.min(b.w, b.d) * 0.3; const roof = new THREE.Mesh(new THREE.ConeGeometry(0.7071, 1, 4).rotateY(Math.PI / 4), mat(roofColor, { roughness: 0.7 })); roof.scale.set(b.w * 1.1, rh, b.d * 1.1); roof.position.y = wallH + rh / 2; roof.castShadow = true; g.add(roof); }
      else { const rh = Math.min(b.w, b.d) * 0.38; const sh = new THREE.Shape(); sh.moveTo(-b.d / 2 - 0.5, 0); sh.lineTo(b.d / 2 + 0.5, 0); sh.lineTo(0, rh); sh.closePath(); const geo = new THREE.ExtrudeGeometry(sh, { depth: b.w + 1, bevelEnabled: false }); geo.translate(0, 0, -(b.w + 1) / 2); geo.rotateY(Math.PI / 2); const roof = new THREE.Mesh(geo, mat(roofColor, { roughness: 0.7 })); roof.position.y = wallH; roof.castShadow = true; g.add(roof); }
      const door = box(g, Math.min(5, b.w * 0.25), 3.2, 0.3, mat('#4b6c8a', { roughness: 0.2, metalness: 0.4 }), 0, 0.4, b.d / 2 + 0.05, false); void door;
      if (b.floors >= 4 && b.id !== 'ipd2' && b.id !== 'ipd1') { const rc = mat('#dc2626'); box(g, 0.9, 5, 0.5, rc, b.w * 0.3, wallH * 0.62, b.d / 2 + 0.3, false); box(g, 5, 0.9, 0.5, rc, b.w * 0.3, wallH * 0.62 + 2.05, b.d / 2 + 0.3, false); }
    }
    const pk = g.children.find((c) => c.userData && c.userData.pick); if (pk) pk.userData.owner = g; g.traverse((o) => { if (o.isMesh) o.userData.owner = g; });
    return g;
  }
  function buildConstruction(g, b) {
    const slab = mat('#b7bcc4'); const col = mat('#9aa0a8'); const floors = b.floors; const fh = b.h / floors; const nx = Math.max(2, Math.round(b.w / 7)); const nz = Math.max(2, Math.round(b.d / 7));
    for (let f = 0; f <= floors - 1; f++) { if (f > 0 || true) box(g, b.w, 0.5, b.d, slab, 0, f * fh, 0); }
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) box(g, 0.7, b.h, 0.7, col, -b.w / 2 + (i * b.w) / nx, 0, -b.d / 2 + (j * b.d) / nz);
    const net = new THREE.Mesh(BOX, new THREE.MeshStandardMaterial({ color: '#7fd1a5', transparent: true, opacity: 0.28, roughness: 1, depthWrite: false })); net.scale.set(b.w + 0.3, fh * 3, b.d + 0.3); net.position.y = fh * 1.5; g.add(net);
    const yel = mat('#f4b400'); box(g, 1.1, b.h + 14, 1.1, yel, b.w / 2 + 3, 0, -b.d / 2 + 2); box(g, b.w + 14, 0.9, 0.9, yel, b.w / 2 - 6, b.h + 14, -b.d / 2 + 2); box(g, 3, 2, 2, mat('#374151'), b.w / 2 + 10, b.h + 12, -b.d / 2 + 2); box(g, 0.15, 7, 0.15, mat('#111'), -b.w / 2 + 1.5, b.h + 7, -b.d / 2 + 2);
    box(g, 4, 3, 3, mat('#f97316'), b.w / 2 + 6, 0, b.d / 2 - 1);   // ตู้คอนเทนเนอร์สำนักงานไซต์งาน
  }

  function buildCar(color, rot = 0) { const g = new THREE.Group(); const body = mat(color, { roughness: 0.45, metalness: 0.35 }); box(g, 4.3, 0.9, 1.8, body, 0, 0.4, 0); box(g, 2.3, 0.8, 1.6, M.glass, -0.2, 1.25, 0); for (const sx of [-1.4, 1.4]) for (const sz of [-0.9, 0.9]) { const w = mesh(CYL, M.wheel, 0.38, 0.3, 0.38, sx, 0.38, sz, g); w.rotation.x = Math.PI / 2; } g.rotation.y = rot; return g; }
  function buildTree(x, z, s = 1, seed = 1) { const g = new THREE.Group(); g.position.set(x, 0, z); const r = rng(seed); const h = 3 + r() * 2; cyl(g, 0.35 * s, h * s, M.trunk, 0, 0, 0); for (let i = 0; i < 3; i++) { const sph = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), i % 2 ? M.leaf : M.leaf2); const k = (2.8 - i * 0.5 + r() * 0.5) * s; sph.scale.set(k, k * 0.85, k); sph.position.set((r() - 0.5) * 1.2 * s, (h + 0.8 + i * 1.2) * s, (r() - 0.5) * 1.2 * s); sph.castShadow = true; g.add(sph); } return g; }

  function buildLandmark(m, parent) {
    const g = new THREE.Group(); g.position.set(m.x || 0, 0, m.z || 0); g.rotation.y = -rad(m.rotation || 0); g.userData = { type: 'landmark', id: m.id, kind: m.type }; const w = m.w || 0; const d = m.d || 0;
    switch (m.type) {
      case 'parking': {
        const style = m.style || ''; const col = style === 'gravel' ? '#a39070' : style === 'market' ? '#8a9a6a' : style === 'bike' ? '#59606c' : '#454c58'; flat(g, w, d, mat(col, { roughness: 1 }), 0, 0.06, 0);
        if (style === 'market') { const r = rng(hashStr(m.id)); const cl = ['#dc2626', '#2563eb', '#f59e0b', '#10b981', '#7c3aed']; const nx = Math.max(1, Math.floor(w / 6)); const nz = Math.max(1, Math.floor(d / 6)); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = -w / 2 + (i + 0.5) * (w / nx); const z = -d / 2 + (j + 0.5) * (d / nz); const t = box(g, 4, 0.15, 3.6, mat(cl[Math.floor(r() * cl.length)], { roughness: 0.7 }), x, 2.6, z); void t; for (const [px, pz] of [[-1.8, -1.6], [1.8, -1.6], [-1.8, 1.6], [1.8, 1.6]]) cyl(g, 0.07, 2.6, M.metal, x + px, 0, z + pz); box(g, 3, 0.9, 1.2, M.wood, x, 0, z); } break; }
        if (style === 'bike') { const r = rng(hashStr(m.id)); const n = Math.floor(w / 1.2); for (let i = 0; i < n; i++) { const x = -w / 2 + 0.8 + i * 1.2; if (r() < 0.75) { box(g, 0.45, 0.7, 1.8, mat(CAR_COLORS[Math.floor(r() * 10)]), x, 0.1, -0.4); box(g, 0.5, 0.15, 0.6, M.dark, x, 0.8, -0.2); } } break; }
        if (style !== 'gravel') { const longX = w >= d; const rows = Math.max(1, Math.floor((longX ? d : w) / 9)); const n = Math.floor((longX ? w : d) / 3.2); for (let i = 0; i <= n; i++) { const p = -(longX ? w : d) / 2 + i * 3.2 + 0.4; if (Math.abs(p) > (longX ? w : d) / 2 - 0.2) continue; flat(g, longX ? 0.18 : d - 0.6, longX ? d - 0.6 : 0.18, M.line, longX ? p : 0, 0.075, longX ? 0 : p); } void rows; }
        const maxCars = m.cars !== undefined ? m.cars : Math.floor((w * d) / 40); const r = rng(hashStr(m.id)); const longX = w >= d; const lanes = Math.max(1, Math.floor((longX ? d : w) / 9)); const slots = []; for (let ln = 0; ln < lanes; ln++) { const off = -(longX ? d : w) / 2 + ((ln + 0.5) * (longX ? d : w)) / lanes; const n = Math.floor((longX ? w : d) / 3.2); for (let i = 0; i < n; i++) slots.push(longX ? [-w / 2 + 1.8 + i * 3.2, off] : [off, -d / 2 + 1.8 + i * 3.2]); }
        for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
        for (const [cx2, cz2] of slots.slice(0, Math.min(maxCars, Math.floor(slots.length * 0.6)))) { const car = buildCar(CAR_COLORS[Math.floor(r() * CAR_COLORS.length)], longX ? Math.PI / 2 : 0); car.position.set(cx2, 0.06, cz2); car.userData.car = true; g.add(car); state.carGroups.push(car); }
        break; }
      case 'pond': { const geo = new THREE.CircleGeometry(0.5, 40).rotateX(-Math.PI / 2); const sh = new THREE.Mesh(geo, mat('#c9b98e', { roughness: 1 })); sh.scale.set(w * 1.12, 1, d * 1.12); sh.position.y = 0.05; sh.receiveShadow = true; g.add(sh); const wt = new THREE.Mesh(geo, M.water); wt.scale.set(w, 1, d); wt.position.y = 0.12; g.add(wt); break; }
      case 'field': { flat(g, w, d, mat('#6aa84f', { roughness: 1 }), 0, 0.06, 0); const n = Math.max(2, Math.floor(w / 1.6)); for (let i = 0; i < n; i++) flat(g, 0.6, d - 0.8, mat(i % 2 ? '#3f8f3a' : '#58a64a', { roughness: 1 }), -w / 2 + 0.8 + i * ((w - 1.6) / (n - 1)), 0.1, 0); break; }
      case 'guard': { const bw = w || 3; const bd = d || 3; box(g, bw, 2.6, bd, mat('#f8fafc'), 0, 0, 0); box(g, bw + 0.8, 0.3, bd + 0.8, mat('#2563eb'), 0, 2.6, 0); box(g, bw * 0.75, 1, 0.1, M.glass, 0, 1.2, bd / 2 + 0.02, false); break; }
      case 'gate': { const len = w || 6; const arm = box(g, len, 0.18, 0.18, mat('#f8fafc'), 0, 1.0, 0); for (let i = 0; i < 6; i++) box(g, len / 12, 0.2, 0.2, M.red, -len / 2 + (i * 2 + 0.5) * (len / 12), 1.0, 0, false); box(g, 0.5, 1.3, 0.5, mat('#fbbf24'), -len / 2 - 0.4, 0, 0); void arm; break; }
      case 'sign': { const tex = canvasTex(512, 96, (c, cw, ch) => { c.fillStyle = '#0b7a5a'; c.fillRect(0, 0, cw, ch); c.fillStyle = '#fff'; c.font = `700 52px ${FONT}`; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillText(m.text || m.name || 'โรงพยาบาลสันทราย', cw / 2, ch / 2 + 3); }); const bd = new THREE.Mesh(BOX, [mat('#555'), mat('#555'), mat('#555'), mat('#555'), new THREE.MeshStandardMaterial({ map: tex }), mat('#0b7a5a')]); bd.scale.set(w || 6, 1.9, 0.3); bd.position.y = 2.6; bd.castShadow = true; g.add(bd); for (const sx of [-1, 1]) box(g, 0.3, 2.2, 0.3, mat('#555'), sx * ((w || 6) / 2 - 0.4), 0, 0); break; }
      case 'pavilion': { const pw = w || 8; const pd = d || 4.5; box(g, pw, 0.4, pd, mat('#d6b98a'), 0, 0, 0); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(g, 0.22, 4, mat('#fef3c7'), x * (pw / 2 - 0.6), 0.4, z * (pd / 2 - 0.6)); const r = new THREE.Mesh(new THREE.ConeGeometry(0.7071, 1, 4).rotateY(Math.PI / 4), mat('#d9482b')); r.scale.set(pw * 1.2, 2.6, pd * 1.2); r.position.y = 4.4 + 1.3; r.castShadow = true; g.add(r); break; }
      case 'fountain': { const fw = (w || 4) / 2; cyl(g, fw, 0.5, mat('#e2e8f0'), 0, 0, 0); cyl(g, fw * 0.88, 0.52, M.water, 0, 0, 0); cyl(g, 0.18, 1.8, M.concrete, 0, 0.3, 0); const drops = new THREE.Group(); for (let i = 0; i < 8; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), mat('#bae6fd')); drops.add(s); } g.add(drops); g.userData.anim = (t) => drops.children.forEach((s, i) => { const ph = (t * 0.9 + i / 8) % 1; const a = (i / 8) * 6.283; const rr = 0.9 * Math.sin(ph * Math.PI); s.position.set(Math.cos(a) * rr, 1.8 + 1.4 * Math.sin(ph * Math.PI), Math.sin(a) * rr); }); break; }
      case 'flag': { cyl(g, 0.12, 9, M.metal, 0, 0, 0); const stripes = ['#a51931', '#f4f5f8', '#2d2a4a', '#f4f5f8', '#a51931']; const fl = new THREE.Group(); stripes.forEach((c, i) => box(fl, 4.2, i === 2 ? 0.6 : 0.3, 0.05, mat(c), 2.1, 7.6 - 0.3 * i - (i > 2 ? 0.3 : 0), 0, false)); g.add(fl); g.userData.anim = (t) => { fl.rotation.y = Math.sin(t * 2) * 0.12; }; break; }
      case 'tree': { g.add(buildTree(0, 0, m.scale || 1, hashStr(m.id))); g.rotation.y = 0; g.userData.tree = true; break; }
      case 'car': { const car = buildCar(m.color || '#2563eb', 0); g.add(car); g.userData.car = true; break; }
      case 'text': { const sz = Math.max(2, m.size || 6); const tex = canvasTex(1024, 256, (c, cw, ch) => { c.clearRect(0, 0, cw, ch); c.fillStyle = m.color || '#ffffff'; c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 10; c.font = `800 110px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.strokeText(m.text || 'ข้อความ', cw / 2, ch / 2); c.fillText(m.text || 'ข้อความ', cw / 2, ch / 2); }); const p = new THREE.Mesh(new THREE.PlaneGeometry(sz * 4, sz).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })); p.position.y = 0.25; g.add(p); break; }
      default: break;
    }
    g.traverse((o) => { if (o.isMesh) o.userData.owner = g; }); parent.add(g); return g;
  }

  function buildPolyShapes(layout, parent) {
    for (const m of layout.landmarks) {
      if (m.type === 'area' && m.pts) { const sh = new THREE.Shape(m.pts.map(([x, z]) => new THREE.Vector2(x, -z))); const geo = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2); const me = new THREE.Mesh(geo, mat(m.color || '#cbd5e1', { roughness: 1 })); me.position.y = 0.07; me.receiveShadow = true; me.userData = { type: 'landmark', id: m.id, kind: 'area' }; me.userData.owner = me; parent.add(me); }
      if (m.type === 'fence' && m.pts) { const g = new THREE.Group(); g.userData = { type: 'landmark', id: m.id, kind: 'fence' }; fenceAlong(g, m.pts, []); g.traverse((o) => { if (o.isMesh) o.userData.owner = g; }); parent.add(g); }
    }
  }
  function fenceAlong(parent, pts, gaps) {
    const post = mat('#7b8794'); const rail = mat('#a8b2bd');
    for (let i = 1; i < pts.length; i++) {
      const [x0, z0] = pts[i - 1]; const [x1, z1] = pts[i]; const len = Math.hypot(x1 - x0, z1 - z0); const n = Math.max(1, Math.round(len / 5)); const ang = Math.atan2(z1 - z0, x1 - x0);
      for (let k = 0; k <= n; k++) { const t = k / n; const x = x0 + (x1 - x0) * t; const z = z0 + (z1 - z0) * t; if (gaps.some((gp) => Math.hypot(x - gp.x, z - gp.z) < gp.r)) continue; cyl(parent, 0.12, 2.2, post, x, 0, z); }
      const segs = 12; for (let k = 0; k < segs; k++) { const ta = k / segs; const tb = (k + 1) / segs; const mx = x0 + (x1 - x0) * ((ta + tb) / 2); const mz = z0 + (z1 - z0) * ((ta + tb) / 2); if (gaps.some((gp) => Math.hypot(mx - gp.x, mz - gp.z) < gp.r)) continue; for (const h of [0.7, 1.8]) { const r = mesh(BOX, rail, (len / segs) * 1.01, 0.08, 0.08, mx, h, mz, parent); r.rotation.y = -ang; } }
    }
  }

  function buildTrees(layout) {
    const r = rng(20241221); const blockers = [];
    for (const b of layout.buildings) blockers.push(obbPoly({ ...b, w: b.w + 8, d: b.d + 8 }));
    for (const rd of layout.roads) for (const p of roadPolys({ ...rd, w: (rd.w || ROAD_W) + 6 })) blockers.push(p);
    for (const m of layout.landmarks) if (['parking', 'pond', 'field', 'guard', 'gate', 'sign', 'pavilion', 'fountain', 'flag'].includes(m.type) && m.w > 0) blockers.push(obbPoly({ ...m, w: (m.w || 0) + 5, d: (m.d || 0) + 5 }));
    for (const m of layout.landmarks) if (m.type === 'area' && m.pts) blockers.push(m.pts);
    const pts = []; let tries = 0; const area = { x0: SITE.x0 + 4, x1: SITE.x1 - 4, z0: SITE.z0 + 4, z1: SITE.z1 - 5 };
    while (pts.length < 150 && tries++ < 4000) { const x = area.x0 + r() * (area.x1 - area.x0); const z = area.z0 + r() * (area.z1 - area.z0); if (blockers.some((p) => pointInPoly(x, z, p))) continue; if (pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 7)) continue; pts.push([x, z, 0.8 + r() * 0.7]); }
    // แนวต้นไม้ริมถนนสาธารณะ
    for (const rd of layout.roads.filter((q) => q.kind === 'public')) { const a = rd.pts[0]; const b = rd.pts[rd.pts.length - 1]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); const nx = -(b[1] - a[1]) / len; const nz = (b[0] - a[0]) / len; const off = (rd.w || ROAD_W) / 2 + 4; for (let s = 6; s < len; s += 14) for (const sg of [-1, 1]) { const x = a[0] + ((b[0] - a[0]) * s) / len + nx * off * sg; const z = a[1] + ((b[1] - a[1]) * s) / len + nz * off * sg; if (blockers.some((p, i) => i >= layout.buildings.length + 0 && false && pointInPoly(x, z, p))) continue; const bad = layout.roads.some((q) => q !== rd && roadPolys({ ...q, w: (q.w || ROAD_W) + 4 }).some((p) => pointInPoly(x, z, p))) || layout.buildings.some((bd) => pointInPoly(x, z, obbPoly({ ...bd, w: bd.w + 4, d: bd.d + 4 }))); if (!bad) pts.push([x, z, 0.7 + r() * 0.3]); } }
    const g = new THREE.Group(); const inst = (geo, material, n) => { const im = new THREE.InstancedMesh(geo, material, n); im.castShadow = true; im.receiveShadow = true; return im; };
    const trunks = inst(CYL, M.trunk, pts.length); const c1 = inst(new THREE.IcosahedronGeometry(1, 1), M.leaf, pts.length); const c2 = inst(new THREE.IcosahedronGeometry(1, 1), M.leaf2, pts.length); const d = new THREE.Object3D();
    pts.forEach(([x, z, s], i) => { const h = (3.2 + (i % 5) * 0.3) * s; d.position.set(x, h / 2, z); d.scale.set(0.35 * s, h, 0.35 * s); d.rotation.set(0, 0, 0); d.updateMatrix(); trunks.setMatrixAt(i, d.matrix); const k = 3 * s; d.position.set(x, h + 1.2 * s, z); d.scale.set(k, k * 0.9, k); d.updateMatrix(); c1.setMatrixAt(i, d.matrix); d.position.set(x + 0.8 * s, h + 2.4 * s, z - 0.5 * s); d.scale.set(k * 0.7, k * 0.65, k * 0.7); d.updateMatrix(); c2.setMatrixAt(i, d.matrix); });
    g.add(trunks, c1, c2); return g;
  }

  function buildRoads(layout, parent) {
    layout.roads.forEach((rd, ri) => {
      const w = rd.w || ROAD_W; const y = 0.1 + ri * 0.004; const pm = M.asphalt.clone(); pm.polygonOffset = true; pm.polygonOffsetFactor = -1 - ri * 0.1; pm.polygonOffsetUnits = -1;
      for (let i = 1; i < rd.pts.length; i++) {
        const [x0, z0] = rd.pts[i - 1]; const [x1, z1] = rd.pts[i]; const len = Math.hypot(x1 - x0, z1 - z0); const ang = Math.atan2(z1 - z0, x1 - x0); const mx = (x0 + x1) / 2; const mz = (z0 + z1) / 2;
        const rm = new THREE.Mesh(PLANE, pm); rm.scale.set(len, 1, w); rm.position.set(mx, y, mz); rm.rotation.y = -ang; rm.receiveShadow = true; rm.userData = { type: 'road', id: rd.id }; parent.add(rm);
        const edge = mat('#e9e4d2'); for (const sg of [-1, 1]) { const e = new THREE.Mesh(PLANE, edge); e.scale.set(len, 1, 0.18); const ox = (-Math.sin(-ang)) ; void ox; e.position.set(mx + Math.sin(ang) * (w / 2 - 0.35) * sg, y + 0.012, mz - Math.cos(ang) * (w / 2 - 0.35) * sg); e.rotation.y = -ang; parent.add(e); }
        if (w >= 5) { const dash = 3; const gap = 3; const n = Math.floor(len / (dash + gap)); for (let k = 0; k < n; k++) { const t = ((k + 0.5) * (dash + gap)) / len; const dm = new THREE.Mesh(PLANE, rd.kind === 'public' ? M.yellow : M.line); dm.scale.set(dash, 1, 0.2); dm.position.set(x0 + (x1 - x0) * t, y + 0.02, z0 + (z1 - z0) * t); dm.rotation.y = -ang; parent.add(dm); } }
      }
      for (let i = 1; i < rd.pts.length - 1; i++) { const [x, z] = rd.pts[i]; const c = mesh(CYL, pm, w / 2, 0.02, w / 2, x, y, z, parent, false); void c; }
    });
    // ทางม้าลายที่ทางเข้า (จุดตัดทางเข้ากับถนนสาธารณะด้านหน้า)
  }

  /* ---------- สร้าง/สร้างใหม่ทั้งฉากเมื่อผังเปลี่ยน ---------- */
  function clearGroup(g) { while (g.children.length) { const c = g.children[0]; g.remove(c); c.traverse((o) => { if (o.material && o.material.map && !facadeTex.cache.has(o.material.color?.getHexString?.())) { /* พื้นผิวถูก track ไว้แล้ว */ } }); } }
  function setLayout(layout) {
    state.layout = layout; for (const t of state.disposables.splice(0)) t.dispose?.(); clearGroup(world);
    state.buildingGroups.clear(); state.labelSprites.length = 0; state.carGroups.length = 0; state.pickables.length = 0; state.anims = []; state.lmGroups = new Map();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1, color: '#e8ffe0' })); ground.receiveShadow = true; ground.position.y = -0.02; ground.userData = { ground: true }; world.add(ground);
    const sitePad = new THREE.Mesh(PLANE, new THREE.MeshStandardMaterial({ color: '#b9d6a2', roughness: 1, transparent: true, opacity: 0.0 })); sitePad.visible = false; world.add(sitePad);
    buildRoads(layout, world);
    for (const b of layout.buildings) { const g = buildBuilding(b); world.add(g); state.buildingGroups.set(b.id, g); state.pickables.push(g);
      const lab = labelSprite(b.name, { size: 6.5 }); lab.position.set(b.x, b.h + (b.roofType === 'flat' ? 5 : Math.min(b.w, b.d) * 0.35 + 5), b.z); lab.userData.bid = b.id; lab.userData.minor = b.w * b.d < 260 && (b.floors || 1) < 2; world.add(lab); state.labelSprites.push(lab); track({ dispose: () => lab.userData.disposeMap?.dispose() }); }
    const lmGroup = new THREE.Group(); world.add(lmGroup);
    for (const m of layout.landmarks) { if (m.pts) continue; const g = buildLandmark(m, lmGroup); state.lmGroups.set(m.id, g); state.pickables.push(g); if (g.userData.anim) state.anims.push(g.userData.anim); }
    buildPolyShapes(layout, world);
    const gaps = layout.landmarks.filter((m) => m.type === 'gate').map((m) => ({ x: m.x, z: m.z, r: Math.max(m.w, m.d) / 2 + 1.5 }));
    const fg = new THREE.Group(); fenceAlong(fg, [[SITE.x0, SITE.z0], [SITE.x1, SITE.z0], [SITE.x1, SITE.z1], [SITE.x0, SITE.z1], [SITE.x0, SITE.z0]], gaps); world.add(fg);
    state.trees = buildTrees(layout); world.add(state.trees); lmGroup.children.forEach((g) => { if (g.userData.tree) g.userData.isTree = true; });
    applyLayers(); requestRender();
  }
  function applyLayers() { const L = state.layers; state.labelSprites.forEach((s) => { s.visible = L.labels && (!s.userData.minor || state.selectedId === s.userData.bid || !!opts.showMinorLabels); }); if (state.trees) state.trees.visible = L.trees; state.carGroups.forEach((c) => { c.visible = L.cars; }); pins.visible = L.pins; state.lmGroups?.forEach((g) => { if (g.userData.kind === 'tree') g.visible = L.trees; if (g.userData.kind === 'car') g.visible = L.cars; }); }

  /* ---------- หมุดกล้อง ---------- */
  function makePin(cam, status, { highlight = false, ghost = false } = {}) {
    const g = new THREE.Group(); const col = highlight ? '#3b82f6' : STATUS_COLOR[status] || STATUS_COLOR.unknown; const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: highlight ? 0.9 : 0.45, roughness: 0.35 });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.0, 3.2, 20).rotateX(Math.PI), m); cone.position.y = 1.6; const head = new THREE.Mesh(new THREE.SphereGeometry(1.45, 24, 18), m); head.position.y = 4.3; const dot = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), new THREE.MeshBasicMaterial({ color: '#fff' })); dot.position.set(0, 4.3, 0.95);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.0, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })); ring.position.y = 0.25;
    g.add(cone, head, dot, ring); if (ghost) g.traverse((o) => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.75; } });
    const lab = labelSprite(cam.name, { size: highlight ? 4.4 : 3.6, bg: highlight ? '#2563eb' : 'rgba(255,255,255,0.94)', color: highlight ? '#fff' : '#0f172a', border: col, icon: '📹' }); lab.position.y = 8.2; g.add(lab);
    g.userData = { type: 'camera', id: cam.id, pin: head, ring, label: lab }; g.traverse((o) => { if (o.isMesh) o.userData.owner = g; }); return g;
  }
  function setCameras(list, extra = {}) {
    state.cameras = list; while (pins.children.length) { const c = pins.children[0]; pins.remove(c); c.userData.label?.material.map?.dispose(); } state.pinObjs.clear();
    for (const cam of list) { if (!cam.pos3d) continue; const g = makePin(cam, cam.status || 'unknown', { highlight: extra.highlightId === cam.id, ghost: extra.ghost && extra.highlightId !== cam.id }); g.position.set(cam.pos3d.x, 0, cam.pos3d.z); pins.add(g); state.pinObjs.set(cam.id, g); }
    requestRender();
  }
  /** วางหมุดชั่วคราว (ใช้ใน Modal ตั้งจุดวาง) */
  function setTempPin(cam, pos) { if (state.temp) { overlay.remove(state.temp); state.temp = null; } if (!pos) { requestRender(); return; } const g = makePin(cam, 'unknown', { highlight: true }); g.position.set(pos.x, 0, pos.z); g.userData.temp = true; overlay.add(g); state.temp = g; requestRender(); }

  /* ---------- การเลือก/คลิก ---------- */
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  function setRay(ev) { const r = renderer.domElement.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); }
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function groundPoint(ev) { setRay(ev); const p = new THREE.Vector3(); return ray.ray.intersectPlane(groundPlane, p) ? p : null; }
  function pick(ev, { cameras = true, buildings = true, landmarks = true, roads = false } = {}) {
    setRay(ev); const targets = []; if (cameras) targets.push(pins); if (buildings || landmarks) targets.push(world);
    const hits = ray.intersectObjects(targets, true); for (const h of hits) { let o = h.object; if (o.isSprite) { if (o.userData.bid && buildings) return { type: 'building', id: o.userData.bid, point: h.point }; continue; } while (o && !(o.userData && (o.userData.type === 'camera' || o.userData.type === 'building' || o.userData.type === 'landmark' || o.userData.type === 'road'))) o = o.parent; if (!o) continue; const t = o.userData.type; if ((t === 'road' && roads) || (t === 'camera' && cameras) || (t === 'building' && buildings) || (t === 'landmark' && landmarks)) return { type: t, id: o.userData.id, point: h.point, object: o }; }
    return null;
  }
  let down = null; const dom = renderer.domElement;
  dom.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), b: e.button }; });
  dom.addEventListener('pointerup', (e) => { if (!down || down.b !== 0) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null; if (moved > 5) return; const gp = groundPoint(e); const hit = opts.pickOpts === false ? null : pick(e, opts.pickOpts || {}); opts.onClick?.({ hit, ground: gp, event: e }); });
  dom.addEventListener('pointermove', (e) => { if (e.buttons) return; if (opts.onHover) { const hit = pick(e, opts.pickOpts || {}); opts.onHover(hit, e); dom.style.cursor = hit && (hit.type === 'camera' || hit.type === 'building') ? 'pointer' : ''; } });

  /* ---------- กล้องบิน ---------- */
  let fly = null; const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function flyTo({ x, z, y = 0, dist = 70, polar = 0.95, az, ms = 1000 } = {}) {
    const from = { t: controls.target.clone(), off: camera.position.clone().sub(controls.target) }; const sph = new THREE.Spherical().setFromVector3(from.off); const toAz = az ?? sph.theta; const to = { t: new THREE.Vector3(x, y, z), r: dist, phi: polar, th: toAz };
    let dth = to.th - sph.theta; while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI;
    fly = { t0: performance.now(), ms, from, sph, to, dth }; requestRender();
  }
  const resetView = (ms = 900) => flyTo({ x: HOME.target.x, z: HOME.target.z, dist: HOME.dist, polar: HOME.polar, az: HOME.az, ms });
  function stepFly(now) { if (!fly) return; const k = Math.min(1, (now - fly.t0) / fly.ms); const e = ease(k); const t = fly.from.t.clone().lerp(fly.to.t, e); const r = fly.sph.radius + (fly.to.r - fly.sph.radius) * e; const phi = fly.sph.phi + (fly.to.phi - fly.sph.phi) * e; const th = fly.sph.theta + fly.dth * e; const off = new THREE.Vector3().setFromSpherical(new THREE.Spherical(r, phi, th)); controls.target.copy(t); camera.position.copy(t).add(off); if (k >= 1) fly = null; }

  /* ---------- วนวาดภาพ ---------- */
  let raf = 0; let needs = true; let running = true; let hidden = false; const clock = new THREE.Clock(); const extraTick = new Set();
  function requestRender() { needs = true; }
  controls.addEventListener('change', requestRender);
  function frame() {
    raf = requestAnimationFrame(frame); if (!running || hidden) return; const now = performance.now(); const t = clock.getElapsedTime();
    stepFly(now); controls.update(); for (const f of state.anims || []) f(t);
    const camsAnimating = state.pinObjs.size > 0 || state.temp;
    if (camsAnimating) { for (const g of [...state.pinObjs.values(), state.temp].filter(Boolean)) { const k = Math.sin(t * 2.4 + g.position.x) * 0.35; g.userData.pin.position.y = 4.3 + k; g.userData.ring.scale.setScalar(1 + 0.25 * Math.sin(t * 3 + g.position.z)); g.userData.label.position.y = 8.2 + k; } }
    for (const f of extraTick) f(t);
    const sel = state.selectedGroup; if (sel) { sel.userData._p = (sel.userData._p || 0) + 0.05; }
    renderer.render(scene, camera); needs = false;
  }
  frame();
  const ro = new ResizeObserver(() => { renderer.setSize(W(), H()); camera.aspect = W() / H(); camera.updateProjectionMatrix(); requestRender(); }); ro.observe(container);
  const io = new IntersectionObserver(([e]) => { hidden = !e.isIntersecting; if (!hidden) requestRender(); }); io.observe(container);

  const api = {
    THREE, scene, camera, renderer, controls, world, overlay, pins, state, dom,
    setLayout, setCameras, setTempPin, flyTo, resetView, requestRender, groundPoint, pick, extraTick,
    setLayers(l) { Object.assign(state.layers, l); applyLayers(); requestRender(); },
    buildingGroup: (id) => state.buildingGroups.get(id) || null,
    landmarkGroup: (id) => state.lmGroups.get(id) || null,
    focusBuilding(id, ms = 1000) { const b = state.layout?.buildings.find((x) => x.id === id); if (!b) return false; flyTo({ x: b.x, z: b.z, y: b.h * 0.35, dist: Math.max(60, Math.max(b.w, b.d) * 2.1 + b.h * 1.2), polar: 0.95, ms }); return true; },
    focusCamera(id, ms = 1000) { const c = state.cameras.find((x) => x.id === id); if (!c?.pos3d) return false; flyTo({ x: c.pos3d.x, z: c.pos3d.z, y: 2, dist: 90, polar: 1.0, ms }); return true; },
    focusPoint(x, z, dist = 60) { flyTo({ x, z, dist, polar: 1.0 }); },
    selectId(id) { state.selectedId = id; applyLayers(); requestRender(); },
    highlight(id) { state.pinObjs.forEach((g, k) => { g.scale.setScalar(k === id ? 1.5 : 1); }); requestRender(); },
    snapshot() { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/jpeg', 0.85); },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); },
  };
  if (opts.layout) setLayout(opts.layout); if (opts.cameras) setCameras(opts.cameras);
  return api;
}
