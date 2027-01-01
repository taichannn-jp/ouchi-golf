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
