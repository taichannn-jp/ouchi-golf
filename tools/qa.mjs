// 実際のブラウザで操作して確かめる。先に node tools/serve.mjs を動かす
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(process.env.PW_FROM || `${process.env.HOME}/games/_qa_tools/package.json`);
const { chromium } = require('playwright-core');

const BASE = process.env.BASE || 'http://127.0.0.1:8787/';
const OUT = process.env.OUT || '/tmp/ouchi-qa';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
let bad = 0;

const overlaps = (page) => page.evaluate(() => {
  const els = [...document.querySelectorAll('#hud .bar button, #status, #result, #pair, #history, #advice, #replayBox, #camBox')]
    .filter((e) => e.offsetParent !== null && !e.closest('[hidden]'));
  const name = (e) => e.id || e.textContent.trim().slice(0, 10);
  const rects = els.map((e) => [name(e), e.getBoundingClientRect()]);
  const out = [];
  for (let i = 0; i < rects.length; i++) {
    const [n, a] = rects[i];
    if (a.left < -1 || a.top < -1 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1) out.push(`${n} はみ出し`);
    // はみ出た中身が切られていないか
    const e = els[i];
    if (e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 0) out.push(`${n} 中身が切れ`);
    for (let j = i + 1; j < rects.length; j++) {
      const [m, b] = rects[j];
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 1 && h > 1) out.push(`${n} × ${m}`);
    }
  }
  return out;
});

for (const [label, vp] of Object.entries({ pc: [1440, 900], tv: [1280, 720], phone: [390, 844], small: [375, 667], land: [844, 390] })) {
  const ctx = await browser.newContext({ viewport: { width: vp[0], height: vp[1] }, hasTouch: label !== 'pc' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${label}: ${m.text()}`));
  await page.goto(`${BASE}screen.html`);
  await page.click('#startBtn');
  await page.waitForTimeout(1500);
  const check = async (step) => {
    const o = await overlaps(page);
    if (o.length) bad++;
    console.log(label, step, o.length ? `重なり ${o.join(' / ')}` : '重なり0');
    await page.screenshot({ path: `${OUT}/${label}-${step}.png` });
  };
  await check('1-wait');
  await page.click('#demoBtn');
  await page.waitForTimeout(3600);
  await check('2-fly');
  await page.waitForSelector('#result:not([hidden])', { timeout: 20000 });
  await page.waitForTimeout(600);
  await check('3-result');
  const st = await page.evaluate(() => {
    const s = window.__golf.state();
    return { total: Math.round(s.shot.totalYd), name: s.shot.name, advice: s.shot.advice?.title };
  });
  console.log(label, '1球目', JSON.stringify(st));
  await page.click('[data-mode="pin"]');
  await page.click('#demoBtn');
  await page.waitForSelector('#result:not([hidden])', { timeout: 20000 });
  await page.waitForTimeout(400);
  await check('4-pin');
  await page.click('#playerBtn');
  await page.screenshot({ path: `${OUT}/${label}-5-settings.png` });
  await page.click('[data-hand="left"]');
  await page.click('#close');
  await ctx.close();
}
console.log('エラー', errors.length, errors.slice(0, 8));
console.log('重なりのあった画面', bad);
await browser.close();
process.exit(errors.length || bad ? 1 : 0);
