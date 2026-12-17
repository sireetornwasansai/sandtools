// The rotatable 3D view of the home page (a real 3D scene, three.js): drag / one finger = rotate · wheel / pinch = zoom · right-drag / two fingers = move · tap a system = focus + details.
// Loaded only when the visitor asks for it ("3D หมุนได้"); the engine (src/js/vendor/three/, ≈0.7 MB) is then cached by the service worker. If WebGL is missing the caller keeps the flat view.
//
// Nothing floats: the name, the usage number and the hospital are printed on the PLINTH (a dark block) in front of every model, readable from all four sides. The scene is laid out on a grid,
// so models can never overlap each other. Colours / numbers / people come from the same data as the flat view (see mount3d() in site-sim.js, which feeds update()).

import { bake, buildModel, buildPerson, makeKit } from './site-models3d.js';
import { buildCampus } from './site-campus3d.js';
import { HOSPITAL_NAME, mix as mixHex } from './site-deco.js';

const fmt = (n) => Number(n || 0).toLocaleString('th-TH');
const SPACING = 7.6; const PAD = 5.8;

/** @typedef {{ key: string, name: string, icon: string, theme: string, col: string, state: string, stateText: string, value: number|null, approx: boolean, unit: string, online: number, people: string[], top: boolean }} Station */

/**
 * @param {HTMLElement} host   an empty element (the caller sizes it)
 * @param {{ onOpen?: (key: string) => void, onEnter?: (index: number, key: string) => void, onFail?: (why: string) => void, reduced?: boolean, font?: string, sub?: string }} api
 */
export async function mountScene3D(host, api) {
  const base = new URL('../vendor/three/', import.meta.url).href;
  /** @type {any} */ const THREE = await import(/* @vite-ignore */ `${base}three.module.min.js`);
  /** @type {any} */ const { OrbitControls } = await import(/* @vite-ignore */ `${base}OrbitControls.js`);
  const reduced = !!api.reduced; const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const font = api.font || 'sans-serif';
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: !coarse, alpha: false, powerPreference: 'high-performance' }); } catch (e) { throw new Error('WebGL ใช้ไม่ได้บนอุปกรณ์นี้'); }
  const dom = renderer.domElement; dom.className = 's3d-canvas'; dom.tabIndex = 0; dom.setAttribute('role', 'application'); dom.setAttribute('aria-label', 'ภาพ 3 มิติของระบบทั้งหมด ลากเพื่อหมุน บีบสองนิ้วเพื่อซูม ลากสองนิ้วเพื่อเลื่อน แตะระบบเพื่อดูรายละเอียด ใช้ลูกศรหมุน + / - ซูม');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.75 : 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;   // soft real-time shadows + film-like tone curve
  const kit = makeKit(THREE); const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400);
  const controls = new OrbitControls(camera, dom);
  controls.enableDamping = !reduced; controls.dampingFactor = 0.09; controls.rotateSpeed = 0.7; controls.zoomSpeed = 0.9; controls.panSpeed = 0.8; controls.screenSpacePanning = false;
  controls.minPolarAngle = 0.2; controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 7; controls.maxDistance = 90; controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  /* ---------- lights, ground ---------- */
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.95)); const sun = new THREE.DirectionalLight(0xffffff, 1.05); sun.position.set(14, 22, 12); sun.castShadow = true; sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 44, bottom: -44, near: 1, far: 190 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.target.position.set(0, 0, -8); scene.add(sun.target); scene.add(sun); scene.add(new THREE.AmbientLight(0xffffff, 0.18));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 48), new THREE.MeshStandardMaterial({ color: 0xdfe7f1, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; scene.add(ground);
  const world = new THREE.Group(); scene.add(world);   // everything that is rebuilt when the set of systems changes
  const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

  /* ---------- plate textures: name · hospital · number (printed on the plinth) ---------- */
  const texList = []; const tex = (w = 1024, h = 320) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; texList.push(t); return { c, t }; };
  const fit = (x, text, weight, size, maxW) => { x.font = `${weight} ${size}px ${font}`; let s = size; while (x.measureText(text).width > maxW && s > 20) { s -= 2; x.font = `${weight} ${s}px ${font}`; } return s; };
  function paintFront(c, st, shown) {
    const x = c.getContext('2d'); const W = c.width; const H = c.height; const col = st.state === 'ok' ? st.col : ({ paused: '#f59e0b', idle: '#94a3b8', silent: '#ef4444' }[st.state] || '#94a3b8');
    const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#3b4a63'); gr.addColorStop(1, '#1e293b'); x.fillStyle = gr; x.fillRect(0, 0, W, H); x.fillStyle = col; x.fillRect(0, 0, 26, H);
    x.textBaseline = 'middle'; x.textAlign = 'left'; const has = st.value !== null && st.state === 'ok'; const leftMax = has ? 560 : 920;
    fit(x, `${st.icon} ${st.name}`, 700, 70, leftMax); x.fillStyle = '#ffffff'; x.fillText(`${st.icon} ${st.name}`, 58, 100);
    x.font = `600 40px ${font}`; x.fillStyle = '#e2e8f0'; x.fillRect(58, 205, 40, 12); x.fillRect(72, 191, 12, 40); x.fillStyle = '#cbd5e1'; fit(x, HOSPITAL_NAME, 600, 42, leftMax - 60); x.fillText(HOSPITAL_NAME, 118, 212);
    x.textAlign = 'right';
    if (has) {
      const txt = `${st.approx ? '≈' : ''}${fmt(Math.round(shown))}`; const size = fit(x, txt, 800, 150, 400); const nx = W - 50; const ny = 112;
      for (let q = 8; q >= 1; q--) { x.fillStyle = mixHex(col, 0.42 + 0.2 * (1 - q / 8)); x.fillText(txt, nx + q * 0.9, ny + q * 1.3); }
      const ng = x.createLinearGradient(0, ny - size * 0.5, 0, ny + size * 0.5); ng.addColorStop(0, mixHex(col, 1.7)); ng.addColorStop(0.6, mixHex(col, 1.3)); ng.addColorStop(1, mixHex(col, 1.05)); x.fillStyle = ng; x.fillText(txt, nx, ny); x.lineWidth = 2; x.strokeStyle = 'rgba(255,255,255,.4)'; x.strokeText(txt, nx, ny);
      x.font = `600 40px ${font}`; x.fillStyle = '#cbd5e1'; let ux = nx; const cy = 238;
      if (st.online > 0) { x.font = `700 40px ${font}`; x.fillStyle = '#4ade80'; const label = `ออนไลน์ ${fmt(st.online)}`; x.fillText(label, ux, cy); ux -= x.measureText(label).width + 26; x.beginPath(); x.arc(ux, cy, 9, 0, 7); x.fill(); ux -= 30; x.font = `600 40px ${font}`; x.fillStyle = '#cbd5e1'; }
      x.fillText(st.unit, ux, cy);
    } else { x.font = `700 52px ${font}`; x.fillStyle = col; x.fillText(st.stateText, W - 50, 112); }
    x.fillStyle = 'rgba(255,255,255,.14)'; x.fillRect(0, H - 6, W, 6);
  }
  function paintSide(c, st, shown) {
    const x = c.getContext('2d'); const W = c.width; const H = c.height; const col = st.state === 'ok' ? st.col : '#94a3b8'; x.fillStyle = '#1e293b'; x.fillRect(0, 0, W, H); x.fillStyle = col; x.fillRect(0, 0, W, 22);
    x.textAlign = 'center'; x.textBaseline = 'middle'; const has = st.value !== null && st.state === 'ok'; x.font = `700 46px ${font}`; fit(x, `${st.icon} ${st.name}`, 700, 46, W - 80); x.fillStyle = '#ffffff'; x.fillText(`${st.icon} ${st.name}`, W / 2, 84);
    const txt = has ? `${st.approx ? '≈' : ''}${fmt(Math.round(shown))}` : st.stateText; const size = fit(x, txt, 800, has ? 140 : 70, W - 80); x.fillStyle = mixHex(col, 1.35); x.fillText(txt, W / 2, 190); x.font = `600 38px ${font}`; x.fillStyle = '#cbd5e1'; if (has) x.fillText(st.unit, W / 2, 268);
  }

  /* ---------- scene content ---------- */
  /** @type {Station[]} */ let stations = []; let units = [];   // units[i] = { group, front, side, shown, target, tickers, people, pad, label }
  let dark = false; let structKey = ''; const focus = { i: -1 }; const clock = { t: 0 };
  const people = []; let sign = null;
  const gridOf = (n) => { const cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.2))); const rows = Math.ceil(n / cols); return { cols, rows }; };
  const posOf = (i, n) => { const { cols, rows } = gridOf(n); const r = Math.floor(i / cols); const c = i % cols; const inRow = r === rows - 1 ? n - r * cols : cols; return [(c - (inRow - 1) / 2) * SPACING, (r - (rows - 1) / 2) * SPACING]; };

  function clearWorld() { while (world.children.length) world.children.pop(); texList.splice(0).forEach((t) => t.dispose()); units = []; people.length = 0; sign = null; }

  function rebuild() {
    clearWorld(); const n = stations.length; if (!n) return; const g0 = gridOf(n);
    const cols = g0.cols; const hospZ = -(g0.rows - 1) / 2 * SPACING - 8.2;
    // the hospital (landmark at the back) with its name board
    { const hb = new THREE.Group(); hb.position.set(0, 0, hospZ); world.add(hb); const w = Math.max(14, cols * SPACING * 0.8);
      kit.B(hb, w, 4.2, 3.2, '#f4f6fa', 0, 0, 0); kit.B(hb, w * 0.62, 2.2, 3.0, '#e6ebf3', 0, 4.2, 0); kit.B(hb, w + 0.4, 0.3, 3.4, '#0f766e', 0, 4.0, 0); kit.B(hb, 3.2, 2.0, 0.2, '#0f766e', 0, 0, 1.7);
      for (let i = 0; i < Math.floor(w / 2.2); i++) { kit.B(hb, 1.1, 0.9, 0.06, '#9ec9e8', -w / 2 + 1.6 + i * 2.2, 1.7, 1.62); kit.B(hb, 1.1, 0.9, 0.06, '#9ec9e8', -w / 2 + 1.6 + i * 2.2, 3.0, 1.62); }
      kit.B(hb, 0.5, 1.7, 0.2, '#ef4444', 0, 6.6, 1.2); kit.B(hb, 1.7, 0.5, 0.2, '#ef4444', 0, 7.2, 1.2);
      const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#0f766e'; x.fillRect(0, 0, 1024, 256); x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 110px ${font}`; x.fillText(HOSPITAL_NAME, 512, 100); x.font = `600 50px ${font}`; x.fillStyle = '#d1fae5'; x.fillText(api.sub || '', 512, 190);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texList.push(t); const board = new THREE.Mesh(new THREE.BoxGeometry(8.4, 2.1, 0.3), [kit.M('#0f766e'), kit.M('#0f766e'), kit.M('#0f766e'), kit.M('#0f766e'), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), kit.M('#0f766e')]);
      board.position.set(0, 2.6, 2.0); hb.add(board); for (const sx of [-3.8, 3.8]) kit.B(hb, 0.25, 1.6, 0.25, '#475569', sx, 0, 2.0); bake(kit, hb); }
    // trees around (a fixed pattern, not random: the same on every visit)
    const forest = new THREE.Group(); world.add(forest);
    for (let i = 0; i < 26; i++) { const a = i * 2.399; const r = 20 + (i % 5) * 4.2 + Math.sqrt(n) * 3.2; const tx = Math.cos(a) * r; const tz = Math.sin(a) * r * 0.8; const tr = new THREE.Group(); tr.position.set(tx, 0, tz); forest.add(tr); kit.C(tr, 0.18, 0.22, 1.0, '#7c5a3a', 0, 0, 0, {}, 0, 0, 7); const cone = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.6, 8), kit.M(i % 3 ? '#3f9b5a' : '#2f7d4b')); cone.position.y = 2.2; tr.add(cone); }
    bake(kit, forest);
    stations.forEach((st, i) => {
      const [px, pz] = posOf(i, n); const grp = new THREE.Group(); grp.position.set(px, 0, pz); world.add(grp);
      const state = st.state; const colSt = state === 'ok' ? st.col : '#94a3b8';
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(PAD + 1.8, PAD + 1.8), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.01; grp.add(sh);
      kit.B(grp, PAD, 0.18, PAD, kit.mix(colSt, 1.6), 0, 0, 0);
      kit.B(grp, PAD - 0.5, 0.04, PAD - 0.5, kit.mix(colSt, 1.82), 0, 0.18, 0); if (st.top) kit.B(grp, PAD + 0.4, 0.08, PAD + 0.4, '#f59e0b', 0, -0.02, 0, { e: 0.5 });
      const m = buildModel(kit, st.theme, colSt); m.group.position.set(0, 0.22, -0.45); grp.add(m.group);
      if (state !== 'ok') m.group.traverse((o) => { if (o.material && !o.userData.dim) { o.userData.dim = true; o.material = o.material.clone(); o.material.color.lerp(new THREE.Color('#9aa5b5'), 0.55); } });
      bake(kit, grp);   // pad + model: static parts merged into one mesh
      // the plinth (a dark block carrying the plate on its four sides)
      const fr = tex(1024, 320); const sdt = tex(512, 320);
      const mFront = new THREE.MeshStandardMaterial({ map: fr.t, roughness: 0.55 }); const mSide = new THREE.MeshStandardMaterial({ map: sdt.t, roughness: 0.55 }); const mTop = kit.M('#0f172a');
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.05, 1.1), [mSide, mSide, mTop, mTop, mFront, mFront]); plinth.position.set(0, 0.22 + 0.525, 2.05); grp.add(plinth);
      kit.B(grp, 3.5, 0.07, 1.1, colSt, 0, 0.22 + 1.05, 2.05);
      const pick = new THREE.Mesh(new THREE.BoxGeometry(PAD, 3.4, PAD), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })); pick.position.set(0, 1.7, 0); pick.userData.index = i; pick.visible = false; grp.add(pick);   // invisible but still hit by the ray
      const u = { group: grp, front: fr, side: sdt, shown: reduced ? st.value || 0 : 0, target: st.value || 0, tick: m.tick, st, pick, pos: [px, pz], dirty: true };
      units.push(u);
      // people: standing near the plinth or walking round the pad
      const crowd = st.people.slice(0, 8); crowd.forEach((role, q) => {
        const walking = q % 3 === 0; const pe = buildPerson(kit, role === 'kid' ? '' : role, i * 13 + q * 7 + 1, role === 'nurse' ? 'nurse' : '', walking); 
        const side = q % 2 ? 1 : -1; const o = { ...pe, walking, u: (q * 0.37 + i * 0.11) % 1, dir: q % 4 < 2 ? 1 : -1, lane: (q % 3) * 0.28, stand: [side * (2.3 + 0.42 * Math.floor(q / 2)), 2.2 + (q % 3) * 0.18] };
        pe.group.scale.setScalar(1.15); grp.add(pe.group); people.push(o);
      });
      paintUnit(u, true);
    });
    camera.userData.n = n;
  }

  /** U-shaped walkway round the back and sides of a pad (the plinth stands at the front): position + heading at u ∈ [0,1]; `lane` pushes it a little inwards. */
  function walkAt(u, lane) {
    const a = 2.62 - lane; const pts = [[-a, 2.4], [-a, -a], [a, -a], [a, 2.4]]; const seg = pts.slice(1).map((p, k) => Math.hypot(p[0] - pts[k][0], p[1] - pts[k][1])); const total = seg[0] + seg[1] + seg[2]; let d = u * total;
    for (let k = 0; k < 3; k++) { if (d <= seg[k] || k === 2) { const f = Math.min(1, d / seg[k]); const p0 = pts[k]; const p1 = pts[k + 1]; return [p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f, (p1[0] - p0[0]) / seg[k], (p1[1] - p0[1]) / seg[k]]; } d -= seg[k]; }
    return [0, 0, 0, 1];
  }
  function paintUnit(u, force) {
    const st = u.st; if (!force && !u.dirty) return; u.dirty = false;
    paintFront(u.front.c, st, u.shown); u.front.t.needsUpdate = true; paintSide(u.side.c, st, u.shown); u.side.t.needsUpdate = true;
  }

  /* ---------- camera ---------- */
  let mode = 'stations'; let campus = null;   // 'campus' = the whole hospital as a 3D map (site-campus3d.js), 'stations' = one model per system
  const home = { az: 0.55, polar: 1.0, dist: 40, target: new THREE.Vector3(0, 1.2, 0) };
  /** Camera distance that shows the whole campus for this window shape (tall phone or wide desktop). */
  function fitHome() {
    if (mode === 'campus' && campus) { const v0 = (camera.fov * Math.PI) / 360; const hh0 = Math.atan(Math.tan(v0) * camera.aspect); const sz = campus.size; home.dist = Math.min(controls.maxDistance, Math.max(20, Math.max((sz.w * 0.62) / Math.tan(hh0), (sz.d * 0.42) / Math.tan(v0)) * 1.05)); home.target.set(sz.cx, 1.0, sz.cz + 1); return; }
    const n = Math.max(1, stations.length); const { cols, rows } = gridOf(n); const halfW = (cols * SPACING) / 2 + 2; const D = rows * SPACING + 12; const eff = D * 0.62 + 6;
    const v = (camera.fov * Math.PI) / 360; const hh = Math.atan(Math.tan(v) * camera.aspect);
    home.dist = Math.min(controls.maxDistance, Math.max(14, Math.max(halfW / Math.tan(hh), eff / 2 / Math.tan(v)) * 1.08)); home.target.set(0, 1.0, -3.0);
  }
  function placeCamera(az, polar, dist, target) { camera.position.set(target.x + dist * Math.sin(polar) * Math.sin(az), target.y + dist * Math.cos(polar), target.z + dist * Math.sin(polar) * Math.cos(az)); controls.target.copy(target); camera.lookAt(target); controls.update(); }
  let fly = null;
  function flyTo(target, dist, polar, az) {
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); const from = { t: controls.target.clone(), d: s.radius, p: s.phi, a: s.theta };
    const toA = az === undefined ? from.a : az; let da = toA - from.a; da = Math.atan2(Math.sin(da), Math.cos(da));
    fly = { t0: performance.now(), dur: reduced ? 1 : 650, from, to: { t: target.clone(), d: dist, p: polar, a: from.a + da } }; wake();
  }
  function stepFly(now) {
    if (!fly) return; const k = Math.min(1, (now - fly.t0) / fly.dur); const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; const f = fly.from; const t = fly.to;
    placeCamera(f.a + (t.a - f.a) * e, f.p + (t.p - f.p) * e, f.d + (t.d - f.d) * e, new THREE.Vector3().lerpVectors(f.t, t.t, e)); if (k >= 1) fly = null;
  }
  const overview = () => { fitHome(); focus.i = -1; card.hidden = true; list.hidden = mode === 'campus'; flyTo(home.target, home.dist, mode === 'campus' ? 0.95 : home.polar, home.az); };
  const topView = () => { fitHome(); flyTo(home.target, home.dist * 1.05, 0.28, 0); };

  /* ---------- HUD (plain HTML on top: buttons, hint, detail card) ---------- */
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const hud = mk('div', 's3d-hud');
  const btn = (label, title, fn, pressed, cls = 'btn btn-sm s3d-btn') => { const b = mk('button', cls); const [ic, ...rest] = String(label).split(' '); b.append(mk('span', 's3d-ic', ic)); if (rest.length) b.append(mk('span', 's3d-bt', ` ${rest.join(' ')}`)); /* 'icon word…' → the word hides on phones */ b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); if (pressed !== undefined) b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', fn); return b; };
  const bReset = btn('↺ รีเซ็ตมุม', 'รีเซ็ตมุมมอง กลับภาพรวม', () => overview()); const bTop = btn('⬆ มุมบน', 'มองจากด้านบน', () => topView());
  const bSpin = btn('⟳ หมุนเอง', 'หมุนรอบอัตโนมัติ', () => { controls.autoRotate = !controls.autoRotate; bSpin.setAttribute('aria-pressed', String(controls.autoRotate)); wake(); }, false);
  const bMap = btn('🗺 แผนที่ รพ.', 'สลับระหว่างโมเดลรายระบบ กับแผนที่โรงพยาบาลทั้งหมดแบบ 3 มิติ', () => setMode(mode === 'campus' ? 'stations' : 'campus'), false);
  hud.append(bReset, bTop, bSpin);   // (bMap: the stage view was removed, so there is nothing to switch to)
  // time of day follows the real clock (auto) or a preset; the sun moves, shadows follow, windows light up at dusk, rain can be switched on
  const TODS = [null, 9, 13, 17.6, 21.5]; const TOD_UI = [['🕒', 'ตามเวลาจริง'], ['🌅', 'เช้า'], ['☀️', 'เที่ยง'], ['🌇', 'เย็น'], ['🌙', 'กลางคืน']];
  let todIdx = 0; let rain = false; let tourT = 0; let selPlace = ''; let skyAt = 0;
  const hourNow = () => (TODS[todIdx] !== null ? TODS[todIdx] : new Date().getHours() + new Date().getMinutes() / 60);
  const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const mixC = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), cl(t));
  // reflections: a small procedural sky (gradient + sun disc) → PMREM → scene.environment; its strength follows the time of day
  const pm = new THREE.PMREMGenerator(renderer); let envTex = null;
  function makeEnv() {
    const es = new THREE.Scene(); const c = document.createElement('canvas'); c.width = 4; c.height = 128; const q = c.getContext('2d'); const gr = q.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#2f6fc0'); gr.addColorStop(0.5, '#bfdcf2'); gr.addColorStop(0.52, '#8aa07a'); gr.addColorStop(1, '#4a5a3d'); q.fillStyle = gr; q.fillRect(0, 0, 4, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide }))); const sunM = new THREE.Mesh(new THREE.SphereGeometry(4, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff5d6' })); sunM.position.set(24, 28, 22); es.add(sunM);
    envTex = pm.fromScene(es, 0.03).texture; scene.environment = envTex; t.dispose();
  }
  function campusSky() {
    skyAt = performance.now(); const h = hourNow(); const ang = ((h - 6) / 12) * Math.PI; const e = Math.sin(ang); const day = cl((e + 0.06) / 0.4); const warm = cl(1 - Math.abs(e - 0.08) / 0.24); const wet = rain ? 0.65 : 0;
    let top = mixC('#0a1230', '#3b8be0', day); let hor = mixC('#1c2b52', '#d3eaf8', day); hor = mixC(hor, '#ffb77c', warm * 0.75 * (1 - wet)); top = mixC(top, '#6d7fb5', warm * 0.35 * (1 - wet));
    if (wet) { top = mixC(top, '#7d8794', wet); hor = mixC(hor, '#aab2bb', wet); }
    const c = document.createElement('canvas'); c.width = 4; c.height = 256; const q = c.getContext('2d'); const gr = q.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, top.getStyle()); gr.addColorStop(0.62, hor.getStyle()); gr.addColorStop(1, hor.getStyle()); q.fillStyle = gr; q.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (scene.background && scene.background.isTexture) scene.background.dispose(); scene.background = t; scene.fog = new THREE.Fog(hor.getHex(), 85, 210);
    ground.material.color.copy(mixC('#1c3326', '#6c9c4c', day)).multiplyScalar(wet ? 0.8 : 1);
    sun.position.set(Math.cos(ang) * 48, Math.max(0.1, e) * 50 + 5, 16 + (1 - day) * 4); sun.target.position.set(0, 0, -8); sun.color.copy(mixC(mixC('#fff3df', '#ffd2a0', warm), '#8fa8ff', 1 - day)); sun.intensity = (0.12 + 1.5 * day) * (rain ? 0.45 : 1); sun.castShadow = day > 0.08 && !rain;
    for (const l of scene.children) if (l.isHemisphereLight) { l.color.copy(hor); l.groundColor.set('#4f5a3a'); l.intensity = (0.34 + 0.75 * day) * (rain ? 0.85 : 1); }
    renderer.toneMappingExposure = 0.9 + 0.2 * day; if (!envTex) makeEnv(); scene.environmentIntensity = 0.12 + 0.75 * day * (rain ? 0.6 : 1); if (campus) { campus.setNight(e < 0.14); campus.setRain(rain); }
    const [ic, nm] = TOD_UI[todIdx]; const sp = bNight.querySelectorAll('span'); if (sp[0]) sp[0].textContent = ic; if (sp[1]) sp[1].textContent = ` ${nm}`; bNight.title = `เวลาในแผนที่: ${nm} (แตะเพื่อเปลี่ยน)`;
  }
  function setMode(m) {
    if (m === 'campus' && !campus) { try { campus = buildCampus(kit, { font, sub: api.sub }); scene.add(campus.group); } catch (e) { if (api.onFail) api.onFail(`สร้างแผนที่ 3 มิติไม่ได้ — ${(e && e.message) || e}`); return; } }
    mode = m; const on = m === 'campus'; stopTour();
    if (on) campusSky(); else { applyTheme(dark); if (campus) campus.setNight(false); }
    if (campus) campus.group.visible = on; world.visible = !on; bMap.setAttribute('aria-pressed', String(on)); card.hidden = true; list.hidden = on || focus.i >= 0; focus.i = -1;
    gameShow(on); fitHome(); flyTo(home.target, home.dist, on ? 0.95 : home.polar, home.az); wake();
  }
  const hint = mk('p', 's3d-hint', coarse ? 'ลากหมุน · บีบซูม · ลาก 2 นิ้วเลื่อน · แตะอาคาร' : 'ลาก = หมุน · ล้อเมาส์ = ซูม · คลิกขวาลาก = เลื่อน · คลิกอาคาร = ดูรายละเอียด');
  const card = mk('section', 's3d-card'); card.hidden = true; card.setAttribute('aria-live', 'polite');
  const list = mk('nav', 's3d-list'); list.setAttribute('aria-label', 'รายชื่อระบบ แตะเพื่อซูมไปที่ระบบนั้น');
  host.classList.add('s3d'); host.append(dom, hud, hint, list, card);
  let listKey = '';
  function drawList() {
    const key = stations.map((s) => `${s.key}|${Math.round(s.value || 0)}|${s.state}`).join(';'); if (key === listKey) return; listKey = key;
    list.replaceChildren(...stations.map((s, i) => { const b = mk('button', 's3d-chip'); b.type = 'button'; b.style.setProperty('--c', s.state === 'ok' ? s.col : '#94a3b8'); b.append(mk('i', 's3d-dot')); b.append(mk('span', 's3d-chip-n', `${s.icon} ${s.name}`)); b.append(mk('b', 's3d-chip-v', s.value !== null && s.state === 'ok' ? `${s.approx ? '≈' : ''}${fmt(Math.round(s.value))}` : s.stateText)); b.addEventListener('click', () => focusOn(i)); return b; }));
  }
  function showCard(i) {
    const st = stations[i]; if (!st) return; const has = st.value !== null && st.state === 'ok'; card.replaceChildren();
    const head = mk('div', 's3d-card-h'); head.append(mk('b', '', `${st.icon} ${st.name}`)); const x = btn('✕', 'ปิดรายละเอียด', () => overview(), undefined, 'btn s3d-x'); head.append(x);
    const body = mk('p', 's3d-card-b', has ? `${st.approx ? '≈' : ''}${fmt(Math.round(st.value))} ${st.unit}${st.online ? ` · ออนไลน์ ${fmt(st.online)} คน` : ''}` : st.stateText); const sub = mk('small', '', `${HOSPITAL_NAME} · ${st.state === 'ok' ? 'ปกติ' : st.stateText}`);
    const act = mk('div', 's3d-card-a'); if (api.onOpen) { const o = mk('button', 'btn btn-primary', 'ดูรายละเอียดโครงการ'); o.type = 'button'; o.addEventListener('click', () => api.onOpen(st.key)); act.append(o); }
    if (api.onEnter) { const e = mk('button', 'btn', 'เข้าไปดูภายในระบบ'); e.type = 'button'; e.addEventListener('click', () => api.onEnter(i, st.key)); act.append(e); }
    card.append(head, body, sub, act); card.hidden = false; list.hidden = true;
  }
  function focusOn(i) { const u = units[i]; if (!u) return; focus.i = i; showCard(i); const lift = host.clientHeight < 700 || host.clientWidth < 700 ? 3.4 : 1.2; flyTo(new THREE.Vector3(u.pos[0], 0.9, u.pos[1] + lift), 17, 0.98, 0.0); }

  /* ---------- picking (a tap / click that was not a drag) ---------- */
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2(); let down = null;
  dom.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; controls.autoRotate = false; bSpin.setAttribute('aria-pressed', 'false'); hint.hidden = true; fly = null; wake(); });
  dom.addEventListener('pointerup', (e) => {
    if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); const dt = performance.now() - down.t; down = null; if (moved > 8 || dt > 600) return;
    const r = dom.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    if (mode === 'campus') { if (!campus) return; const h2 = ray.intersectObjects(campus.places.map((p) => p.pick), false)[0]; if (h2) goPlace(h2.object.userData.place); else { selPlace = ''; campus.highlight(null); gCard.hidden = true; gRail.querySelectorAll('.s3g-btn').forEach((b) => b.classList.remove('on')); } return; } const hit = ray.intersectObjects(units.map((u) => u.pick), false)[0]; if (hit) focusOn(hit.object.userData.index); else if (focus.i >= 0) overview();
  });

  /* ---------- game layer for the hospital map: menu rail · place card · mini-map · night · auto tour ---------- */
  const gRail = mk('nav', 's3g-rail'); gRail.setAttribute('aria-label', 'เมนูนำทางแผนที่โรงพยาบาล'); const gCard = mk('section', 's3d-card s3g-card'); const gMini = mk('canvas', 's3g-mini'); gMini.width = 180; gMini.height = 220; gMini.title = 'แผนที่ย่อ: แตะเพื่อไปยังจุดนั้น';
  const bNight = btn('🕒 ตามเวลาจริง', 'เวลาในแผนที่', () => { todIdx = (todIdx + 1) % TODS.length; bNight.setAttribute('aria-pressed', String(todIdx > 0)); campusSky(); wake(); }, false); const bRain = btn('🌧 ฝน', 'เปิด/ปิดฝน', () => { rain = !rain; bRain.setAttribute('aria-pressed', String(rain)); campusSky(); wake(); }, false); const bTour = btn('🎬 ท่องเที่ยว', 'พากล้องชมสถานที่ทีละแห่ง (แตะเพื่อหยุด)', () => (tourT ? stopTour() : startTour()), false);
  gRail.hidden = gCard.hidden = gMini.hidden = bNight.hidden = bRain.hidden = bTour.hidden = true; hud.append(bNight, bRain, bTour); host.append(gRail, gCard, gMini);
  const placeOf = (id) => (campus ? campus.places.find((p) => p.id === id) : null);
  const systemsAt = (id) => (id === 'er' ? stations.filter((s) => s.theme === 'ems') : id === 'main' ? stations.filter((s) => s.theme !== 'ems') : []);
  function gameShow(on) { gRail.hidden = gCard.hidden = gMini.hidden = bNight.hidden = bRain.hidden = bTour.hidden = !on; if (on) { buildRail(); updateCounts(); } else { selPlace = ''; if (campus) campus.highlight(null); gCard.hidden = true; } if (on) gCard.hidden = !selPlace; }
  function buildRail() {
    if (gRail.children.length || !campus) return;
    gRail.replaceChildren(...campus.places.map((p) => { const b = mk('button', 's3g-btn'); b.type = 'button'; b.dataset.id = p.id; b.style.setProperty('--c', p.col); b.append(mk('span', 's3g-ic', p.icon), mk('span', 's3g-nm', p.name)); b.addEventListener('click', () => goPlace(p.id)); return b; }));
  }
  function updateCounts() { if (!campus) return; const sum = (a) => a.reduce((n, x) => n + (x.online || 0), 0); campus.setCounts({ er: sum(systemsAt('er')), main: sum(systemsAt('main')) }); }
  function showPlace(id) {
    selPlace = id; const p = placeOf(id); if (!p) return; campus.highlight(id); gRail.querySelectorAll('.s3g-btn').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    const sys = systemsAt(id); gCard.replaceChildren(); const head = mk('div', 's3d-card-h'); head.append(mk('b', '', `${p.icon} ${p.name}`)); const x = btn('✕', 'ปิด', () => { selPlace = ''; campus.highlight(null); gCard.hidden = true; gRail.querySelectorAll('.s3g-btn').forEach((b) => b.classList.remove('on')); }, undefined, 'btn s3d-x'); head.append(x); gCard.append(head);
    gCard.append(mk('p', 's3d-card-b', sys.length ? `ระบบในอาคารนี้ ${sys.length} ระบบ` : 'พื้นที่ทั่วไปของโรงพยาบาล')); if (!sys.length) gCard.append(mk('small', '', HOSPITAL_NAME));
    if (sys.length) { const act = mk('div', 's3g-sys'); sys.forEach((st) => { const b = mk('button', 'btn s3g-go'); b.type = 'button'; b.style.setProperty('--c', st.state === 'ok' ? st.col : '#94a3b8'); b.append(mk('span', '', `${st.icon} ${st.name}`), mk('i', '', st.online ? `● ${fmt(st.online)} ออนไลน์` : 'เข้าไปดู ▸')); b.addEventListener('click', () => { if (api.onOpen) api.onOpen(st.key); }); act.append(b); }); gCard.append(act); }
    gCard.hidden = false;
  }
  function goPlace(id, quiet) { const p = placeOf(id); if (!p) return; showPlace(id); campus.pulse(id); const dist = Math.max(15, Math.max(p.w, p.d) * 1.7 + 9); flyTo(new THREE.Vector3(p.x, p.h * 0.4, p.z), dist, 0.88); if (!quiet) stopTour(); wake(); }
  function startTour() { if (!campus) return; const ids = campus.places.map((p) => p.id); let k = 0; const step = () => { goPlace(ids[k % ids.length], true); k++; }; step(); tourT = setInterval(step, 4600); bTour.setAttribute('aria-pressed', 'true'); }
  function stopTour() { if (tourT) { clearInterval(tourT); tourT = 0; } bTour.setAttribute('aria-pressed', 'false'); }
  dom.addEventListener('pointerdown', () => { if (tourT) stopTour(); });
  dom.addEventListener('pointermove', (e) => {
    if (mode !== 'campus' || !campus || e.buttons) return; const r = dom.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(campus.places.map((p) => p.pick), false)[0]; campus.highlight(hit ? hit.object.userData.place : selPlace || null); dom.style.cursor = hit ? 'pointer' : ''; wake();
  });
  function drawMini() {
    if (mode !== 'campus' || !campus) return; const c = gMini.getContext('2d'); const W = gMini.width; const H = gMini.height; const sz = campus.size; const k = Math.min((W - 16) / sz.w, (H - 16) / sz.d); const mx = (x) => W / 2 + (x - sz.cx) * k; const mz = (z) => H / 2 + (z - sz.cz) * k;
    c.clearRect(0, 0, W, H); c.fillStyle = 'rgba(255,255,255,.88)'; c.beginPath(); c.roundRect(0, 0, W, H, 16); c.fill(); c.fillStyle = '#9ee07a'; c.fillRect(mx(sz.cx - sz.w / 2) + 4, mz(sz.cz - sz.d / 2) + 4, sz.w * k - 8, sz.d * k - 8);
    for (const p of campus.places) { c.fillStyle = p.id === selPlace ? '#fde047' : p.col; c.fillRect(mx(p.x) - (p.w * k) / 2, mz(p.z) - (p.d * k) / 2, Math.max(4, p.w * k), Math.max(4, p.d * k)); }
    const cp = camera.position; c.fillStyle = '#0f172a'; c.beginPath(); c.arc(mx(controls.target.x), mz(controls.target.z), 4, 0, 7); c.fill(); c.strokeStyle = '#0f172a'; c.lineWidth = 2; c.beginPath(); c.moveTo(mx(controls.target.x), mz(controls.target.z)); c.lineTo(mx(cp.x), mz(cp.z)); c.stroke();
  }
  gMini.addEventListener('click', (e) => { if (!campus) return; const r = gMini.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * gMini.width; const py = ((e.clientY - r.top) / r.height) * gMini.height; const sz = campus.size; const k = Math.min((gMini.width - 16) / sz.w, (gMini.height - 16) / sz.d); const wx = sz.cx + (px - gMini.width / 2) / k; const wz = sz.cz + (py - gMini.height / 2) / k;
    let best = null; let bd = 1e9; for (const p of campus.places) { const d = Math.hypot(p.x - wx, p.z - wz); if (d < bd) { bd = d; best = p; } } if (best && bd < 5) goPlace(best.id); else { stopTour(); flyTo(new THREE.Vector3(wx, 0.5, wz), 24, 0.95); } });
  dom.addEventListener('keydown', (e) => {
    const k = e.key; const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); const t = controls.target.clone(); let ok = true;
    if (k === 'ArrowLeft') s.theta -= 0.15; else if (k === 'ArrowRight') s.theta += 0.15; else if (k === 'ArrowUp') s.phi = Math.max(0.25, s.phi - 0.1); else if (k === 'ArrowDown') s.phi = Math.min(1.45, s.phi + 0.1);
    else if (k === '+' || k === '=') s.radius = Math.max(controls.minDistance, s.radius * 0.88); else if (k === '-' || k === '_') s.radius = Math.min(controls.maxDistance, s.radius * 1.14);
    else if (k === 'Escape') { overview(); return; } else if (k === 'Tab' || k === 'Enter') ok = false; else ok = false;
    if (!ok) return; e.preventDefault(); placeCamera(s.theta, s.phi, s.radius, t); wake();
  });
  controls.addEventListener('change', () => wake());
  controls.addEventListener('end', () => { const t = controls.target; if (mode === 'campus') return; const lim = Math.max(20, Math.hypot(...[gridOf(Math.max(1, stations.length)).cols * SPACING, gridOf(Math.max(1, stations.length)).rows * SPACING]) * 0.7); const h = Math.hypot(t.x, t.z); if (h > lim) { t.x *= lim / h; t.z *= lim / h; controls.update(); } });

  /* ---------- loop: draws only while something moves; stops when hidden / off screen ---------- */
  let raf = 0; let last = 0; let onScreen = true; let dead = false; let idleFrames = 0; const fpsGap = coarse ? 1000 / 40 : 0;
  function wake() { idleFrames = 0; if (!raf && !dead) raf = requestAnimationFrame(loop); }
  function loop(now) {
    raf = 0; if (dead) return; if (document.hidden || !onScreen) { return; }
    if (fpsGap && now - last < fpsGap) { raf = requestAnimationFrame(loop); return; } const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now; clock.t += dt;
    stepFly(now); controls.update();
    if (mode === 'campus' && campus) { campus.tick(clock.t); drawMini(); if (todIdx === 0 && now - skyAt > 60000) campusSky(); }
    let busy = (mode === 'campus' && !reduced) || !!fly || controls.autoRotate || units.some((u) => u.tick) || people.length > 0;
    if (!reduced) {
      for (const u of units) { if (u.tick) u.tick(clock.t, u.st.online > 0 && u.st.state === 'ok'); const d = u.target - u.shown; if (Math.abs(d) > 0.4) { u.shown += d * Math.min(1, dt * 6); u.dirty = true; busy = true; } else if (u.shown !== u.target) { u.shown = u.target; u.dirty = true; } if (u.dirty) paintUnit(u); }
      for (const p of people) { if (p.walking) { p.u += p.dir * dt * 0.045; if (p.u > 1) { p.u = 1; p.dir = -1; } else if (p.u < 0) { p.u = 0; p.dir = 1; } const [x1, z1, hx, hz] = walkAt(p.u, p.lane); p.group.position.set(x1, 0.22, z1); p.group.rotation.y = Math.atan2(hx * p.dir, hz * p.dir); p.pose(clock.t * 7 + p.u * 40, true); } else { p.group.position.set(p.stand[0], 0.22, p.stand[1]); p.group.rotation.y = p.stand[0] > 0 ? -0.5 : 0.5; p.group.rotation.z = Math.sin(clock.t * 1.4 + p.stand[0] * 2) * 0.02; } }
    } else { for (const u of units) { if (u.shown !== u.target) { u.shown = u.target; u.dirty = true; } if (u.dirty) paintUnit(u); } for (const p of people) { const w = p.walking ? walkAt(p.u, p.lane) : null; p.group.position.set(w ? w[0] : p.stand[0], 0.22, w ? w[1] : p.stand[1]); p.pose(0, false); } busy = !!fly || controls.autoRotate; }
    renderer.render(scene, camera);
    if (busy) { idleFrames = 0; raf = requestAnimationFrame(loop); } else if (++idleFrames < 3) raf = requestAnimationFrame(loop);
  }
  const ro = new ResizeObserver(() => { const w = Math.max(200, host.clientWidth); const h = Math.max(260, host.clientHeight); renderer.setSize(w, h, false); /* the canvas is absolutely positioned (CSS): it can never push its box wider */ camera.aspect = w / h; camera.updateProjectionMatrix(); if (camera.userData.n !== undefined && focus.i < 0 && !fly) { fitHome(); placeCamera(home.az, home.polar, home.dist, home.target); } wake(); });
  ro.observe(host);
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((e) => { onScreen = e[e.length - 1].isIntersecting; if (onScreen) wake(); }) : null; if (io) io.observe(host);
  const onVis = () => { if (!document.hidden) wake(); }; document.addEventListener('visibilitychange', onVis);
  dom.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (api.onFail) api.onFail('หน่วยความจำกราฟิกหมด — กลับไปใช้ภาพแบน'); });

  function applyTheme(isDark) {
    dark = isDark; const bg = new THREE.Color(isDark ? '#0b1220' : '#e8eef7'); scene.background = bg; scene.fog = new THREE.Fog(bg, 70, 150); ground.material.color.set(isDark ? '#141c2e' : '#dfe7f1');
    for (const l of scene.children) if (l.isHemisphereLight) l.intensity = isDark ? 0.55 : 0.95; sun.intensity = isDark ? 0.7 : 1.05; sun.color.set('#ffffff');
  }
  /** Feed new data: rebuilds only when the set of systems / their themes change, otherwise repaints the plates (the numbers run up). */
  function update(snap) {
    if (dead) return; if (snap.dark !== dark) applyTheme(snap.dark); const key = snap.stations.map((s) => `${s.key}|${s.theme}|${s.col}|${s.state}|${s.top ? 1 : 0}|${s.people.join(',')}`).join(';');
    stations = snap.stations;
    if (key !== structKey) { structKey = key; const keepFocus = focus.i >= 0 ? stations[focus.i] && stations[focus.i].key : ''; if (mode !== 'campus') setMode('campus'); fitHome(); if (!camera.userData.placed) { fly = null; placeCamera(home.az, 0.95, home.dist, home.target); camera.userData.placed = true; } focus.i = keepFocus ? stations.findIndex((s) => s.key === keepFocus) : -1; if (focus.i < 0) card.hidden = true; }
    else units.forEach((u, i) => { const st = stations[i]; const changed = st.value !== u.st.value || st.online !== u.st.online || st.stateText !== u.st.stateText; u.st = st; u.target = st.value || 0; if (changed) u.dirty = true; if (reduced) u.shown = u.target; });
    updateCounts(); list.hidden = true; wake();
  }
  applyTheme(false); ro.disconnect(); ro.observe(host);
  return {
    update, resetView: overview,
    destroy() {
      dead = true; stopTour(); cancelAnimationFrame(raf); ro.disconnect(); if (io) io.disconnect(); document.removeEventListener('visibilitychange', onVis); controls.dispose(); clearWorld();
      if (campus) { scene.remove(campus.group); campus.dispose(); } kit.dispose(); shadowTex.dispose(); pm.dispose(); if (envTex) envTex.dispose(); renderer.dispose(); try { renderer.forceContextLoss(); } catch { /* already gone */ } host.replaceChildren(); host.classList.remove('s3d');
    },
  };
}
