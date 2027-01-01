// 打ちっぱなしの3D画面。計算の座標(z=打つ方向)は three.js では -z になる
import * as THREE from '../vendor/three.module.js';
import { buildAtlas, toBand, toSign } from './atlas.js';
import { YD } from './physics.js';

let seed = 3;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function grass(a, b, stripes) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = a;
  g.fillRect(0, 0, 256, 256);
  if (stripes) {
    g.fillStyle = b;
    g.fillRect(0, 0, 256, 128);
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(0,40,0,0.14)' : 'rgba(210,255,150,0.10)';
    g.fillRect(rnd() * 256, rnd() * 256, 1.5, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function sky() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#3f7fd0');
  grad.addColorStop(0.5, '#a9d2f0');
  grad.addColorStop(1, '#dcecf2');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * 512, y = 90 + rnd() * 170, r = 10 + rnd() * 28;
    const cl = g.createRadialGradient(x, y, 0, x, y, r);
    cl.addColorStop(0, 'rgba(255,255,255,0.5)');
    cl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = cl;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Range {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    this.scene = new THREE.Scene();
    this.scene.background = sky();
    this.scene.fog = new THREE.Fog('#cfe3ea', 160, 520);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1200);
    this.look = new THREE.Vector3(0, 1.4, -40);
    this.camera.position.set(0, 2.1, 5.5);
    this.scene.add(new THREE.HemisphereLight('#d9efff', '#4d6b34', 1.5));
    const sun = new THREE.DirectionalLight('#fff3da', 1.7);
    sun.position.set(-40, 70, 30);
    this.scene.add(sun);
    this.flight = null;
    this.build();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    let last = performance.now();
    this.renderer.setAnimationLoop((ms) => {
      this.update(Math.min(0.05, (ms - last) / 1000), ms);
      last = ms;
      this.renderer.render(this.scene, this.camera);
    });
  }

  resize() {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 68 : 50;
    this.camera.updateProjectionMatrix();
  }

  plane(w, d, map, repX, repY, y, z = 0) {
    map.repeat.set(repX, repY);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map, roughness: 1 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, y, z);
    this.scene.add(m);
    return m;
  }

  build() {
    const atlas = buildAtlas();
    this.atlas = atlas;
    this.plane(900, 900, grass('#4f8236', '#4f8236', false), 90, 90, -0.03, -300);
    this.plane(56, 420, grass('#5f9c3e', '#6dac48', true), 7, 22, 0, -200);
    const add = (geo, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(geo, atlas);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      this.scene.add(m);
      return m;
    };
    // 打席のマットとティーマーク
    add(toBand(new THREE.BoxGeometry(2.6, 0.05, 2.2), 'rubber', 3), 0, 0.01, 0.4);
    for (const x of [-1.5, 1.5]) add(toBand(new THREE.SphereGeometry(0.13, 16, 10), 'red'), x, 0.1, -0.5);
    // 柵
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) add(toBand(new THREE.CylinderGeometry(0.07, 0.08, 1, 8), 'wood'), side * 5.5, 0.5, 4 - i * 2.4);
      for (const y of [0.55, 0.88]) add(toBand(new THREE.BoxGeometry(0.06, 0.1, 19.4), 'wood', 6), side * 5.5, y, -5.6);
    }
    // 距離の旗と看板
    for (const n of [50, 100, 150, 200, 250, 300]) {
      const z = -n * YD;
      const x = (n / 50) % 2 ? -13 : 13;
      add(toBand(new THREE.CylinderGeometry(0.09, 0.09, 4, 8), 'white'), x, 2, z);
      add(toBand(new THREE.BoxGeometry(1.5, 0.9, 0.04), 'red'), x + 0.8, 3.5, z);
      const s = 2.6 + n / 90;
      add(toSign(new THREE.PlaneGeometry(s, s * 0.75), n), x - Math.sign(x) * 2.4, s * 0.45, z);
    }
    // 木。幹と葉をまとめて描く
    const count = 230;
    const trunk = new THREE.InstancedMesh(toBand(new THREE.CylinderGeometry(0.28, 0.42, 3, 7), 'bark'), atlas, count);
    const crown = new THREE.InstancedMesh(toBand(new THREE.IcosahedronGeometry(2.4, 1), 'leaf', 2), atlas, count * 2);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const back = i > 190;
      const side = i % 2 ? 1 : -1;
      const x = back ? -60 + rnd() * 120 : side * (31 + rnd() * 34);
      const z = back ? -345 - rnd() * 40 : 12 - rnd() * 345;
      const s = 0.8 + rnd() * 0.8;
      trunk.setMatrixAt(i, m.compose(new THREE.Vector3(x, 1.5 * s, z), q, new THREE.Vector3(s, s, s)));
      for (let k = 0; k < 2; k++) {
        const ks = s * (k ? 0.72 : 1);
        crown.setMatrixAt(i * 2 + k, m.compose(new THREE.Vector3(x, (3.9 + k * 2.1) * s, z), q, new THREE.Vector3(ks, ks * 1.15, ks)));
        crown.setColorAt(i * 2 + k, col.setHSL(0.26 + rnd() * 0.08, 0.15, 0.72 + rnd() * 0.28));
      }
    }
    this.scene.add(trunk, crown);
    // 遠くの山
    const hillMat = new THREE.MeshStandardMaterial({ color: '#5d7f63', roughness: 1, flatShading: true });
    for (let i = 0; i < 11; i++) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(70 + rnd() * 60, 35 + rnd() * 35, 14), hillMat);
      hill.position.set(-520 + i * 104, 10, -500 - rnd() * 60);
      this.scene.add(hill);
    }
    // 球と軌跡
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#555555' }));
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35 }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#fff4a8' }));
    this.trail.frustumCulled = false;
    this.scene.add(this.ball, this.shadow, this.trail);
    // ピン勝負のグリーン
    this.pin = new THREE.Group();
    const green = new THREE.Mesh(new THREE.CircleGeometry(9, 40), new THREE.MeshStandardMaterial({ map: grass('#7cc457', '#88d062', true), roughness: 1 }));
    green.rotation.x = -Math.PI / 2;
    green.position.y = 0.02;
    const pole = new THREE.Mesh(toBand(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 8), 'white'), atlas);
    pole.position.y = 1.7;
    const flag = new THREE.Mesh(toBand(new THREE.BoxGeometry(1.6, 0.9, 0.04), 'red'), atlas);
    flag.position.set(0.85, 2.9, 0);
    this.pin.add(green, pole, flag);
    this.pin.visible = false;
    this.scene.add(this.pin);
    this.reset();
  }

  setPin(yards, side = 0) {
    this.pin.visible = yards != null;
    if (yards != null) this.pin.position.set(side, 0, -yards * YD);
  }

  reset() {
    this.flight = null;
    this.ball.position.set(0, 0.11, -0.3);
    this.ball.scale.setScalar(1);
    this.shadow.position.set(0, 0.045, -0.3);
    this.trail.geometry.setDrawRange(0, 0);
  }

  // 球を飛ばす。着地して止まったら onLand を呼ぶ
  fly(flight, onLand) {
    const pts = flight.path.map((p) => new THREE.Vector3(p.x, p.y + 0.11, -p.z - 0.3));
    this.trail.geometry.dispose();
    this.trail.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    this.flight = { f: flight, pts, t: 0, onLand, done: false };
  }

  update(dt) {
    const cam = this.camera;
    const want = new THREE.Vector3(0, 2.1, 5.5), look = new THREE.Vector3(0, 1.4, -40);
    const s = this.flight;
    if (s) {
      s.t += dt;
      const path = s.f.path;
      let i = 0;
      while (i < path.length - 2 && path[i + 1].t < s.t) i++;
      const u = Math.min(1, Math.max(0, (s.t - path[i].t) / (path[i + 1].t - path[i].t || 1)));
      this.ball.position.lerpVectors(s.pts[i], s.pts[i + 1], u);
      this.trail.geometry.setDrawRange(0, i + 2);
      const b = this.ball.position;
      this.shadow.position.set(b.x, 0.045, b.z);
      const end = s.pts[s.pts.length - 1];
      want.set(b.x * 0.75, Math.max(2.4, b.y * 0.62 + 2.6), Math.min(5.5, b.z + 11));
      look.set(b.x, b.y * 0.85, b.z - 6);
      const air = s.f.flightTime;
      if (s.t > air * 0.8) {
        want.set(end.x * 0.8, 7, end.z + 20);
        look.copy(b);
      }
      if (!s.done && s.t >= path[path.length - 1].t) {
        s.done = true;
        s.onLand?.();
      }
    }
    // 遠くの球も見えるように大きくする
    const d = cam.position.distanceTo(this.ball.position);
    this.ball.scale.setScalar(Math.max(1, d / 11));
    this.shadow.scale.copy(this.ball.scale);
    const k = 1 - Math.exp(-dt * (s ? 5 : 3));
    cam.position.lerp(want, k);
    this.look.lerp(look, k);
    cam.lookAt(this.look);
  }
}
