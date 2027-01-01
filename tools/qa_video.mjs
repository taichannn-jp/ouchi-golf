// 録画した映像をカメラの代わりにして、スマホ役と画面役を実際につないで確かめる
// VIDEO=swing.y4m node tools/qa_video.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(process.env.PW_FROM || `${process.env.HOME}/games/_qa_tools/package.json`);
const { chromium } = require('playwright-core');

const BASE = process.env.BASE || 'http://127.0.0.1:8787/';
const SECONDS = Number(process.env.SECONDS || 40);
const MODE = process.env.MODE || 'pair';
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=metal', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-video-capture=${process.env.VIDEO}`, '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const errors = [];
const watch = (page, name) => {
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
};
const hook = (page) => page.evaluate(() => {
  const d = window.__golf.detector, orig = d.push.bind(d);
  window.__frames = []; window.__ev = []; window.__n = 0; window.__body = 0; window.__t0 = performance.now();
  d.push = (f) => {
    const ev = orig(f);
    window.__n++; if (f.p) window.__body++; window.__frames.push(f);
    for (const e of ev) window.__ev.push({ s: (performance.now() - window.__t0) / 1000, type: e.type, state: e.state, why: e.why, f: e.features });
    return ev;
  };
});

const screenCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await screenCtx.addInitScript((view) => {
  const p = { id: 'a', name: 'テスト', hand: 'right', sevenYd: 140, refs: [], best: {} };
  localStorage.setItem('ouchi-golf-v1', JSON.stringify({ players: [p], current: 'a', view, voice: false, club: 'i7', mode: 'practice' }));
}, process.env.VIEW || 'behind');
const screen = await screenCtx.newPage();
watch(screen, 'screen');
let phone = null;

if (MODE === 'pair') {
  await screen.goto(`${BASE}screen.html`);
  await screen.click('#startBtn');
  await hook(screen);
  const code = await screen.textContent('#code');
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
  phone = await phoneCtx.newPage();
  watch(phone, 'phone');
  await phone.goto(`${BASE}cam.html#${code}`);
  await phone.click('#startBtn');
  await screen.waitForSelector('#pair', { state: 'hidden', timeout: 30000 });
  console.log('接続できた');
} else {
  await screen.goto(`${BASE}screen.html?solo=1`);
  await screen.click('#startBtn');
  await screen.waitForSelector('#start', { state: 'hidden', timeout: 60000 });
  await hook(screen);
}

let shot = false;
for (let i = 0; i < SECONDS; i++) {
  await screen.waitForTimeout(1000);
  if (!shot && await screen.isVisible('#result')) {
    shot = true;
    await screen.screenshot({ path: `/tmp/ouchi-qa/${MODE}-result.png` });
    if (phone) await phone.screenshot({ path: '/tmp/ouchi-qa/phone-cam.png' });
  }
}
const r = await screen.evaluate(() => ({ n: window.__n, body: window.__body, sec: (performance.now() - window.__t0) / 1000, ev: window.__ev, history: window.__golf.state().history }));
console.log(`受け取ったコマ ${r.n} (体あり ${r.body}) / ${r.sec.toFixed(0)}秒 = 毎秒${(r.n / r.sec).toFixed(0)}コマ`);
for (const e of r.ev) {
  if (e.type === 'state') console.log(e.s.toFixed(1), e.state, e.why || '');
  else console.log(e.s.toFixed(1), '★', e.type, JSON.stringify(e.f, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
}
console.log('打球', r.history);
console.log('エラー', errors);
if (process.env.DUMP) writeFileSync(process.env.DUMP, JSON.stringify(await screen.evaluate(() => window.__frames)));
await browser.close();
