// スマホと画面をつなぐ。送るのは体の点の数値だけ。
// 相手を見つける時だけ PeerJS の公開サーバーを使い、数値は端末どうしで直接送る。
const PREFIX = 'ouchi-golf-';

export function newCode() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => chars[n % chars.length]).join('');
}

// 画面側: 番号を掲げて待つ
export function host(code, { onData, onStatus, onTaken }) {
  const peer = new window.Peer(PREFIX + code);
  let conn = null;
  peer.on('open', () => onStatus('waiting'));
  peer.on('connection', (c) => {
    const old = conn;
    conn = c;
    old?.close();
    c.on('open', () => onStatus('connected'));
    c.on('data', (d) => c === conn && onData(d));
    const gone = () => c === conn && onStatus('waiting');
    c.on('close', gone);
    c.on('error', gone);
  });
  peer.on('disconnected', () => !peer.destroyed && peer.reconnect());
  peer.on('error', (e) => {
    if (e.type === 'unavailable-id') onTaken?.();
    else if (!conn?.open) onStatus('error', e.type);
  });
  return {
    send: (d) => conn?.open && conn.send(d),
    close: () => peer.destroy(),
  };
}

// スマホ側: 番号の画面へつなぐ。切れたら自動でつなぎ直す
export function join(code, { onData, onStatus }) {
  const peer = new window.Peer();
  let conn = null, timer = null;
  const retry = (ms = 2000) => {
    clearTimeout(timer);
    timer = setTimeout(connect, ms);
  };
  function connect() {
    if (peer.destroyed) return;
    if (peer.disconnected) {
      peer.reconnect();
      return retry();
    }
    if (conn?.open) return;
    conn?.close();
    const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    conn = c;
    c.on('open', () => onStatus('connected'));
    c.on('data', onData);
    c.on('close', () => {
      if (c === conn) { onStatus('waiting'); retry(); }
    });
    retry(6000);
  }
  peer.on('open', connect);
  peer.on('error', (e) => {
    onStatus('error', e.type);
    retry(3000);
  });
  peer.on('disconnected', () => retry());
  return { send: (d) => conn?.open && conn.send(d) };
}
