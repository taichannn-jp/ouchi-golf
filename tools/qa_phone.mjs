// iPhoneで使う画面(1台モードとカメラ側)の重なり確認。VIDEO=swing.y4m node tools/qa_phone.mjs
import { createRequire } from 'node:module';
const require = createRequire(process.env.PW_FROM || `${process.env.HOME}/games/_qa_tools/package.json`);
const { chromium } = require('playwright-core');
const BASE = process.env.BASE || 'http://127.0.0.1:8787/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${process.env.VIDEO}`] });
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


for (const [label, vp] of Object.entries({ phone: [390, 844], small: [375, 667], land: [844, 390] })) {
  for (const target of ['screen.html?solo=1', 'cam.html#abcdefgh']) {
    const ctx = await browser.newContext({ viewport: { width: vp[0], height: vp[1] }, hasTouch: true, permissions: ['camera'] });
    const page = await ctx.newPage();
    await page.goto(BASE + target);
    await page.click('#startBtn');
    await page.waitForSelector('#start', { state: 'hidden', timeout: 60000 });
    const name = `${label}-${target.startsWith('cam') ? 'cam' : 'solo'}`;
    const check = async (step) => {
      const o = await overlaps(page);
      if (o.length) bad++;
      console.log(name, step, o.length ? `重なり ${o.join(' / ')}` : '重なり0');
      await page.screenshot({ path: `/tmp/ouchi-qa/${name}-${step}.png` });
    };
    await page.waitForTimeout(1500);
    await check('wait');
    if (name.endsWith('solo')) {
      await page.waitForSelector('#result:not([hidden])', { timeout: 60000 });
      await check('result');
    }
    await ctx.close();
  }
}
console.log('重なりのあった画面', bad);
await browser.close();
