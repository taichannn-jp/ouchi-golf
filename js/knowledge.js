// ゴルフの知識。1件ずつ「どこを見るか、どうなったら指摘するか、何と言うか、出典」を持つ。
// 指摘する条件の数値は仮の値で、実際の素振りを見て調整する。
const TPI = { label: 'TPI スイングの特徴', url: 'https://www.mytpi.com/improve-my-game/swing-characteristics' };
const TPI_EE = { label: 'TPI 起き上がり', url: 'https://www.mytpi.com/articles/swing/early-extension-swing-characteristic' };
const TEMPO = { label: 'Tour Tempo が紹介する3対1の目安', url: 'https://www.tourtempo.com/' };

export const RULES = [
  {
    id: 'overTop', view: 'behind', source: TPI,
    test: (f) => f.overTop > 0.14,
    title: '手が外から下りています',
    tip: '切り返しは下半身から。手は体の近くを通して下ろしましょう。',
    why: '外から下りる動きは、スライスの大きな原因の一つです。',
  },
  {
    id: 'earlyExtension', view: 'behind', source: TPI_EE,
    test: (f) => f.tiltLoss > 11,
    title: '上体が起き上がっています',
    tip: 'お尻の位置を後ろに残したまま、胸を下に向けて振り抜きましょう。',
    why: '起き上がると、右への押し出しや引っかけが出やすくなります。',
    whyLeft: '起き上がると、左への押し出しや引っかけが出やすくなります。',
  },
  {
    id: 'slide', view: 'face', source: TPI,
    test: (f) => f.headShift > 0.3,
    title: '体が目標の方へ流れています',
    tip: '頭はボールの後ろに残して、その場で回りましょう。',
    why: '下ろす時に目標の方へ横に流れると、当たりがずれやすくなります。',
  },
  {
    id: 'sway', view: 'face', source: TPI,
    test: (f) => f.headSway < -0.3,
    title: '上げる時に体が横へ流れています',
    tip: '足の内側で踏んばって、横ではなく回して上げましょう。',
    why: '横へ流れると、元の位置に戻すのが難しくなります。',
  },
  {
    id: 'turn', view: 'face', source: TPI,
    test: (f) => f.turn < 35,
    title: '肩の回りが浅いです',
    tip: '左肩をあごの下まで回してから下ろしましょう。',
    tipLeft: '右肩をあごの下まで回してから下ろしましょう。',
    why: '手だけで振ると、飛距離が落ちやすくなります。',
  },
  {
    id: 'tempoFast', view: 'any', source: TEMPO,
    test: (f) => f.tempo < 1.8,
    title: '切り返しが早いです',
    tip: '「いーち、にー」で上げて「さん」で下ろすつもりで振りましょう。',
    why: '上げる時間と下ろす時間の比は3対1が目安と言われます。',
  },
  {
    id: 'finish', view: 'any', source: TPI,
    test: (f) => f.finish != null && f.finish < 0.7,
    title: '振り抜きが小さいです',
    tip: '手が肩より高くなるまで振り抜いて、目標を見ましょう。',
    why: '途中で止めると、速さが落ちやすくなります。',
  },
];

const GOOD = {
  id: 'good', title: 'いいリズムです', tip: '今の振りをもう一度。', why: '気になる動きは見つかりませんでした。', source: null,
};

// 1球につき指摘は一つ。上にあるものほど優先
export function advise(features, view, hand = 'right') {
  const hit = RULES.find((r) => (r.view === view || r.view === 'any') && r.test(features));
  const r = hit || GOOD;
  const left = hand === 'left';
  return {
    id: r.id, title: r.title, source: r.source,
    tip: (left && r.tipLeft) || r.tip,
    why: (left && r.whyLeft) || r.why,
  };
}
