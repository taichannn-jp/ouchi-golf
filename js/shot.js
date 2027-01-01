// 振りの特徴を、球の打ち出し条件に変える。体の動きからの推定で、実測ではない。
import { simulate, speedForCarry, YD } from './physics.js';

export const CLUBS = {
  driver: { name: 'ドライバー', ratio: 1.55, launch: 12.5, spin: 2800 },
  i7: { name: '7番アイアン', ratio: 1, launch: 18, spin: 6500 },
  pw: { name: 'ウェッジ', ratio: 0.76, launch: 27, spin: 8500 },
};

const cache = new Map();
const baseSpeed = (club, sevenYd) => {
  const key = `${club}:${sevenYd}`;
  if (!cache.has(key)) {
    const c = CLUBS[club];
    cache.set(key, speedForCarry(sevenYd * c.ratio * YD, c.launch, c.spin));
  }
  return cache.get(key);
};

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// 最初の3球の速さの中央値を、その人の「いつもの速さ」にする
export function addReference(refSpeeds, speed) {
  if (refSpeeds.length >= 3) return refSpeeds;
  return [...refSpeeds, speed];
}
export function referenceOf(refSpeeds, speed) {
  if (!refSpeeds.length) return speed;
  const s = [...refSpeeds].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

// 値は右打ち基準で、axis と dir は + が右
export function shape(f, view) {
  let axis = 0, dir = 0, loft = 0, smash = 1;
  if (view === 'behind') {
    if (f.overTop > 0.14) {
      axis += clamp((f.overTop - 0.14) * 50, 0, 16) + 6;
      dir -= 2;
    } else if (f.overTop < -0.14) {
      axis -= clamp((-0.14 - f.overTop) * 40, 0, 10) + 3;
      dir += 2;
    }
    if (f.tiltLoss > 11) {
      dir += clamp((f.tiltLoss - 11) * 0.25, 0, 4) + 1.5;
      axis -= 3;
      smash *= 0.95;
    }
  } else {
    if (f.headShift > 0.3) {
      dir += 2.5;
      axis += 6;
      loft -= 3;
      smash *= 0.95;
    }
    if (f.turn < 35) {
      axis += 7;
      smash *= 0.94;
    }
    axis += clamp(-f.handsAhead * 12, -5, 5);
    loft += clamp(-f.handsAhead * 6, -3, 3);
  }
  if (f.tempo < 1.8) {
    axis += 3;
    smash *= 0.97;
  }
  return { axis: clamp(axis, -25, 25), dir: clamp(dir, -8, 8), loft, smash };
}

export function shapeName(axis, dir, hand) {
  // axis は右打ち基準(+ がスライス側)
  const curve = axis > 14 ? 'スライス' : axis > 5 ? 'フェード' : axis < -12 ? 'フック' : axis < -5 ? 'ドロー' : 'ストレート';
  const side = dir * (hand === 'left' ? -1 : 1);
  const start = side > 2.5 ? '右に出て' : side < -2.5 ? '左に出て' : '';
  return start + curve;
}

export function makeShot(features, { club = 'i7', hand = 'right', sevenYd = 140, view = 'face', refSpeeds = [], wind } = {}) {
  const c = CLUBS[club];
  const ref = referenceOf(refSpeeds, features.speed);
  const power = clamp(features.speed / ref, 0.35, 1.25);
  const s = shape(features, view);
  const m = hand === 'left' ? -1 : 1;
  const launch = {
    speed: baseSpeed(club, sevenYd) * power ** 0.85 * s.smash,
    launch: clamp(c.launch + s.loft, 5, 45),
    spin: c.spin * (0.6 + 0.4 * power),
    axis: s.axis * m,
    dir: s.dir * m,
    wind,
  };
  const flight = simulate(launch);
  return {
    club, hand, view, power, launch, flight,
    carryYd: flight.carry / YD,
    totalYd: flight.total / YD,
    sideYd: flight.side / YD,
    name: shapeName(s.axis, s.dir * m, hand),
  };
}
