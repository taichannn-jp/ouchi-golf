// スマホ側: 体の点を読んで画面側へ送る
import { PoseCam, keepAwake } from './pose.js';
import { overlayPose } from './skeleton.js';
import { join } from './link.js';

const $ = (s) => document.querySelector(s);
const video = $('#cam');
const fromUrl = location.hash.slice(1).toLowerCase();
let link = null, facing = 'environment', count = 0, since = performance.now();

if (fromUrl) {
  $('#code').value = fromUrl;
  $('#codeRow').hidden = true;
}

const cam = new PoseCam(video, (frame) => {
  overlayPose($('#overlay'), video, frame, facing === 'user');
  link?.send({ type: 'f', ...frame });
  count++;
  const now = performance.now();
  if (now - since > 1000) {
    $('#conn').dataset.fps = Math.round((count * 1000) / (now - since));
    label();
    count = 0;
    since = now;
  }
});

let connected = false;
function label() {
  const fps = $('#conn').dataset.fps;
  $('#conn').textContent = `${connected ? '接続中' : '接続を待っています'}${fps ? `・毎秒${fps}コマ` : ''}`;
  $('#conn').classList.toggle('on', connected);
}

async function startCamera() {
  video.style.transform = facing === 'user' ? 'scaleX(-1)' : '';
  await cam.start(facing);
}

$('#startBtn').onclick = async () => {
  const code = $('#code').value.trim().toLowerCase();
  const fail = (t) => { $('#startError').textContent = t; $('#startError').hidden = false; $('#startBtn').textContent = 'もう一度'; };
  if (!/^[a-z0-9]{8}$/.test(code)) return fail('画面に出ている8文字の番号を入れてください');
  $('#startError').hidden = true;
  $('#startBtn').textContent = '準備中(初回は少し待ちます)';
  try {
    await startCamera();
  } catch (e) {
    return fail(`カメラを開けませんでした。Safariで開いて、カメラを許可してください。(${e.message || e.name})`);
  }
  keepAwake();
  $('#start').hidden = true;
  $('#status').textContent = '画面につないでいます';
  link = join(code, {
    onStatus: (s) => {
      connected = s === 'connected';
      label();
      if (!connected) $('#status').textContent = '画面につないでいます';
    },
    onData: (d) => {
      if (d.type === 'state') {
        $('#status').textContent = d.text;
        $('#status').className = d.tone || '';
      } else if (d.type === 'result') {
        const [h, p] = d.text.split('\n');
        $('#advice h2').textContent = h;
        $('#advice p').textContent = p || '';
      }
    },
  });
};

$('#flip').onclick = async () => {
  facing = facing === 'user' ? 'environment' : 'user';
  try { await startCamera(); } catch { facing = 'environment'; await startCamera(); }
};
