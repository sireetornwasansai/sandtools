// ฟังก์ชันเรขาคณิต 2 มิติ (ใช้ร่วมกันทั้งตัวตรวจผัง ตัวแก้ไขผัง และเซิร์ฟเวอร์) — แกน (x, z) หน่วยเมตร
export const rad = (deg) => (deg * Math.PI) / 180;

/** รูปสี่เหลี่ยมหมุนได้ (OBB) → 4 มุม (ตามเข็ม) ; rotation เป็นองศา หมุนรอบจุดศูนย์กลาง (x, z) */
export function obbPoly(o) {
  const c = Math.cos(rad(o.rotation || 0)); const s = Math.sin(rad(o.rotation || 0)); const hw = (o.w || 0) / 2; const hd = (o.d || 0) / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([px, pz]) => [o.x + px * c - pz * s, o.z + px * s + pz * c]);
}

/** แถบถนนของแต่ละช่วง (segment) ของเส้นทาง → รายการรูปหลายเหลี่ยม 4 มุม */
export function roadPolys(road, defaultW = 7) {
  const w = road.w || defaultW; const out = [];
  for (let i = 1; i < road.pts.length; i++) {
    const [x0, z0] = road.pts[i - 1]; const [x1, z1] = road.pts[i]; const dx = x1 - x0; const dz = z1 - z0; const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * (w / 2); const nz = (dx / len) * (w / 2);
    out.push([[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]]);
  }
  return out;
}

function axes(poly) {
  const a = []; for (let i = 0; i < poly.length; i++) { const [x0, z0] = poly[i]; const [x1, z1] = poly[(i + 1) % poly.length]; const ex = x1 - x0; const ez = z1 - z0; const l = Math.hypot(ex, ez) || 1; a.push([-ez / l, ex / l]); }
  return a;
}
const project = (poly, [ax, az]) => { let mn = Infinity; let mx = -Infinity; for (const [x, z] of poly) { const p = x * ax + z * az; if (p < mn) mn = p; if (p > mx) mx = p; } return [mn, mx]; };

/** รูปหลายเหลี่ยมนูนสองรูปทับกันจริงหรือไม่ (SAT) — แตะขอบเฉยๆ ไม่นับว่าทับ (eps) */
export function polysOverlap(a, b, eps = 1e-6) {
  for (const ax of [...axes(a), ...axes(b)]) { const [a0, a1] = project(a, ax); const [b0, b1] = project(b, ax); if (a1 <= b0 + eps || b1 <= a0 + eps) return false; }
  return true;
}

function segDist(p, q, r, s) {   // ระยะต่ำสุดระหว่างเส้นตรง pq กับ rs
  const pd = (x, z, a, b) => { const dx = b[0] - a[0]; const dz = b[1] - a[1]; const l2 = dx * dx + dz * dz; let t = l2 ? ((x - a[0]) * dx + (z - a[1]) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - (a[0] + t * dx), z - (a[1] + t * dz)); };
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if ((cross(p, q, r) * cross(p, q, s) < 0) && (cross(r, s, p) * cross(r, s, q) < 0)) return 0;
  return Math.min(pd(p[0], p[1], r, s), pd(q[0], q[1], r, s), pd(r[0], r[1], p, q), pd(s[0], s[1], p, q));
}
/** ระยะห่างระหว่างขอบของรูปหลายเหลี่ยมสองรูป (0 ถ้าทับกัน) */
export function polyGap(a, b) {
  if (polysOverlap(a, b)) return 0;
  let m = Infinity; for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) m = Math.min(m, segDist(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length]));
  return m;
}
export function pointInPoly(x, z, poly) {
  let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i]; const [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside; }
  return inside;
}
