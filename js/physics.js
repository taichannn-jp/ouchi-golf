// 弾道の計算。座標は x=右, y=上, z=打つ方向(m)。画面や端末に依存しない。
export const YD = 0.9144;
const BALL = { m: 0.04593, r: 0.021335 };
const AREA = Math.PI * BALL.r * BALL.r;
const RHO = 1.2;
const G = 9.81;

// 抵抗と揚力の係数。回転比 S = ω r / v
export const AERO = { cd0: 0.2, cd1: 0.3, cl0: 0.06, cl1: 1.0, clMax: 0.31, decay: 24 };

export function simulate({ speed, launch, dir = 0, spin, axis = 0, wind = { x: 0, z: 0 } }, aero = AERO) {
  const la = (launch * Math.PI) / 180;
  const az = (dir * Math.PI) / 180;
  const ax = (axis * Math.PI) / 180;
  const p = { x: 0, y: 0, z: 0 };
  const v = {
    x: speed * Math.cos(la) * Math.sin(az),
    y: speed * Math.sin(la),
    z: speed * Math.cos(la) * Math.cos(az),
  };
  let w = (spin * 2 * Math.PI) / 60;
  const dt = 0.005;
  const path = [{ t: 0, x: 0, y: 0, z: 0 }];
  let t = 0;
  let apex = 0;
  let step = 0;
  while (t < 15) {
    const rx = v.x - wind.x, ry = v.y, rz = v.z - wind.z;
    const s = Math.hypot(rx, ry, rz) || 1e-6;
    const S = (w * BALL.r) / s;
    const cd = aero.cd0 + aero.cd1 * S;
    const cl = Math.min(aero.clMax, aero.cl0 + aero.cl1 * S);
    const k = (0.5 * RHO * AREA) / BALL.m;
    const ux = rx / s, uy = ry / s, uz = rz / s;
    // 揚力の向き: 進行方向に垂直な「上」を、回転軸の傾きだけ左右へ回す
    let upx = -uy * ux, upy = 1 - uy * uy, upz = -uy * uz;
    const ul = Math.hypot(upx, upy, upz) || 1;
    upx /= ul; upy /= ul; upz /= ul;
    const hl = Math.hypot(ux, uz) || 1;
    const sx = uz / hl, sz = -ux / hl; // 右向き
    const lx = Math.cos(ax) * upx + Math.sin(ax) * sx;
    const ly = Math.cos(ax) * upy;
    const lz = Math.cos(ax) * upz + Math.sin(ax) * sz;
    v.x += (-cd * ux + cl * lx) * k * s * s * dt;
    v.y += ((-cd * uy + cl * ly) * k * s * s - G) * dt;
    v.z += (-cd * uz + cl * lz) * k * s * s * dt;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    w *= Math.exp(-dt / aero.decay);
    t += dt;
    apex = Math.max(apex, p.y);
    if (++step % 8 === 0) path.push({ t, x: p.x, y: Math.max(0, p.y), z: p.z });
    if (p.y <= 0 && v.y < 0) break;
  }
  p.y = 0;
  const carry = Math.hypot(p.x, p.z);
  const landSpeed = Math.hypot(v.x, v.z);
  const descent = Math.atan2(-v.y, landSpeed || 1e-6);
  path.push({ t, x: p.x, y: 0, z: p.z });

  // 着地後: 浅く落ちて回転が少ないほど転がる
  const spinBrake = Math.max(0.12, 1 - spin / 11000);
  let roll = Math.max(0, landSpeed * Math.cos(descent) ** 3 * spinBrake * 0.95);
  roll = Math.min(roll, carry * 0.18);
  const hx = v.x / (landSpeed || 1), hz = v.z / (landSpeed || 1);
  const air = path.length;
  const rollTime = Math.min(2.2, 0.5 + roll / 10);
  const steps = 24;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const d = roll * (1 - (1 - u) * (1 - u));
    const hop = u < 0.35 ? Math.sin((u / 0.35) * Math.PI) * Math.min(1.6, apex * 0.05) : 0;
    path.push({ t: t + rollTime * u, x: p.x + hx * d, y: hop, z: p.z + hz * d });
  }
  const end = path[path.length - 1];
  return {
    path,
    airPoints: air,
    carry,
    total: Math.hypot(end.x, end.z),
    side: end.x,
    apex,
    flightTime: t,
    end: { x: end.x, z: end.z },
  };
}

// 目標のキャリーになる初速を二分法で求める
export function speedForCarry(carry, launch, spin) {
  let lo = 5, hi = 100;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (simulate({ speed: mid, launch, spin }).carry < carry) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
