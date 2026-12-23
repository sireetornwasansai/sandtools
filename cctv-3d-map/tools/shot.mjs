// ถ่ายภาพหน้าเว็บด้วย Playwright (ใช้ตรวจสอบตอนพัฒนา) : node tools/shot.mjs <url> <out.png> [js-to-eval-before-shot] [wait-ms]
import { createRequire } from 'node:module';
const require = createRequire(process.env.PW_DIR || '/opt/npm-tools/node_modules/'); const { chromium } = require('playwright');
const [url, out, pre, wait] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: Number(process.env.W || 1400), height: Number(process.env.H || 860) } });
const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
await p.goto(url); await p.waitForTimeout(Number(wait || 2500));
if (pre) await p.evaluate(pre);
await p.waitForTimeout(Number(process.env.POST || 1500)); await p.screenshot({ path: out }); console.log(errs.length ? errs.join('\n') : 'no errors'); await b.close();
