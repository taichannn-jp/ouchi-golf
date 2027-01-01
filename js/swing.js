// 体の点の時系列から1回の振りを切り出す。画面や端末に依存しない。
// 入力: { t: ms, a: 横/縦の比, p: [[x, y, 見え具合] × 33] } (x, y は 0〜1)
export const DEFAULTS = {
  stillMs: 450,      // 構えとみなす静止時間
  stillRange: 0.14,  // 静止の許容(胴の長さ比)
  minTop: 0.45,      // 手がこれ以上上がったら振りとみなす
  minSpeed: 2.6,     // 手の速さの下限(胴の長さ/秒)
  maxDownMs: 900,
};

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

// 1コマを扱いやすい形にする。左打ちは左右を反転して右打ちと同じ扱いにする
export function readFrame(frame, hand = 'right') {
  const { t, a = 1, p } = frame;
  if (!p || p.length < 25) return null;
  const m = hand === 'left' ? -1 : 1;
  const P = (i) => ({ x: p[i][0] * a * m, y: p[i][1], v: p[i][2] ?? 1 });
  const [ls, rs, lh, rh, lw, rw, nose] = [11, 12, 23, 24, 15, 16, 0].map(P);
  if (Math.min(ls.v, rs.v) < 0.35 || Math.max(lh.v, rh.v) < 0.35) return null;
  if (Math.max(lw.v, rw.v) < 0.25) return null;
  const sh = mid(ls, rs);
  const hip = mid(lh, rh);
  const wl = Math.max(lw.v, 0.05), wr = Math.max(rw.v, 0.05);
  const hands = { x: (lw.x * wl + rw.x * wr) / (wl + wr), y: (lw.y * wl + rw.y * wr) / (wl + wr) };
  const torso = dist(sh, hip);
  if (torso < 0.04) return null;
  return {
    t, sh, hip, hands, torso,
    head: { x: nose.x, y: nose.y },
    gap: dist(lw, rw) / torso,
    gapReliable: Math.min(lw.v, rw.v) > 0.5,
    shW: Math.abs(ls.x - rs.x),
    tilt: (Math.atan2(sh.x - hip.x, hip.y - sh.y) * 180) / Math.PI,
  };
}

export class SwingDetector {
  constructor(opts = {}) {
    this.opt = { ...DEFAULTS, ...opts };
    this.hand = opts.hand || 'right';
    this.reset();
  }

  setHand(hand) {
    if (hand !== this.hand) {
      this.hand = hand;
      this.reset();
    }
  }

  reset() {
    this.state = 'search';
    this.win = [];
    this.frames = [];
    this.recent = [];
    this.hist = [];
    this.base = null;
    this.lastT = -Infinity;
    this.lostAt = null;
    this.debug = '';
  }

  _to(state, why = '') {
    this.state = state;
    this.debug = why;
    if (state === 'wait') {
      this.win = [];
      this.frames = [];
      this.base = null;
    }
  }

  // 戻り値はこのコマで起きた出来事の配列
  push(raw) {
    const events = [];
    if (raw.t < this.lastT - 1000) this.reset(); // 撮る側を開き直すと時刻が戻る
    if (raw.t <= this.lastT) return events;
    this.lastT = raw.t;
    const f = readFrame(raw, this.hand);
    if (!f) {
      this.lostAt ??= raw.t;
      if (raw.t - this.lostAt > 600 && this.state !== 'search') {
        if (this.state === 'finish') events.push(this._finish());
        this._to('search', 'lost');
        events.push({ type: 'state', state: 'search' });
      }
      return events;
    }
    this.lostAt = null;
    // 手の位置の震えを3コマの中央値で抑える
    this.recent.push(f.hands);
    if (this.recent.length > 3) this.recent.shift();
    f.raw = f.hands;
    if (this.state === 'wait' || this.state === 'ready' || this.state === 'search') f.hands = { x: median(this.recent.map((h) => h.x)), y: median(this.recent.map((h) => h.y)) };

    // 上げ始めをさかのぼって探すため、直近3秒を残す
    this.hist.push(f);
    while (f.t - this.hist[0].t > 3000) this.hist.shift();

    const before = this.state;
    if (this.state === 'search') this._to('wait');
    const handler = this['_' + this.state];
    if (handler) handler.call(this, f, events);
    if (this.state !== before) events.push({ type: 'state', state: this.state, why: this.debug });
    return events;
  }

  // 直近のコマで手が低い位置に止まっていれば、その姿勢を返す
  _address(f) {
    const o = this.opt;
    this.win.push(f);
    while (this.win.length && f.t - this.win[0].t > o.stillMs + 150) this.win.shift();
    if (f.t - this.win[0].t < o.stillMs) return null;
    const c = { x: mean(this.win.map((w) => w.hands.x)), y: mean(this.win.map((w) => w.hands.y)) };
    const sh = mean(this.win.map((w) => w.sh.y));
    const torso = median(this.win.map((w) => w.torso));
    const still = this.win.every((w) => dist(w.hands, c) < o.stillRange * torso);
    const low = (c.y - sh) / torso > 0.45;
    const together = !f.gapReliable || median(this.win.map((w) => w.gap)) < 0.75;
    if (!still || !low || !together) return null;
    const avg = (get) => mean(this.win.map(get));
    return {
      torso,
      hands: c,
      head: { x: avg((w) => w.head.x), y: avg((w) => w.head.y) },
      hip: { x: avg((w) => w.hip.x), y: avg((w) => w.hip.y) },
      shW: avg((w) => w.shW),
      tilt: avg((w) => w.tilt),
    };
  }

  _wait(f) {
    const base = this._address(f);
    if (!base) return;
    this.base = base;
    this.startT = f.t;
    this._to('ready');
  }

  _ready(f) {
    // 立ち位置を直して止まったら、基準を新しくする
    const b = (this.base = this._address(f) || this.base);
    const d = dist(f.hands, b.hands) / b.torso;
    if (dist(f.hip, b.hip) / b.torso > 0.45) return this._to('wait', 'moved');
    if (f.gapReliable && f.gap > 1.2) return this._to('wait', 'apart');
    if (d < 0.08) {
      this.startT = f.t;
      this.frames = [f];
    } else {
      this.frames.push(f);
      if (d > 0.35) {
        this.maxH = 0;
        this.top = f;
        this._to('back');
      } else if (f.t - this.startT > 2500) {
        this._to('wait', 'drift');
      }
    }
  }

  _back(f) {
    const b = this.base, o = this.opt;
    this.frames.push(f);
    const h = (b.hands.y - f.hands.y) / b.torso;
    if (dist(f.hip, b.hip) / b.torso > 0.9) return this._to('wait', 'walked');
    if (h > this.maxH) {
      this.maxH = h;
      this.top = f;
    }
    if (this.maxH > o.minTop && h < this.maxH - 0.22) {
      this.low = null;
      return this._to('down');
    }
    if (this.maxH <= o.minTop && dist(f.hands, b.hands) / b.torso < 0.2) {
      this.startT = f.t;
      this.frames = [f];
      return this._to('ready', 'waggle');
    }
    if (f.t - this.startT > 5000) this._to('wait', 'slow');
    return undefined;
  }

  _down(f, events) {
    const b = this.base, o = this.opt;
    this.frames.push(f);
    const h = (b.hands.y - f.hands.y) / b.torso;
    if (!this.impact) {
      // 当たる瞬間は手がぶれて、構えの高さまで下りて読めないことがある。
      // 構えの近くまで来るか、下がりきって上がり直した所を当たった瞬間とする
      if (!this.low || h < this.low.h) this.low = { h, f };
      if (h <= 0.22) this.impact = f;
      else if (this.low.h < 0.6 && h > this.low.h + 0.25) this.impact = this.low.f;
      else if (h > this.maxH) {
        this.maxH = h;
        this.top = f;
        this.low = null;
        return this._to('back', 'retop');
      } else if (f.t - this.top.t > o.maxDownMs) return this._to('wait', 'no-impact');
      return undefined;
    }
    if (f.t - this.impact.t < 70) return undefined;
    const peak = this._peakSpeed(this.top.t, f.t);
    const downMs = this.impact.t - this.top.t;
    const near = Math.abs(this.impact.hands.x - b.hands.x) / b.torso < 1.1;
    const gaps = this.frames.filter((w) => w.gapReliable && w.t >= this.top.t).map((w) => w.gap);
    const together = !gaps.length || median(gaps) < 1.1;
    if (peak < o.minSpeed || downMs > o.maxDownMs || !near || !together) {
      const why = peak < o.minSpeed ? 'too-slow' : !together ? 'apart' : 'off';
      this.impact = null;
      return this._to('wait', why);
    }
    this.peak = peak;
    events.push({ type: 'impact', features: this._features(false) });
    this._to('finish');
    return undefined;
  }

  _finish(f, events) {
    if (f) {
      this.frames.push(f);
      if (f.t - this.impact.t < 900) return undefined;
    }
    const ev = { type: 'swing', features: this._features(true), from: this.startT, to: this.lastT };
    this.impact = null;
    this.coolT = this.lastT;
    this._to('cool');
    events?.push(ev);
    return ev;
  }

  _cool(f) {
    // 振り終わりの姿勢から構え直すまで待つ
    if (f.t - this.coolT > 700) this._to('wait');
  }

  // 90ms以上離れた2コマの間で測ると、点の震えに強い
  _peakSpeed(from, to) {
    const fs = this.frames.filter((w) => w.t >= from && w.t <= to);
    let best = 0;
    for (let i = 0, j = 0; i < fs.length; i++) {
      while (j < fs.length && fs[j].t - fs[i].t < 90) j++;
      if (j >= fs.length) break;
      let len = 0;
      for (let k = i + 1; k <= j; k++) len += dist(fs[k].hands, fs[k - 1].hands);
      best = Math.max(best, len / this.base.torso / ((fs[j].t - fs[i].t) / 1000));
    }
    return best;
  }

  // 上げ始め: 頂点から時間をさかのぼり、手が低い位置で最後に止まっていた時刻
  _takeawayStart(top) {
    const b = this.base, T = b.torso, fs = this.hist;
    for (let i = fs.length - 1; i >= 0; i--) {
      const w = fs[i];
      if (w.t >= top.t || (b.hands.y - w.hands.y) / T > this.maxH * 0.35) continue;
      let j = i;
      while (j > 0 && w.t - fs[j].t < 200) j--;
      if (w.t - fs[j].t < 200) break;
      if (fs.slice(j, i).every((q) => dist(q.hands, w.hands) / T < 0.06)) return w.t;
    }
    return Math.max(this.startT, top.t - 1500);
  }

  _features(full) {
    const b = this.base;
    const T = b.torso;
    const top = this.top, imp = this.impact;
    const startT = this._takeawayStart(top);
    const back = this.frames.filter((w) => w.t >= startT && w.t <= top.t);
    const down = this.frames.filter((w) => w.t > top.t && w.t <= imp.t);
    const after = this.frames.filter((w) => w.t > imp.t);
    const minShW = Math.min(...back.map((w) => w.shW));
    const turn = (Math.acos(Math.max(0, Math.min(1, minShW / (b.shW || 1e-6)))) * 180) / Math.PI;

    // 手の通り道: 同じ高さで、下ろす時が上げる時より前(ボール側)に出ているか
    const lo = this.maxH * 0.25, hi = this.maxH * 0.8;
    const band = (list) => list.filter((w) => {
      const h = (b.hands.y - w.hands.y) / T;
      return h > lo && h < hi;
    });
    const bb = band(back), bd = band(down);
    const overTop = bb.length && bd.length ? (mean(bd.map((w) => w.hands.x)) - mean(bb.map((w) => w.hands.x))) / T : 0;

    return {
      // 構えで肩が横幅いっぱいに見えれば正面、重なって細く見えれば後ろから撮っている
      view: b.shW / T < 0.45 ? 'behind' : 'face',
      speed: this.peak,
      tempo: (top.t - startT) / Math.max(1, imp.t - top.t),
      backMs: Math.round(top.t - startT),
      downMs: Math.round(imp.t - top.t),
      top: this.maxH,
      turn,
      headShift: (imp.head.x - b.head.x) / T,
      headSway: Math.min(0, ...back.map((w) => (w.head.x - b.head.x) / T)),
      hipShift: (imp.hip.x - b.hip.x) / T,
      handsAhead: (imp.hands.x - b.hands.x) / T,
      tiltLoss: b.tilt - imp.tilt,
      overTop,
      finish: full && after.length ? Math.max(...after.map((w) => (b.hands.y - w.hands.y) / T)) : null,
      fps: this.frames.length > 1
        ? Math.round((1000 * (this.frames.length - 1)) / (this.frames[this.frames.length - 1].t - this.frames[0].t))
        : 0,
    };
  }
}
