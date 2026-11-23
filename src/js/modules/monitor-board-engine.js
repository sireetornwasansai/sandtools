// เฝ้าระวังระบบ — pure helpers of the two small panels at the top of #/monitor (no DOM, no network; unit-tested).
//  · health board: problems in the chosen range, how it changed against the range before, and the problems by kind (the bars)
//  · intake: did new events arrive since the last look (a pulse runs along the cable), and how fast did the backend answer
import { fmtDuration } from './monitor-engine.js';

/** Ranges of the health board: [hours the backend knows (feed accepts 1·6·24·168·720), label]. */
export const RANGES = [[24, '24 ชม.'], [168, '7 วัน'], [720, '30 วัน']];
/** Kinds drawn as columns — the ones that can be a problem. Page views and user events are not problems. */
export const BAR_KINDS = ['er', 'tk', 'lg', 'hc'];
export const BAR_LABEL = { er: 'ข้อผิดพลาด', tk: 'งานล้มเหลว', lg: 'บันทึกที่มีปัญหา', hc: 'เว็บล่ม' };
export const BAR_TONE = { er: 'error', tk: 'warning', lg: 'warning', hc: 'error' };
export const LEVELS = 9;
const COUNT_KINDS = ['er', 'tk', 'lg', 'hc', 'ev'];
const num = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };

/** Problems in all of the kinds the feed lists (er · tk · lg · hc · ev) from `kindCount` of a feed asked with level=problem. */
export const problemTotal = (kindCount) => COUNT_KINDS.reduce((a, k) => a + num(kindCount && kindCount[k]), 0);

/** Column heights 0..LEVELS for BAR_KINDS: scaled to the biggest column, and never 0 for a kind that has at least one problem. */
export function barLevels(kindCount) {
  const v = BAR_KINDS.map((k) => num(kindCount && kindCount[k])); const max = Math.max(0, ...v);
  return v.map((n) => (n <= 0 || max <= 0 ? 0 : Math.max(1, Math.round((n / max) * LEVELS))));
}

/** @returns {{dir: 'flat'|'up'|'down'|'new', pct: number}} problems now against the range before (more problems = 'up' = worse). */
export function change(cur, prev) {
  const a = num(cur); const b = num(prev);
  if (a === b) return { dir: 'flat', pct: 0 };
  if (b === 0) return { dir: 'new', pct: 0 };
  return { dir: a > b ? 'up' : 'down', pct: Math.round((Math.abs(a - b) / b) * 100) };
}
export function changeText(c, total = 1) {
  if (!total && c.dir !== 'up') return c.dir === 'down' ? `ไม่มีปัญหาแล้ว (ช่วงก่อนมี)` : 'ไม่มีปัญหาในช่วงนี้';
  if (c.dir === 'flat') return 'เท่ากับช่วงก่อน';
  if (c.dir === 'new') return 'ช่วงก่อนไม่มีปัญหา';
  return `${c.dir === 'up' ? 'เพิ่มขึ้น' : 'ลดลง'} ${c.pct}% จากช่วงก่อน`;
}

/** The two feed calls of a range: the current one (the feed's own `hours`) and the equally long one right before it (explicit from / to, ms). */
export function windows(hours, now = Date.now()) {
  const base = now - (now % 20000); const span = hours * 3600000;
  return { cur: { hours }, prev: { from: base - 2 * span, to: base - span } };
}

/** Digit by digit: which characters of `now` differ from `was` (compared from the right). order[k] = turn of the k-th char (0 = the last one to change turns first), -1 = unchanged. */
export function rollOrder(now, was) {
  const w = Math.max(String(now).length, String(was).length);
  const chars = String(now).padStart(w, ' ').split(''); const before = String(was).padStart(w, ' ').split('');
  const order = chars.map(() => -1); let turning = 0;
  for (let k = w - 1; k >= 0; k--) if (chars[k] !== before[k]) { order[k] = turning; turning++; }
  return { chars, before, order, turning };
}

/** What the monitor knows about the flow of events at one look: total of the 24 h counters, the newest event time, the number of systems. */
export function snapshot(fleet) {
  const items = (fleet && Array.isArray(fleet.items) && fleet.items) || []; let total = 0; let newest = 0;
  for (const p of items) { total += num(p.err24) + num(p.warn24) + num(p.ok24) + num(p.fail24) + num(p.ev24); newest = Math.max(newest, Number(p.lastEvent) || 0); }
  return { total, newest, sites: items.length };
}
/** New events since the last look? (the newest event time moved forward). n = how many more, at least 1. */
export function intakeDelta(prev, cur) {
  if (!prev || !cur || !(cur.newest > prev.newest)) return { fresh: false, n: 0 };
  return { fresh: true, n: Math.max(1, cur.total - prev.total) };
}
export function probeText(r) {
  if (!r) return '';
  return r.ok ? `ตอบกลับใน ${fmtDuration(r.ms)}` : 'เชื่อมต่อไม่ได้ — ลองรีเฟรช หรือตรวจ Backend';
}
