// カメラの映像を体の点33個にする。映像は端末の外へ出ない。
import { FilesetResolver, PoseLandmarker } from '../vendor/vision_bundle.mjs';

const url = (p) => new URL(p, import.meta.url).href;
const round = (n) => Math.round(n * 10000) / 10000;

export class PoseCam {
  constructor(video, onFrame) {
    this.video = video;
    this.onFrame = onFrame;
    this.running = false;
    this.lastTs = 0;
    this.delegate = new URLSearchParams(location.search).has('cpu') ? 'CPU' : 'GPU';
  }

  async start(facing = 'environment') {
    this.stop();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('このページではカメラが使えません。Safariで https のページを開いてください。');
    }
    this.facing = facing;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
    });
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.srcObject = this.stream;
    await this.video.play();
    await this.load();
    await this.choose();
    this.running = true;
    this.schedule();
  }

  async load() {
    if (this.landmarker) return;
    this.fileset ??= await FilesetResolver.forVisionTasks(url('../vendor/wasm'));
    const make = (delegate) => PoseLandmarker.createFromOptions(this.fileset, {
      baseOptions: { modelAssetPath: url('../model/pose_landmarker_lite.task'), delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    try {
      this.landmarker = await make(this.delegate);
    } catch (e) {
      console.warn('GPUで読めないためCPUに切り替えます', e);
      this.delegate = 'CPU';
      this.landmarker = await make('CPU');
    }
  }

  // 1コマを読むのにかかる時間(ms)。最初の2回は準備で遅いので数えない
  async measure(landmarker, n = 5) {
    let total = 0;
    for (let i = 0; i < n + 2; i++) {
      const t0 = performance.now();
      this.lastTs = Math.max(this.lastTs + 1, t0);
      landmarker.detectForVideo(this.video, this.lastTs);
      if (i >= 2) total += performance.now() - t0;
      // GPUが極端に遅い端末では、途中でも打ち切る
      if (i >= 2 && total > 1500) return total / (i - 1);
      await new Promise((r) => setTimeout(r, 0));
    }
    return total / n;
  }

  // 端末によってはGPUの方がずっと遅いので、遅い時はCPUと比べて速い方を使う
  async choose() {
    if (this.chosen || this.delegate === 'CPU') return;
    this.chosen = true;
    try {
      const gpu = await this.measure(this.landmarker);
      if (gpu < 40) return;
      const first = this.landmarker;
      this.landmarker = null;
      this.delegate = 'CPU';
      await this.load();
      const cpu = await this.measure(this.landmarker);
      if (cpu < gpu) first.close();
      else {
        this.landmarker.close();
        this.landmarker = first;
        this.delegate = 'GPU';
      }
    } catch (e) {
      console.warn('速さを比べられませんでした', e);
    }
  }

  schedule() {
    const next = (now, meta) => this.tick(now, meta);
    if (this.video.requestVideoFrameCallback) this.video.requestVideoFrameCallback(next);
    else requestAnimationFrame(next);
  }

  tick(now, meta) {
    if (!this.running) return;
    this.schedule();
    const v = this.video;
    if (v.readyState < 2 || !v.videoWidth || !this.landmarker) return;
    const t = meta?.captureTime ?? meta?.presentationTime ?? now;
    this.lastTs = Math.max(this.lastTs + 1, performance.now());
    let res;
    try {
      res = this.landmarker.detectForVideo(v, this.lastTs);
    } catch (e) {
      if (this.delegate === 'GPU') {
        this.delegate = 'CPU';
        this.landmarker = null;
        this.load();
      }
      return;
    }
    const lm = res.landmarks?.[0];
    this.onFrame({
      t: Math.round(t * 10) / 10,
      a: round(v.videoWidth / v.videoHeight),
      p: lm ? lm.map((q) => [round(q.x), round(q.y), Math.round((q.visibility ?? 1) * 100) / 100]) : null,
    });
  }

  stop() {
    this.running = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}

export async function keepAwake() {
  const req = async () => {
    try { await navigator.wakeLock?.request('screen'); } catch { /* 省電力中は取れない */ }
  };
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && req());
  await req();
}
