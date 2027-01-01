// 打席まわりの小物が分け合う1枚の絵(色、凹凸、ツヤ)。描く側と貼る側が同じ表を読む。
import * as THREE from '../vendor/three.module.js';

const SIZE = 1024;
// [上端, 高さ] をピクセルで持つ。帯は左右がつながる
export const BANDS = {
  wood: [0, 160],
  white: [160, 128],
  red: [288, 128],
  bark: [416, 160],
  leaf: [576, 256],
  rubber: [832, 64],
};
// 1回だけ使う枠(距離の看板)。[x, y, w, h]
export const SIGNS = Object.fromEntries([50, 100, 150, 200, 250, 300].map((n, i) => [n, [i * 170, 896, 170, 128]]));

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function canvas() {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  return [c, c.getContext('2d')];
}

export function buildAtlas() {
  const [color, c] = canvas();
  const [bump, b] = canvas();
  const [rough, r] = canvas();
  b.fillStyle = '#808080';
  b.fillRect(0, 0, SIZE, SIZE);

  const speck = (ctx, y, h, n, style, w = 2, len = 2) => {
    ctx.fillStyle = style;
    for (let i = 0; i < n; i++) ctx.fillRect(rnd() * SIZE, y + rnd() * (h - len), w, len);
  };
  const band = (name, base, gloss) => {
    const [y, h] = BANDS[name];
    c.fillStyle = base;
    c.fillRect(0, y, SIZE, h);
    r.fillStyle = gloss;
    r.fillRect(0, y, SIZE, h);
    return [y, h];
  };

  let [y, h] = band('wood', '#c9a97a', '#d8d8d8');
  for (let i = 0; i < 260; i++) {
    const yy = y + rnd() * h;
    c.fillStyle = `rgba(90,58,30,${0.08 + rnd() * 0.22})`;
    c.fillRect(rnd() * SIZE, yy, 60 + rnd() * 300, 1 + rnd() * 2);
    b.fillStyle = '#6a6a6a';
    b.fillRect(rnd() * SIZE, yy, 120, 1);
  }

  [y, h] = band('white', '#e9e6dc', '#8c8c8c');
  speck(c, y, h, 900, 'rgba(120,110,90,0.18)');
  [y, h] = band('red', '#c8372d', '#7a7a7a');
  speck(c, y, h, 900, 'rgba(60,20,10,0.22)');

  [y, h] = band('bark', '#6d5039', '#f0f0f0');
  for (let i = 0; i < 700; i++) {
    const x = rnd() * SIZE, yy = y + rnd() * h;
    c.fillStyle = rnd() < 0.5 ? 'rgba(40,26,15,0.45)' : 'rgba(170,140,105,0.25)';
    c.fillRect(x, yy, 3, 10 + rnd() * 30);
    b.fillStyle = '#505050';
    b.fillRect(x, yy, 2, 20);
  }

  [y, h] = band('leaf', '#3f7a35', '#e0e0e0');
  for (let i = 0; i < 4200; i++) {
    const x = rnd() * SIZE, yy = y + rnd() * (h - 12), l = rnd();
    c.fillStyle = `hsl(${85 + rnd() * 40}, ${40 + rnd() * 20}%, ${18 + l * 30}%)`;
    c.beginPath();
    c.ellipse(x, yy + 6, 4 + rnd() * 6, 2 + rnd() * 3, rnd() * 3, 0, 7);
    c.fill();
    b.fillStyle = l > 0.5 ? '#b0b0b0' : '#505050';
    b.fillRect(x, yy, 5, 5);
  }

  [y, h] = band('rubber', '#2b2d2c', '#f4f4f4');
  speck(c, y, h, 500, 'rgba(255,255,255,0.09)');

  for (const [n, [x, sy, w, sh]] of Object.entries(SIGNS)) {
    c.fillStyle = '#f2ecdb';
    c.fillRect(x, sy, w, sh);
    c.strokeStyle = '#3b3326';
    c.lineWidth = 8;
    c.strokeRect(x + 6, sy + 6, w - 12, sh - 12);
    c.fillStyle = '#1d2a1e';
    c.font = 'bold 80px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(n, x + w / 2, sy + sh / 2 + 4);
    r.fillStyle = '#b0b0b0';
    r.fillRect(x, sy, w, sh);
  }

  // 輪郭: 帯の上下の端を暗くし、内側に明るい擦れを置く
  for (const [top, height] of Object.values(BANDS)) {
    c.fillStyle = 'rgba(0,0,0,0.28)';
    c.fillRect(0, top, SIZE, 4);
    c.fillRect(0, top + height - 5, SIZE, 5);
    c.fillStyle = 'rgba(255,255,255,0.22)';
    c.fillRect(0, top + 5, SIZE, 2);
    // 泥はね: 下の4分の1だけ
    speck(c, top + height * 0.75, height * 0.25, 220, 'rgba(94,70,40,0.35)', 4, 3);
    speck(r, top + height * 0.75, height * 0.25, 220, '#ffffff', 4, 3);
  }
  // 雨だれと擦り傷: 塗った面だけ
  for (const name of ['white', 'red', 'wood']) {
    const [top, height] = BANDS[name];
    for (let i = 0; i < 40; i++) {
      const x = rnd() * SIZE, len = 20 + rnd() * height * 0.5;
      const g = c.createLinearGradient(0, top, 0, top + len);
      g.addColorStop(0, 'rgba(70,60,45,0.28)');
      g.addColorStop(1, 'rgba(70,60,45,0)');
      c.fillStyle = g;
      c.fillRect(x, top, 2 + rnd() * 3, len);
    }
    speck(c, top, height, 30, 'rgba(255,255,255,0.35)', 14, 1);
  }

  const tex = (el, srgb) => {
    const t = new THREE.CanvasTexture(el);
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return new THREE.MeshStandardMaterial({
    map: tex(color, true), bumpMap: tex(bump), bumpScale: 2, roughnessMap: tex(rough), roughness: 1, metalness: 0,
  });
}

// geometry の UV を指定の帯の中へ移す
export function toBand(geometry, name, repeat = 1) {
  const [y, h] = BANDS[name];
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const v = Math.min(1, Math.max(0, uv.getY(i)));
    uv.setXY(i, uv.getX(i) * repeat, 1 - (y + h - 6 - v * (h - 12)) / SIZE);
  }
  return geometry;
}

export function toSign(geometry, n) {
  const [x, y, w, h] = SIGNS[n];
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (x + uv.getX(i) * w) / SIZE, 1 - (y + h - uv.getY(i) * h) / SIZE);
  }
  return geometry;
}
