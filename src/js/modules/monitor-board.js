// เฝ้าระวังระบบ — two small, collapsible panels above the project list (plain DOM + SVG, no libraries):
//  1) สุขภาพระบบ: problems in the chosen range, the change against the range before, and the problems by kind as a stack of slabs
//  2) เหตุการณ์ไหลเข้า: system → cable → store → feed; a pulse runs along the cable when new events arrive, and "ตรวจการเชื่อมต่อ" times a read-only call
// The page owns the data (it passes `call`, `probe` and calls update(fleet) after every refresh); this module only draws.
import { h, svgIcon } from '../core/dom.js';
import { ago } from '../core/charts.js';
import { stateCounts } from './monitor-engine.js';
import { RANGES, BAR_KINDS, BAR_LABEL, BAR_TONE, LEVELS, problemTotal, barLevels, change, changeText, windows, rollOrder, snapshot, intakeDelta, probeText } from './monitor-board-engine.js';

const NS = 'http://www.w3.org/2000/svg';
const STORE_KEY = 'sand:monitor:board';
const STALE_MS = 60000;
const CABLE = 'M64 68 C88 68 96 86 120 86 C138 86 140 68 158 68';
let uid = 0;

const s = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : String(v));
  for (const c of kids.flat()) if (c != null) el.append(c);
  return el;
};
const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const CHEV = '<path d="M6 9l6 6 6-6"/>';

/**
 * @param {HTMLElement} host
 * @param {{ call: (op: string, params?: object) => Promise<any>, probe: () => Promise<{ok: boolean, ms: number}> }} api
 * @returns {{ update: (fleet: any) => void, destroy: () => void }}
 */
export function mountBoard(host, api) {
  const id = `mb${++uid}`;
  const st = { hours: 24, fleet: null, cur: null, prev: null, loading: true, error: '', loadedAt: 0, seq: 0, shown: '', snap: null, fresh: 0, probe: null, probing: false };
  let freshTimer = null; let dead = false;

  /* ---------- health ---------- */
  const seg = h('div', { class: 'tabs mon-seg mb-ranges', role: 'group', 'aria-label': 'ช่วงเวลาของสรุปปัญหา' });
  const num = h('output', { class: 'mb-num', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const delta = h('p', { class: 'mb-delta' });
  const stateLine = h('p', { class: 'mb-states muted' });
  const legend = h('ul', { class: 'mb-legend' });
  const slabs = BAR_KINDS.map((k, i) => Array.from({ length: LEVELS }, (_, lv) => s('rect', { class: 'mb-slab', x: 10 + i * 52, y: 100 - (lv + 1) * 11, width: 38, height: 8, rx: 2, 'data-tone': BAR_TONE[k], style: `--d:${lv * 24}ms` })));
  const chart = s('svg', { class: 'mb-chart', viewBox: '0 0 212 108', 'aria-hidden': 'true', focusable: 'false' }, s('path', { class: 'mb-base', d: 'M2 104.5 H210' }), slabs.flat());
  const retry = h('button', { class: 'btn btn-sm', type: 'button', onclick: () => load() }, 'ลองใหม่');
  const healthMsg = h('div', { class: 'mb-msg', role: 'status' });
  const health = h('section', { class: 'mb-card mb-health', 'aria-labelledby': `${id}-h` },
    h('div', { class: 'mb-head' }, h('h3', { id: `${id}-h` }, 'ปัญหาที่พบ'), seg),
    h('div', { class: 'mb-body' },
      h('div', { class: 'mb-fig' }, h('div', { class: 'mb-big' }, num, h('span', { class: 'mb-unit' }, 'ครั้ง')), delta, stateLine),
      h('div', { class: 'mb-bars' }, chart, legend)),
    healthMsg);

  function setNumber(n) {
    const text = n.toLocaleString('en-US'); const was = st.shown || text; const r = rollOrder(text, was); const animate = st.shown !== '' && r.turning > 0;
    num.replaceChildren(h('span', { class: 'sr-only' }, text), h('span', { class: 'mb-digits', 'aria-hidden': 'true' }, ...r.chars.map((ch, k) => (ch === ' ' ? null : h('span', { class: 'mb-d', style: `--i:${Math.max(0, r.order[k])}` },
      animate && r.order[k] >= 0 && r.before[k] !== ' ' ? h('i', { class: 'out' }, r.before[k]) : null, h('i', { class: animate && r.order[k] >= 0 ? 'in' : '' }, ch))))));   // the digits turn for the eye; a screen reader reads the whole number once
    st.shown = text;
  }
  function drawHealth() {
    const items = (st.fleet && st.fleet.items) || []; const rng = RANGES.find((r) => r[0] === st.hours) || RANGES[0];
    seg.replaceChildren(...RANGES.map(([hrs, label]) => h('button', { class: 'tab', type: 'button', 'aria-pressed': String(st.hours === hrs), onclick: () => { if (st.hours === hrs) return; st.hours = hrs; drawHealth(); load(); } }, label)));
    const c = st.fleet ? stateCounts(items) : null;
    stateLine.textContent = c ? `ตอนนี้: ล่ม ${c.down || 0} · ผิดพลาด ${c.error || 0} · เตือน ${c.warn || 0} · ปกติ ${c.ok || 0}` : '';
    const empty = st.fleet && !items.length; const have = !!st.cur;
    health.dataset.state = empty ? 'empty' : st.error && !have ? 'error' : have ? (st.loading ? 'stale' : st.error ? 'stale' : 'ready') : 'loading';
    healthMsg.replaceChildren(...(empty ? [h('span', null, 'ยังไม่มีโครงการ — เพิ่มเว็บไซต์ก่อน แล้วสรุปจะแสดงที่นี่')]
      : st.error ? [h('span', null, `โหลดสรุปไม่สำเร็จ — ${st.error}`), retry] : []));
    const total = have ? problemTotal(st.cur) : 0; const prevTotal = st.prev ? problemTotal(st.prev) : 0;
    if (have) setNumber(total); else num.replaceChildren(h('span', { class: 'mb-d' }, '—'));
    const ch = change(total, prevTotal);
    delta.className = `mb-delta is-${!have ? 'flat' : !total && ch.dir !== 'up' ? 'ok' : ch.dir}`;
    delta.textContent = have ? `${changeText(ch, total)} · ${rng[1]}` : '';
    const lv = barLevels(have ? st.cur : null);
    slabs.forEach((col, i) => col.forEach((r, k) => r.setAttribute('data-on', String(k < lv[i]))));
    legend.replaceChildren(...BAR_KINDS.map((k) => h('li', null, h('i', { class: 'mb-dot', 'data-tone': BAR_TONE[k], 'aria-hidden': 'true' }), h('b', null, have ? (Number(st.cur[k]) || 0).toLocaleString('en-US') : '—'), h('span', null, BAR_LABEL[k]))));
    chart.setAttribute('data-empty', String(have && !lv.some(Boolean)));
    brief();
  }
  async function load() {
    const my = ++st.seq; const w = windows(st.hours); st.loading = true; st.error = ''; drawHealth();
    try {
      const [cur, prev] = await Promise.all([api.call('feed', { level: 'problem', hours: w.cur.hours, limit: 1 }), api.call('feed', { level: 'problem', ...w.prev, limit: 1 })]);
      if (dead || my !== st.seq) return;
      st.cur = (cur && cur.kindCount) || {}; st.prev = (prev && prev.kindCount) || {}; st.loadedAt = Date.now();
    } catch (e) { if (dead || my !== st.seq) return; st.error = String((e && e.message) || 'ไม่ทราบสาเหตุ'); }
    st.loading = false; drawHealth();
  }

  /* ---------- intake ---------- */
  const pulseId = `${id}-cable`;
  const pulse = s('circle', { class: 'mb-pulse', r: 3.6, cx: 0, cy: 0, opacity: 0 });
  const motion = s('animateMotion', { dur: '0.9s', begin: 'indefinite', fill: 'freeze', calcMode: 'spline', keyTimes: '0;1', keySplines: '.4 0 .2 1' }, s('mpath', { href: `#${pulseId}` }));
  const fade = s('animate', { attributeName: 'opacity', values: '0;1;1;0', keyTimes: '0;.12;.85;1', dur: '0.9s', begin: 'indefinite' });
  pulse.append(motion, fade);
  const notes = [0, 1, 2].map((k) => s('rect', { class: 'mb-note', x: 238, y: 38 + k * 13, width: 52, height: 9, rx: 2.5, style: `--k:${k}` }));
  const dial = s('g', { class: 'mb-dial' }, s('circle', { cx: 192, cy: 62, r: 12, class: 'mb-ring' }), ...Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 4; return s('path', { class: 'mb-tick', d: `M${192 + Math.cos(a) * 6.5} ${62 + Math.sin(a) * 6.5} L${192 + Math.cos(a) * 9.6} ${62 + Math.sin(a) * 9.6}` }); }), s('path', { class: 'mb-hand', d: 'M192 62 L192 53.5' }));
  const scene = s('svg', { class: 'mb-scene', viewBox: '0 0 300 112', 'aria-hidden': 'true', focusable: 'false' },
    s('path', { class: 'mb-base', d: 'M6 102.5 H294' }),
    s('rect', { class: 'mb-box', x: 12, y: 36, width: 52, height: 58, rx: 8 }), s('rect', { class: 'mb-screen', x: 19, y: 43, width: 38, height: 26, rx: 3 }),
    s('path', { class: 'mb-ink', d: 'M24 51 H44 M24 57 H36 M24 63 H48' }), s('rect', { class: 'mb-box', x: 31, y: 94, width: 14, height: 6, rx: 2 }),
    s('path', { id: pulseId, class: 'mb-cable', d: CABLE }),
    s('rect', { class: 'mb-box', x: 158, y: 30, width: 68, height: 64, rx: 8 }), s('rect', { class: 'mb-door', x: 164, y: 36, width: 56, height: 52, rx: 5 }), dial,
    s('path', { class: 'mb-arrow', d: 'M228 62 H234 M231 59 L234.5 62 L231 65' }), notes, pulse);
  const newest = h('b', null, '—'); const flow = h('span', { class: 'muted' }, '');
  const freshEl = h('span', { class: 'mb-fresh', role: 'status', 'aria-live': 'polite' });
  const probeOut = h('span', { class: 'mb-probe muted', role: 'status', 'aria-live': 'polite' });
  const probeBtn = h('button', { class: 'btn btn-sm', type: 'button', onclick: () => runProbe() }, 'ตรวจการเชื่อมต่อ');
  const intake = h('section', { class: 'mb-card mb-intake', 'aria-labelledby': `${id}-i` },
    h('div', { class: 'mb-head' }, h('h3', { id: `${id}-i` }, 'เหตุการณ์ไหลเข้า'), probeBtn),
    h('div', { class: 'mb-body' },
      h('div', { class: 'mb-flow' }, scene, h('div', { class: 'mb-caps', 'aria-hidden': 'true' }, h('span', null, 'ระบบที่แนบ'), h('span', null, 'ที่เก็บบันทึก'), h('span', null, 'รายการเหตุการณ์'))),
      h('div', { class: 'mb-read' }, h('p', { class: 'mb-last' }, newest, h('small', { class: 'muted' }, 'เหตุการณ์ล่าสุดที่เข้ามา')), h('p', null, flow), h('p', null, freshEl), h('p', null, probeOut))));

  function drawIntake() {
    const sn = snapshot(st.fleet);
    newest.textContent = sn.newest ? ago(sn.newest) : '—';
    flow.textContent = st.fleet ? (sn.sites ? `24 ชม.: ${sn.total.toLocaleString('en-US')} เหตุการณ์ จาก ${sn.sites} ระบบ` : 'ยังไม่มีระบบที่แนบไว้') : 'กำลังโหลด…';
    freshEl.textContent = st.fresh ? `+${st.fresh.toLocaleString('en-US')} เหตุการณ์ใหม่` : '';
    probeOut.textContent = st.probing ? 'กำลังตรวจ…' : st.probe ? probeText(st.probe) : '';
    probeOut.dataset.tone = st.probe && !st.probe.ok && !st.probing ? 'error' : '';
    probeBtn.disabled = st.probing;
  }
  function go(turn) {
    if (!reduced()) { try { motion.beginElement(); fade.beginElement(); } catch { /* SMIL not available: the readout still says it */ } }
    intake.classList.remove('is-go'); void intake.offsetWidth; if (turn !== false) intake.classList.add('is-go');
  }
  async function runProbe() {
    if (st.probing || dead) return;
    st.probing = true; st.probe = null; drawIntake(); go(false);
    let r; try { r = await api.probe(); } catch { r = { ok: false, ms: 0 }; }
    if (dead) return;
    st.probing = false; st.probe = r; drawIntake(); if (r.ok) go();
  }

  /* ---------- shell: one collapsible block ---------- */
  const brief = () => {
    const rng = RANGES.find((r) => r[0] === st.hours) || RANGES[0]; const have = !!st.cur;
    briefEl.textContent = st.error && !have ? 'โหลดสรุปไม่สำเร็จ' : have ? `ปัญหา ${rng[1]}: ${problemTotal(st.cur).toLocaleString('en-US')} ครั้ง · ${changeText(change(problemTotal(st.cur), problemTotal(st.prev)), problemTotal(st.cur))}` : 'กำลังโหลด…';
  };
  const briefEl = h('span', { class: 'mb-brief' });
  let open = true; try { open = window.localStorage.getItem(STORE_KEY) !== '0'; } catch { /* default open */ }
  const root = h('details', { class: 'mon-board', open },
    h('summary', null, h('span', { class: 'mb-title' }, 'ภาพรวมสุขภาพระบบ'), briefEl, h('span', { class: 'mb-chev', 'aria-hidden': 'true' }, svgIcon(CHEV, 18))),
    h('div', { class: 'mb-grid' }, health, intake));
  root.addEventListener('toggle', () => { try { window.localStorage.setItem(STORE_KEY, root.open ? '1' : '0'); } catch { /* ignore */ } });
  host.append(root);
  drawHealth(); drawIntake(); load();

  return {
    update(fleet) {
      if (dead) return;
      const cur = snapshot(fleet); const d = intakeDelta(st.snap, cur); st.snap = cur; st.fleet = fleet;
      if (d.fresh) { st.fresh = d.n; go(); clearTimeout(freshTimer); freshTimer = setTimeout(() => { st.fresh = 0; drawIntake(); }, 8000); }
      drawHealth(); drawIntake();
      if (!st.loading && Date.now() - st.loadedAt > STALE_MS) load();
    },
    destroy() { dead = true; st.seq += 1; clearTimeout(freshTimer); root.remove(); }
  };
}
