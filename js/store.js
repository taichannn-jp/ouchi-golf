// 打つ人ごとの設定と記録。この端末の中だけに保存する。
const KEY = 'ouchi-golf-v1';
const newPlayer = (name) => ({ id: Math.random().toString(36).slice(2, 8), name, hand: 'right', sevenYd: 140, refs: [], best: {} });

export function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch { /* 壊れていたら作り直す */ }
  if (!s?.players?.length) {
    const p = newPlayer('お父さん');
    s = { players: [p], current: p.id, view: 'face', voice: true, club: 'i7', mode: 'practice' };
  }
  return s;
}
export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 保存できない端末では記録しない */ }
}
export const current = (s) => s.players.find((p) => p.id === s.current) || s.players[0];
export function addPlayer(s) {
  const p = newPlayer(`プレイヤー${s.players.length + 1}`);
  s.players.push(p);
  s.current = p.id;
  return p;
}
