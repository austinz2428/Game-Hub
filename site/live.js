// Watches one board at a time. The server sends it whole whenever a score on it changes.
let socket, board, wait, tries = 0, quiet;

/** Starts watching a board, and stops watching the last one. on.board(standings), on.state('live' | 'lost'). */
export function watch(id, on) {
  board = { id, on };
  tries = 0;
  connect();
}

/** Stops watching. */
export function unwatch() {
  const old = socket;
  board = socket = null;
  clearTimeout(wait); clearInterval(quiet);
  old?.close();
}

function connect() {
  clearTimeout(wait); clearInterval(quiet);
  const mine = board, old = socket;
  socket = null; old?.close();
  const ws = socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/live/${mine.id}`);
  let heard = Date.now();
  ws.onmessage = ({ data }) => {
    heard = Date.now(); tries = 0;
    if (data === 'pong' || ws !== socket) return;
    mine.on.state('live');
    mine.on.board(JSON.parse(data));
  };
  ws.onclose = () => {
    if (ws !== socket) return;
    clearInterval(quiet);
    mine.on.state('lost');
    wait = setTimeout(connect, Math.min(30000, 1000 * 2 ** tries++));
  };
  // A connection can die without a word, so ask now and then whether anybody is there
  quiet = setInterval(() => {
    if (Date.now() - heard > 70000) ws.close(); else if (ws.readyState === 1) ws.send('ping');
  }, 30000);
}
for (const type of ['online', 'pageshow', 'visibilitychange']) addEventListener(type, () => { if (board && !document.hidden && (!socket || socket.readyState > 1)) connect(); }, true);
