// 画面側: 体の点を受け取り、振りを見つけて球を飛ばす
import qrcode from '../vendor/qrcode.mjs';
import { Range } from './range.js';
import { SwingDetector } from './swing.js';
import { makeShot, addReference, CLUBS } from './shot.js';
import { advise } from './knowledge.js';
import { sampleSwing } from './sample.js';
import { Replay, overlayPose } from './skeleton.js';
import * as store from './store.js';
import * as sound from './sound.js';
import { host, newCode } from './link.js';
import { PoseCam, keepAwake } from './pose.js';

const PUBLIC_URL = 'https://taichannn-jp.github.io/ouchi-golf/';
const $ = (s) => document.querySelector(s);
const solo = new URLSearchParams(location.search).has('solo');
const S = store.load();
const me = () => store.current(S);
const viewOf = (f) => (S.view === 'auto' ? f.view : S.view);
const range = new Range($('#scene'));
const replay = new Replay($('#replay'));
const detector = new SwingDetector({ hand: me().hand });

let link = null, cam = null, facing = 'user';
let buffer = [];
let shot = null;
let demo = false, demoTimer = null;
let pinYd = null, pinSide = 0;
let history = [];
let holdUntil = 0, lastFrameAt = 0, fpsCount = 0, fps = 0, resetTimer = null;

// ---- 状態の表示 ----
function status(text, tone = '') {
  const el = $('#status');
  el.textContent = text;
  el.className = tone;
  link?.send({ type: 'state', text, tone });
}
const flash = (text, ms = 2500) => {
  holdUntil = performance.now() + ms;
  status(text);
};

const framing = (f) => f.p && (f.p[0][2] ?? 1) > 0.5 && Math.max(f.p[27][2], f.p[28][2]) > 0.5
  && f.p[0][1] > 0 && Math.max(f.p[27][1], f.p[28][1]) < 1;

function guide(frame) {
  if (performance.now() < holdUntil) return;
  const st = detector.state;
  let text, tone = '';
  if (st === 'search') text = '体が映る所に立ってください';
  else if (st === 'wait') text = framing(frame) ? '構えて止まってください' : '頭から足まで映してください';
  else if (st === 'ready') { text = 'いつでもどうぞ'; tone = 'ready'; }
  else if (st === 'back' || st === 'down') { text = 'スイング中'; tone = 'swing'; }
  else return;
  if ($('#status').textContent !== text) status(text, tone);
}

// ---- 打つ ----
function onFrame(frame, fromDemo = false) {
  if (demo && !fromDemo) return;
  if (!$('#start').hidden || !$('#settings').hidden) return;
  buffer.push(frame);
  while (buffer.length && frame.t - buffer[0].t > 9000) buffer.shift();
  const now = performance.now();
  fpsCount++;
  if (now - lastFrameAt > 1000) {
    fps = Math.round((fpsCount * 1000) / (now - lastFrameAt));
    fpsCount = 0;
    lastFrameAt = now;
  }
  for (const ev of detector.push(frame)) {
    if (ev.type === 'impact') hit(ev.features);
    else if (ev.type === 'swing') finish(ev);
    else if (ev.type === 'state') {
      // 球が飛んでいる間に構え直しても、球は最後まで追う。結果は次に打つまで残す
      if (ev.state === 'ready' && (!shot || shot.landed)) {
        sound.ready();
        range.reset();
      }
      if (ev.why === 'too-slow') flash('もう少し速く振ると打てます');
    }
  }
  guide(frame);
}

const shotOptions = (f) => ({ club: S.club, hand: me().hand, sevenYd: me().sevenYd, view: viewOf(f), refSpeeds: me().refs });

function hit(features) {
  clearTimeout(resetTimer);
  range.reset();
  shot = makeShot(features, shotOptions(features));
  shot.landed = false;
  sound.impact(shot.power);
  $('#result').hidden = true;
  status('ナイスショット！', 'swing');
  holdUntil = performance.now() + 60000;
  const mine = shot;
  range.fly(shot.flight, () => land(mine));
}

function finish(ev) {
  if (!shot) return;
  const a = advise(ev.features, viewOf(ev.features), me().hand);
  shot.advice = a;
  shot.features = ev.features;
  if (!demo) {
    me().refs = addReference(me().refs, ev.features.speed);
    store.save(S);
  }
  replay.set(buffer.filter((f) => f.t >= ev.from && f.t <= ev.to));
  $('#replayBox').hidden = false;
  showAdvice(a);
  if (shot.landed) announce(shot);
}

function showAdvice(a) {
  const el = $('#advice');
  el.replaceChildren();
  const add = (tag, text, cls) => {
    const n = document.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    el.append(n);
    return n;
  };
  add('h2', a.title);
  add('p', a.tip);
  const why = add('p', a.why + ' ', 'why');
  if (a.source) {
    const link_ = document.createElement('a');
    link_.href = a.source.url;
    link_.target = '_blank';
    link_.rel = 'noopener';
    link_.textContent = `出典: ${a.source.label}`;
    why.append(link_);
  }
}

function land(s) {
  if (s !== shot) return;
  s.landed = true;
  const carry = Math.round(s.carryYd), total = Math.round(s.totalYd);
  const side = Math.round(Math.abs(s.sideYd));
  const sideText = side < 3 ? 'まっすぐ' : `${s.sideYd > 0 ? '右' : '左'}へ${side}yd`;
  const f = s.features;
  let pinText = '', toPin = null;
  if (S.mode === 'pin' && pinYd != null) {
    const p = s.flight.end;
    toPin = Math.hypot(p.x - pinSide, p.z - pinYd * 0.9144) / 0.9144;
    pinText = `ピンまで ${Math.round(toPin)}yd`;
    if (toPin < 10) sound.cup();
  }
  $('#result').innerHTML = `
    <div class="big">${total}<small>yd</small></div>
    <div class="name">${pinText || s.name}</div>
    <dl>
      <dt>キャリー</dt><dd>${carry}yd</dd>
      <dt>左右</dt><dd>${sideText}</dd>
      <dt>球の初速</dt><dd>${Math.round(s.launch.speed)}m/s</dd>
      <dt>テンポ</dt><dd>${f ? f.tempo.toFixed(1) + ' : 1' : '—'}</dd>
    </dl>
    <p class="note">体の動きからの推定です</p>`;
  $('#result').hidden = false;
  history.unshift({ club: CLUBS[s.club].name, total, name: toPin == null ? s.name : `ピン${Math.round(toPin)}` });
  history = history.slice(0, 5);
  renderHistory();
  if (!demo) {
    const best = me().best[s.club] || 0;
    if (total > best) me().best[s.club] = total;
    store.save(S);
  }
  holdUntil = performance.now() + 2500;
  status(`${total}ヤード`);
  if (f) announce(s);
  resetTimer = setTimeout(() => {
    range.reset();
    if (S.mode === 'pin') newPin(s.advice);
  }, 8000);
}

function announce(s) {
  if (s.said) return;
  s.said = true;
  const text = `${Math.round(s.totalYd)}ヤード、${s.name}。${s.advice.title}。${s.advice.tip}`;
  link?.send({ type: 'result', text: `${Math.round(s.totalYd)}yd ${s.name}\n${s.advice.title}` });
  if (S.voice) sound.say(text);
}

function renderHistory() {
  const el = $('#history');
  const best = me().best[S.club];
  el.hidden = !history.length;
  el.innerHTML = (best ? `<li><b>自己ベスト</b><b>${best}yd</b></li>` : '')
    + history.map((h) => `<li><span>${h.club}</span><span>${h.total}yd ${h.name}</span></li>`).join('');
}

function newPin(last) {
  const c = CLUBS[S.club];
  pinYd = Math.round((me().sevenYd * c.ratio * (0.78 + Math.random() * 0.25)) / 5) * 5;
  pinSide = Math.round(Math.random() * 16 - 8);
  range.setPin(pinYd, pinSide);
  showAdvice({ title: `次はピンまで ${pinYd} ヤード`, tip: last ? `${last.title}。${last.tip}` : 'できるだけ旗の近くに止めてください。', why: '', source: null });
}

// ---- ためし打ち(作り物の振りを流す) ----
function runDemo() {
  if (demo) return;
  demo = true;
  detector.reset();
  buffer = [];
  holdUntil = 0;
  const frames = sampleSwing({
    hand: me().hand, view: S.view === 'behind' ? 'behind' : 'face', t0: 0, down: 220 + Math.random() * 100,
    headShift: Math.random() < 0.25 ? 0.5 : 0, overTop: Math.random() < 0.25 ? 0.5 : 0,
  });
  const t0 = performance.now();
  let i = 0;
  demoTimer = setInterval(() => {
    const t = performance.now() - t0;
    while (i < frames.length && frames[i].t <= t) onFrame({ ...frames[i], t: t0 + frames[i++].t }, true);
    if (i >= frames.length) {
      clearInterval(demoTimer);
      setTimeout(() => { demo = false; detector.reset(); buffer = []; }, 300);
    }
  }, 8);
}

// ---- 操作と設定 ----
function renderControls() {
  $('#playerBtn').textContent = `⚙ ${me().name}・${me().hand === 'left' ? '左' : '右'}打ち`;
  const clubs = $('#clubs');
  clubs.replaceChildren(...Object.entries(CLUBS).map(([id, c]) => {
    const b = document.createElement('button');
    b.textContent = c.name.replace('アイアン', '');
    b.className = id === S.club ? 'on' : '';
    b.onclick = () => { S.club = id; store.save(S); renderControls(); renderHistory(); if (S.mode === 'pin') newPin(); };
    return b;
  }));
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === S.mode));
}

function renderSettings() {
  $('#who').replaceChildren(...S.players.map((p) => new Option(p.name, p.id, false, p.id === S.current)));
  $('#pname').value = me().name;
  $('#yd').textContent = `${me().sevenYd} yd`;
  document.querySelectorAll('[data-hand]').forEach((b) => b.classList.toggle('on', b.dataset.hand === me().hand));
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === S.view));
  document.querySelectorAll('[data-voice]').forEach((b) => b.classList.toggle('on', (b.dataset.voice === '1') === S.voice));
}

function changed() {
  store.save(S);
  detector.setHand(me().hand);
  renderSettings();
  renderControls();
  renderHistory();
}

$('#playerBtn').onclick = () => { renderSettings(); $('#settings').hidden = false; };
$('#close').onclick = () => { $('#settings').hidden = true; detector.reset(); if (S.mode === 'pin') newPin(); };
$('#who').onchange = (e) => { S.current = e.target.value; history = []; changed(); };
$('#addWho').onclick = () => { store.addPlayer(S); history = []; changed(); };
$('#pname').onchange = (e) => { me().name = e.target.value.trim() || me().name; changed(); };
$('#ydDown').onclick = () => { me().sevenYd = Math.max(60, me().sevenYd - 10); changed(); };
$('#ydUp').onclick = () => { me().sevenYd = Math.min(210, me().sevenYd + 10); changed(); };
$('#rebase').onclick = () => { me().refs = []; changed(); $('#rebase').textContent = '取り直します'; };
document.querySelectorAll('[data-hand]').forEach((b) => (b.onclick = () => { me().hand = b.dataset.hand; changed(); }));
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { S.view = b.dataset.view; changed(); }));
document.querySelectorAll('[data-voice]').forEach((b) => (b.onclick = () => { S.voice = b.dataset.voice === '1'; changed(); }));
document.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => {
  S.mode = b.dataset.mode;
  store.save(S);
  renderControls();
  range.reset();
  $('#result').hidden = true;
  if (S.mode === 'pin') newPin();
  else {
    pinYd = null;
    range.setPin(null);
    $('#advice').innerHTML = '<h2>構えて、止まって、振る</h2><p>フォームの気づきを1球に一つ返します。</p>';
  }
}));
$('#demoBtn').onclick = () => runDemo();
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && $('#start').hidden && $('#settings').hidden) { e.preventDefault(); runDemo(); }
});

// ---- つなぐ ----
function showQr(code) {
  const local = !location.protocol.startsWith('https');
  const base = local ? PUBLIC_URL : new URL('.', location.href).href;
  const q = qrcode(0, 'M');
  q.addData(`${base}cam.html#${code}`);
  q.make();
  $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 12, scalable: true });
  $('#code').textContent = code;
}

function openLink(fresh = false) {
  let code = null;
  try { code = localStorage.getItem('ouchi-golf-code'); } catch { /* 保存できなければ毎回作る */ }
  if (!code || fresh) {
    code = newCode();
    try { localStorage.setItem('ouchi-golf-code', code); } catch { /* 同上 */ }
  }
  showQr(code);
  link = host(code, {
    onTaken: () => { link.close(); openLink(true); },
    onStatus: (s, why) => {
      $('#pair').hidden = s === 'connected';
      if (s === 'connected') { flash('スマホがつながりました', 1500); detector.reset(); link.send({ type: 'hello' }); }
      else if (s === 'waiting') flash('スマホをつないでください', 1500);
      else flash(`通信できません(${why})。ネット接続を確かめてください`, 4000);
    },
    onData: (d) => {
      if (d?.type === 'f') onFrame(d);
    },
  });
}

async function startCamera() {
  const video = $('#video');
  $('#camBox').hidden = false;
  cam ??= new PoseCam(video, (f) => {
    overlayPose($('#camPose'), video, f, facing === 'user');
    onFrame(f);
  });
  video.classList.toggle('mirror', facing === 'user');
  await cam.start(facing);
}

$('#flip').onclick = async () => {
  facing = facing === 'user' ? 'environment' : 'user';
  detector.reset();
  await startCamera();
};

$('#startBtn').onclick = async () => {
  sound.unlock();
  keepAwake();
  $('#startError').hidden = true;
  if (solo) {
    $('#startBtn').textContent = 'カメラを準備中';
    try {
      await startCamera();
      $('#camRow').hidden = false;
    } catch (e) {
      $('#startError').textContent = `カメラを開けませんでした。設定でカメラを許可してください。(${e.message || e.name})`;
      $('#startError').hidden = false;
      $('#startBtn').textContent = 'もう一度';
      return;
    }
    status('体が映る所に立ってください');
  } else {
    $('#pair').hidden = false;
    openLink();
    status('スマホをつないでください');
  }
  $('#start').hidden = true;
  if (S.mode === 'pin') newPin();
};

renderControls();
// 自動テストと調整のための窓口
window.__golf = { range, detector, state: () => ({ shot, fps, history, solo }) };
