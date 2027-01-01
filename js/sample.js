// 試し打ちと自動テストで使う、作り物の振り。体の点33個を時刻ごとに返す。
const lerp = (a, b, u) => a + (b - a) * u;
const ease = (u) => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, u)))) / 2;

export function sampleSwing({
  hand = 'right', fps = 60, aspect = 0.5625, still = 900, back = 750, down = 260, follow = 1000,
  headShift = 0, turnCos = 0.6, overTop = 0, tiltLoss = 0, t0 = 0, jitter = 0.002, view = 'face',
} = {}) {
  const m = hand === 'left' ? -1 : 1;
  const frames = [];
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * jitter;
  const total = still + back + down + follow;
  const torso = 0.22;
  const step = 1000 / fps;
  for (let t = 0; t <= total; t += step) {
    // 手の位置は胴の長さを1とした、構えからの差
    let hx = 0, hy = 0, turn = 1, head = 0, tilt = view === 'behind' ? 32 : 2;
    if (t > still && t <= still + back) {
      const u = ease((t - still) / back);
      hx = lerp(0, -0.75, u) + Math.sin(u * Math.PI) * -0.25;
      hy = lerp(0, -1.25, u);
      turn = lerp(1, turnCos, u);
    } else if (t > still + back && t <= still + back + down) {
      const u = ((t - still - back) / down) ** 1.6;
      hx = lerp(-0.75, 0, u) + Math.sin(u * Math.PI) * (-0.25 + overTop);
      hy = lerp(-1.25, 0, u);
      turn = lerp(turnCos, 1, u);
      head = headShift * u;
      tilt -= tiltLoss * u;
    } else if (t > still + back + down) {
      const u = ease((t - still - back - down) / 500);
      hx = lerp(0, 0.7, u) + Math.sin(u * Math.PI) * 0.35;
      hy = lerp(0, -1.3, u);
      head = headShift;
      tilt -= tiltLoss;
    }
    const hip = { x: 0.5 * aspect, y: 0.55 };
    const rad = (tilt * Math.PI) / 180;
    const sh = { x: hip.x + Math.sin(rad) * torso * m, y: hip.y - Math.cos(rad) * torso };
    const addr = { x: hip.x + (view === 'behind' ? 0.6 : 0.05) * torso * m, y: sh.y + torso * 1.05 };
    const hands = { x: addr.x + hx * torso * m, y: addr.y + hy * torso };
    const p = Array.from({ length: 33 }, () => [0.5, 0.5, 0.9]);
    const put = (i, x, y) => (p[i] = [(x + noise()) / aspect, y + noise(), 0.95]);
    const w = (view === 'behind' ? 0.12 : 0.4) * torso * turn;
    put(0, sh.x + head * torso * m, sh.y - torso * 0.45);
    put(11, sh.x + w * m, sh.y);
    put(12, sh.x - w * m, sh.y);
    put(23, hip.x + 0.22 * torso * m, hip.y);
    put(24, hip.x - 0.22 * torso * m, hip.y);
    put(13, (sh.x + hands.x) / 2 + 0.1 * torso, (sh.y + hands.y) / 2);
    put(14, (sh.x + hands.x) / 2 - 0.1 * torso, (sh.y + hands.y) / 2);
    put(15, hands.x + 0.07 * torso, hands.y);
    put(16, hands.x - 0.07 * torso, hands.y);
    put(25, hip.x + 0.28 * torso, hip.y + torso * 0.85);
    put(26, hip.x - 0.28 * torso, hip.y + torso * 0.85);
    put(27, hip.x + 0.34 * torso, hip.y + torso * 1.7);
    put(28, hip.x - 0.34 * torso, hip.y + torso * 1.7);
    frames.push({ t: t0 + t, a: aspect, p });
  }
  return frames;
}
