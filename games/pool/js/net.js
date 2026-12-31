// A direct link between two browsers. PeerJS's public broker introduces them, then messages go
// from one to the other over WebRTC. This file only keeps the line open; game.js decides what is said.
//
// Handlers: up() the line opened, down() it dropped, message(m), status(kind) while it is closed:
//   'ready'   the host is reachable and waiting     'absent'  the host is not at the table
//   'blocked' both are there but cannot connect     'offline' the broker cannot be reached
//   'full'    someone else has the seat             'unsupported' this browser has no WebRTC
(function () {
  const PREFIX = 'pool-hall-';
  const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
  const BEAT = 2500, SILENCE = 12000, PATIENCE = 14000;

  const random = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (v) => LETTERS[v % LETTERS.length]).join('');
  const isCode = (s) => /^[a-z2-9]{12}$/.test(s);

  function open(code, seat, id, on) {
    let peer = null, line = null, born = 0, dialled = 0, heard = 0, closed = false;
    const say = (c, m) => { try { if (c && c.open) c.send(m); } catch { /* the heartbeat will notice */ } };

    function start() {
      if (closed) return;
      if (!window.Peer || !window.RTCPeerConnection) { on.status('unsupported'); return; }
      if (peer) peer.destroy();
      born = Date.now();
      const p = peer = seat === 0 ? new Peer(PREFIX + code) : new Peer();
      p.on('open', () => { if (p !== peer) return; if (seat === 0) { if (!line) on.status('ready'); } else dial(); });
      p.on('connection', (c) => { if (p === peer && seat === 0) answer(c); else c.close(); });
      p.on('error', (e) => {
        if (p !== peer || line) return;
        if (e.type === 'peer-unavailable') { dialled = 0; on.status('absent'); }
        else if (e.type === 'browser-incompatible') on.status('unsupported');
        else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') on.status('offline');
      });
    }

    function dial() {
      if (line || closed) return;
      dialled = Date.now();
      const c = peer.connect(PREFIX + code, { serialization: 'json', reliable: true, metadata: { id } });
      if (c) attach(c);
    }

    // One guest at a time. The same guest coming back replaces their old line.
    function answer(c) {
      const who = c.metadata && c.metadata.id;
      if (line && line.who !== who) {
        c.on('open', () => { say(c, { t: 'full' }); setTimeout(() => c.close(), 800); });
        return;
      }
      c.who = who;
      attach(c);
    }

    function attach(c) {
      c.on('open', () => {
        if (closed) { c.close(); return; }
        const old = line;
        line = c; heard = Date.now();
        if (old && old !== c) { old.close(); on.down(); }
        on.up();
      });
      c.on('data', (m) => {
        if (c !== line || !m || typeof m !== 'object') return;
        heard = Date.now();
        if (m.t === 'ping') return;
        if (m.t === 'full') { stop(); on.status('full'); return; }
        on.message(m);
      });
      c.on('close', () => drop(c));
      c.on('error', () => drop(c));
    }
    function drop(c) {
      if (c !== line || closed) return;
      line = null; dialled = 0;
      c.close(); on.down();
    }

    // Everything that can fail is retried from here.
    function tick() {
      if (closed || !peer) return;
      if (line) {
        say(line, { t: 'ping' });
        if (Date.now() - heard > SILENCE) drop(line);
      }
      if (peer.destroyed) { if (!line) start(); }
      else if (peer.disconnected) { try { peer.reconnect(); } catch { /* next tick */ } }
      else if (!line && !peer.open && Date.now() - born > PATIENCE) start();
      else if (!line && seat === 1 && peer.open) {
        if (!dialled) dial();
        else if (Date.now() - dialled > PATIENCE) { on.status('blocked'); dial(); }
      }
    }
    const timer = setInterval(tick, BEAT);
    const wake = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', wake);
    addEventListener('online', wake);

    function stop() {
      if (closed) return;
      closed = true; clearInterval(timer);
      document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake);
      setTimeout(() => peer && peer.destroy(), 400); // let a last message out
    }
    start();
    return { send: (m) => say(line, m), stop };
  }

  globalThis.Net = { open, random, isCode, newCode: () => random(12) };
})();
