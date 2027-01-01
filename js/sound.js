// 効果音と読み上げ。どちらも画面を一度押した後でないと鳴らない
let ctx = null;

export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  ctx ??= AC ? new AC() : null;
  ctx?.resume();
  if (window.speechSynthesis) {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }
}

function tone(freq, dur, { type = 'sine', gain = 0.25, at = 0 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}

export const ready = () => { tone(880, 0.12); tone(1320, 0.18, { at: 0.1 }); };

export function impact(power = 1) {
  if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * 0.09);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 4;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf;
  g.gain.value = 0.5 * Math.min(1.2, power);
  src.connect(g).connect(ctx.destination);
  src.start();
  tone(1900, 0.07, { type: 'triangle', gain: 0.3 });
}

export const cup = () => [660, 880, 1100, 1320].forEach((f, i) => tone(f, 0.2, { at: i * 0.09 }));

export function say(text) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP';
  u.rate = 1.05;
  speechSynthesis.speak(u);
}
