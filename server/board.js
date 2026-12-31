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

  async #use(run) {
    this.sql.exec('INSERT OR IGNORE INTO used (id, until) VALUES (?, ?)', run.id, run.issued + TICKET);
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + TICKET + HOUR);
  }

  /** Asks a referee about each doubtful move. The run counts as used meanwhile, so it can't be sent in many times at once. */
  async #settle(run, setup, doubts) {
    await this.#use(run);
    let fair;
    try {
      fair = await Promise.all(doubts.map((moves) => this.env.REFEREES.get(this.env.REFEREES.newUniqueId()).agrees(setup, moves)));
    } catch (e) {
      this.sql.exec('DELETE FROM used WHERE id = ?', run.id); // not the player's fault: they can send it again
      throw e;
    }
    if (!fair.every(Boolean)) throw new Impossible(NOT_THEIRS);
  }

  /** Checks a finished run and puts it on the board. raw is what the browser sent: { ticket, log }. */
  async finish(id, userId, raw) {
    try {
      const now = Date.now();
      let sent;
      try { sent = JSON.parse(raw); } catch { throw new Refusal(400, 'The run couldn’t be read.'); }
      const run = await this.#open(sent.ticket ?? {}, id, now), board = boardOf(id);
      const setup = setupFor(id, run.seed);
      let result;
      try {
        result = replay(board.game, setup, sent.log, true);
        if (result.time > (now - run.issued) / 1000 + 3) throw new Impossible('faster than it can be played');
        if (result.doubts) await this.#settle(run, setup, result.doubts);
      } catch (e) {
        if (!(e instanceof Impossible)) throw e;
        console.warn('Refused a run', { board: id, why: e.message });
        throw new Refusal(422, 'This run didn’t check out, so it isn’t on the board.');
      }
      const was = await leaderOf(this.env.DB, id), improved = await record(this.env.DB, id, userId, result.score, now);
      await this.#use(run);
      if (improved) {
        await this.changed(id);
        if (was && was.id !== userId) this.ctx.waitUntil(beaten(this.env, id, was).catch((e) => console.error('A notice was not sent', e.message)));
      }
      const mine = await standingOf(this.env.DB, id, userId);
      if (!mine) throw new Refusal(401, 'Sign in first.');
      return { score: result.score, improved, best: mine.score, rank: mine.rank };
    } catch (e) {
      if (e instanceof Refusal) return { error: e.message, status: e.status };
      throw e;
    }
  }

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
