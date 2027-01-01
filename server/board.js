import { DurableObject } from 'cloudflare:workers';
import { boardOf, dayEnds, setupFor } from '../shared/boards.js';
import { newSeed } from '../shared/random.js';
import { Impossible, NOT_THEIRS, replay } from '../shared/replay.js';
import { HOUR, Refusal, random } from './common.js';
import { beaten } from './notices.js';
import { leaderOf, record, standingOf, standings } from './standings.js';

const TICKET = 24 * HOUR;

// One of these runs for every leaderboard. It starts runs, plays finished ones again to find out what they scored,
// and tells everyone looking at the board. The scores themselves are in the shared database.
export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS used (id TEXT PRIMARY KEY, until INTEGER NOT NULL) WITHOUT ROWID');
    this.sql.exec('CREATE TABLE IF NOT EXISTS secret (key BLOB NOT NULL)');
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // Tickets are signed so that they need no storage until they are used
  #key() {
    if (!this.key) {
      let raw = this.sql.exec('SELECT key FROM secret').toArray()[0]?.key;
      if (!raw) {
        raw = crypto.getRandomValues(new Uint8Array(32)).buffer;
        this.sql.exec('INSERT INTO secret (key) VALUES (?)', raw);
      }
      this.key = crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    }
    return this.key;
  }

  /** Permission to play one run: which rack, game or wave it is, and when it began. */
  async ticket(id) {
    const body = JSON.stringify({ id: random(12), board: id, seed: newSeed(), issued: Date.now() });
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await this.#key(), new TextEncoder().encode(body)));
    return { body, sig: btoa(String.fromCharCode(...sig)) };
  }

  async #open(ticket, id, now) {
    let run;
    try {
      const sig = Uint8Array.from(atob(ticket.sig), (c) => c.charCodeAt(0));
      if (await crypto.subtle.verify('HMAC', await this.#key(), sig, new TextEncoder().encode(ticket.body))) run = JSON.parse(ticket.body);
    } catch { /* refused below */ }
    if (run?.board !== id) throw new Refusal(400, 'This run didn’t start on this board.');
    const { date } = boardOf(id);
    if (now - run.issued > TICKET || (date && now > dayEnds(date) + HOUR)) throw new Refusal(410, 'This run is too old to count.');
    if (this.sql.exec('SELECT 1 FROM used WHERE id = ?', run.id).toArray().length) throw new Refusal(409, 'This run has already been counted.');
    return run;
  }

  /** Counts a ticket as used, before anything has to be waited for: the same run sent twice at once must not count twice. */
  #use(run) {
    if (!this.sql.exec('INSERT OR IGNORE INTO used (id, until) VALUES (?, ?)', run.id, run.issued + TICKET).rowsWritten) throw new Refusal(409, 'This run has already been counted.');
  }

  /** Asks a referee about each doubt. */
  async #settle(game, setup, log, doubts) {
    const fair = await Promise.all(doubts.map((doubt) => this.env.REFEREES.get(this.env.REFEREES.newUniqueId()).agrees(game, setup, log, doubt)));
    if (!fair.every(Boolean)) throw new Impossible(NOT_THEIRS);
  }

  /** Checks a finished run and puts what it brought on the boards. raw is what the browser sent: { ticket, log }. */
  async finish(id, userId, raw) {
    try {
      const now = Date.now();
      let sent;
      try { sent = JSON.parse(raw); } catch { throw new Refusal(400, 'The run couldn’t be read.'); }
      const run = await this.#open(sent.ticket ?? {}, id, now), { game } = boardOf(id);
      const setup = setupFor(id, run.seed);
      let scores;
      try {
        const { score, time, also, doubts } = replay(game, setup, sent.log, true);
        if (time > (now - run.issued) / 1000 + 3) throw new Impossible('faster than it can be played');
        this.#use(run);
        if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(now + TICKET + HOUR);
        if (doubts?.length) await this.#settle(game, setup, sent.log, doubts);
        scores = Object.entries(also).filter(([, n]) => n > 0).map(([name, n]) => [`${game}.${name}`, n]);
        if (score !== undefined) scores.unshift([id, score]);
      } catch (e) {
        if (e instanceof Refusal) throw e;
        if (!(e instanceof Impossible)) { this.#unuse(run); throw e; }
        console.warn('Refused a run', { board: id, why: e.message });
        throw new Refusal(422, 'This run didn’t check out, so it isn’t on the boards.');
      }
      const ids = scores.map(([b]) => b), was = await Promise.all(ids.map((b) => leaderOf(this.env.DB, b)));
      let better;
      try { better = await record(this.env.DB, userId, scores, now); } catch (e) { this.#unuse(run); throw e; }
      const news = ids.filter((_, i) => better[i]);
      this.ctx.waitUntil(Promise.all(news.map((b) => (b === id ? this.changed(b) : this.env.BOARDS.getByName(b).changed(b)))).catch((e) => console.error('A board was not refreshed', e.message)));
      const told = new Set([userId]); // one run can take several first places from somebody, but that is one email
      for (const [i, b] of ids.entries()) {
        if (!better[i] || !was[i] || told.has(was[i].id) || (await leaderOf(this.env.DB, b))?.id !== userId) continue;
        told.add(was[i].id);
        this.ctx.waitUntil(beaten(this.env, b, was[i]).catch((e) => console.error('A notice was not sent', e.message)));
      }
      const boards = await Promise.all(scores.map(async ([b, score], i) => ({ board: b, got: score, improved: better[i], ...await standingOf(this.env.DB, b, userId) })));
      if (boards.some((b) => !b.rank)) throw new Refusal(401, 'Sign in first.');
      return { boards };
    } catch (e) {
      if (e instanceof Refusal) return { error: e.message, status: e.status };
      throw e;
    }
  }
  #unuse(run) { this.sql.exec('DELETE FROM used WHERE id = ?', run.id); } // it wasn't the player's fault: they can send it again

  async alarm() {
    this.sql.exec('DELETE FROM used WHERE until < ?', Date.now());
    if (this.sql.exec('SELECT 1 FROM used LIMIT 1').toArray().length) await this.ctx.storage.setAlarm(Date.now() + TICKET);
  }

  /** Sends the board as it is now to everyone looking at it. */
  async changed(id) {
    const viewers = this.ctx.getWebSockets();
    if (!viewers.length) return;
    const now = JSON.stringify(await standings(this.env.DB, id));
    for (const ws of viewers) {
      try { ws.send(now); } catch { /* it is closing */ }
    }
  }

  /** Someone starts watching the board. */
  async fetch(request) {
    const id = new URL(request.url).pathname.split('/').pop();
    const now = JSON.stringify(await standings(this.env.DB, id));
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.send(now);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketClose(ws) { try { ws.close(); } catch { /* already closed */ } }
}
