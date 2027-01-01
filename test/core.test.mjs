import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, YD } from '../js/physics.js';
import { SwingDetector } from '../js/swing.js';
import { makeShot } from '../js/shot.js';
import { sampleSwing } from '../js/sample.js';

const mph = 0.44704;
const run = (frames, opts) => {
  const d = new SwingDetector(opts);
  const ev = [];
  for (const f of frames) ev.push(...d.push(f));
  return ev;
};
const swings = (ev) => ev.filter((e) => e.type === 'swing');

test('TrackManのツアー平均に近い飛距離が出る', () => {
  const dr = simulate({ speed: 167 * mph, launch: 10.9, spin: 2686 });
  const i8 = simulate({ speed: 115 * mph, launch: 18.1, spin: 7998 });
  console.log('driver carry m', dr.carry.toFixed(1), '8i carry yd', (i8.carry / YD).toFixed(1));
  assert.ok(Math.abs(dr.carry - 251) < 251 * 0.07, `driver ${dr.carry}`);
  assert.ok(Math.abs(i8.carry / YD - 160) < 160 * 0.07, `8i ${i8.carry / YD}`);
});

test('回転軸が右に傾くと右へ曲がる', () => {
  assert.ok(simulate({ speed: 55, launch: 14, spin: 3000, axis: 15 }).side > 10);
  assert.ok(simulate({ speed: 55, launch: 14, spin: 3000, axis: -15 }).side < -10);
});

for (const hand of ['right', 'left']) {
  for (const fps of [30, 60]) {
    test(`${hand} ${fps}コマ: 振りを1回だけ検知し、打った瞬間が先に届く`, () => {
      const ev = run(sampleSwing({ hand, fps }), { hand });
      assert.equal(swings(ev).length, 1);
      assert.equal(ev.filter((e) => e.type === 'impact').length, 1);
      const f = swings(ev)[0].features;
      assert.ok(f.tempo > 2 && f.tempo < 4.5, `tempo ${f.tempo}`);
      assert.ok(f.finish > 0.8, `finish ${f.finish}`);
    });
  }
}

test('速く振るほど推定の速さと飛距離が伸びる', () => {
  const res = [420, 300, 220].map((down) => {
    const f = swings(run(sampleSwing({ down })))[0].features;
    return [f.speed, makeShot(f, { refSpeeds: [12] }).carryYd];
  });
  assert.ok(res[0][0] < res[1][0] && res[1][0] < res[2][0], JSON.stringify(res));
  assert.ok(res[0][1] < res[1][1] && res[1][1] < res[2][1], JSON.stringify(res));
});

test('最初の1球は普段の飛距離どおりに飛ぶ', () => {
  const f = swings(run(sampleSwing()))[0].features;
  const shot = makeShot(f, { sevenYd: 140 });
  assert.ok(Math.abs(shot.carryYd - 140) < 10, `carry ${shot.carryYd}`);
});

test('動かない、ゆっくり手を上げる、では打たない', () => {
  assert.equal(swings(run(sampleSwing({ back: 0.1, down: 0.1, follow: 0, still: 8000 }))).length, 0);
  assert.equal(swings(run(sampleSwing({ down: 1600 }))).length, 0);
});

test('歩き回っても打たない', () => {
  const base = sampleSwing({ still: 12000, back: 1, down: 1, follow: 0, fps: 30 });
  const walk = base.map((f, i) => ({
    ...f,
    p: f.p.map(([x, y, v], j) => {
      const s = Math.sin(i / 6);
      const arm = j === 15 ? s * 0.12 : j === 16 ? -s * 0.12 : 0;
      return [x + Math.sin(i / 40) * 0.25 + arm, y - (j === 15 || j === 16 ? Math.abs(s) * 0.08 : 0), v];
    }),
  }));
  assert.equal(swings(run(walk)).length, 0);
});

test('後ろから: 手が外から下りるとスライス、左打ちは左へ曲がる', () => {
  for (const [hand, sign] of [['right', 1], ['left', -1]]) {
    const f = swings(run(sampleSwing({ hand, view: 'behind', overTop: 0.6 }), { hand }))[0].features;
    const shot = makeShot(f, { hand, view: 'behind' });
    assert.ok(f.overTop > 0.14, `overTop ${f.overTop}`);
    assert.ok(shot.sideYd * sign > 5, `${hand} side ${shot.sideYd}`);
  }
});

test('当たる瞬間の手が下まで読めなくても検知する', () => {
  for (const fps of [20, 30, 60]) {
    const frames = sampleSwing({ fps }).map((f) => {
      if (f.t < 900 + 750 + 130 || f.t > 900 + 750 + 330) return f;
      // 打つ前後だけ、両手首が構えより高い所に読めたことにする
      return { ...f, p: f.p.map(([x, y, v], j) => (j === 15 || j === 16 ? [x, Math.min(y, 0.47), v] : [x, y, v])) };
    });
    assert.equal(swings(run(frames)).length, 1, `${fps}コマ`);
  }
});

test('構えの肩の見え方で、カメラの向きを見分ける', () => {
  for (const view of ['face', 'behind']) {
    for (const hand of ['right', 'left']) {
      const f = swings(run(sampleSwing({ view, hand }), { hand }))[0].features;
      assert.equal(f.view, view, `${view} ${hand}`);
    }
  }
});
