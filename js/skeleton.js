// 体の点を線で描く
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
const DOTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

export function drawPose(ctx, p, map, { color = '#7CFFB2', width = 3 } = {}) {
  if (!p) return;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  for (const [i, j] of BONES) {
    if ((p[i][2] ?? 1) < 0.3 || (p[j][2] ?? 1) < 0.3) continue;
    ctx.beginPath();
    ctx.moveTo(...map(p[i]));
    ctx.lineTo(...map(p[j]));
    ctx.stroke();
  }
  for (const i of DOTS) {
    if ((p[i][2] ?? 1) < 0.3) continue;
    ctx.beginPath();
    ctx.arc(...map(p[i]), width * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  if ((p[0][2] ?? 1) > 0.3) {
    ctx.beginPath();
    ctx.arc(...map(p[0]), width * 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// video を object-fit: contain で表示している上に重ねる
export function overlayPose(canvas, video, frame, mirror = false) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const d = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * d)) canvas.width = Math.round(w * d);
  if (canvas.height !== Math.round(h * d)) canvas.height = Math.round(h * d);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!frame?.p || !video.videoWidth) return;
  const s = Math.min(w / video.videoWidth, h / video.videoHeight);
  const vw = video.videoWidth * s, vh = video.videoHeight * s;
  drawPose(ctx, frame.p, ([x, y]) => [(w - vw) / 2 + (mirror ? 1 - x : x) * vw, (h - vh) / 2 + y * vh], { width: Math.max(2, vw / 140) });
}

// 振りを小さな枠で繰り返し見せる。前の振りは薄く重ねる
export class Replay {
  constructor(canvas) {
    this.canvas = canvas;
    this.now = null;
    this.prev = null;
    const loop = (ms) => {
      this.draw(ms);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  set(frames) {
    const fs = frames.filter((f) => f.p);
    if (fs.length < 5) return;
    this.prev = this.now;
    const p = fs[0].p, a = fs[0].a;
    const hip = { x: ((p[23][0] + p[24][0]) / 2) * a, y: (p[23][1] + p[24][1]) / 2 };
    const sh = { x: ((p[11][0] + p[12][0]) / 2) * a, y: (p[11][1] + p[12][1]) / 2 };
    this.now = { fs, hip, torso: Math.hypot(sh.x - hip.x, sh.y - hip.y) || 0.2, t0: fs[0].t, dur: fs[fs.length - 1].t - fs[0].t };
    this.start = performance.now();
  }

  draw(ms) {
    const c = this.canvas;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== w * 2) c.width = w * 2;
    if (c.height !== h * 2) c.height = h * 2;
    const ctx = c.getContext('2d');
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!this.now) return;
    // ゆっくり(0.4倍速)で繰り返す
    const u = ((ms - this.start) * 0.4) % (this.now.dur + 400);
    const put = (s, color) => {
      const t = s.t0 + Math.min(u, s.dur);
      let f = s.fs[0];
      for (const q of s.fs) if (q.t <= t) f = q;
      const k = h / (s.torso * 5);
      drawPose(ctx, f.p, ([x, y]) => [w / 2 + (x * f.a - s.hip.x) * k, h * 0.55 + (y - s.hip.y) * k], { color, width: 2.5 });
    };
    if (this.prev) put(this.prev, 'rgba(255,255,255,0.28)');
    put(this.now, '#7CFFB2');
  }
}
