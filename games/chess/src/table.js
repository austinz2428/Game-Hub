// The table you share with a friend: the link, who sits where, and the moves as they travel between the two browsers.
// Both keep the whole list of moves. After a dropped line or a reload the two lists are compared, and whoever has the
// longer one brings the other up to date.
import { called, capital, cleanName, clearLink, hopeless, invited, isCode, linkFor, memory, open, random, saying } from '../../../site/friend.js';
import { CAST } from './cast.js';

const store = memory('across-friend'), GESTURES = ['wave', 'thumb', 'clap', 'five'];
const isGame = (g) => g && Number.isInteger(g.n) && (g.host === 0 || g.host === 1) && Array.isArray(g.cast) && g.cast.length === 2 && g.cast.every((id) => Object.hasOwn(CAST, id)) && Array.isArray(g.moves) && g.moves.every((m) => /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(m));

export class Table {
  /** seat: 0 made the link, 1 followed it. nick, me, side: your name, your character and the pieces you asked for (w, b or r).
   *  on: {line() the connection changed, begin(game), move(id, ply) is it a move?, gesture(kind), over(side) they resigned, again(), left()} */
  constructor({ seat, code, old = {}, nick, me, side }, on) {
    Object.assign(this, { seat, code, on, me, side, nick: old.nick ?? nick, friend: old.friend || '', id: old.id || random(12), sat: !seat || !!old.game, game: old.game || null, up: false, dead: false, state: seat ? 'Finding your friend' : 'Setting up your link', again: [false, false] });
    this.keep();
    this.line = open('across-the-board', code, seat, this.id, { up: () => this.hello(), down: () => this.drop(), status: (k) => this.told(k), message: (m) => { try { this.hear(m); } catch (e) { console.warn('Ignored a message:', e); } } });
  }
  keep() { store.set({ seat: this.seat, code: this.code, id: this.id, nick: this.nick, friend: this.friend, game: this.game }); }
  get link() { return linkFor(this.code); }
  get them() { return called(this.friend); } get Them() { return capital(this.them); }
  /** the colour you play: 0 white, 1 black */
  get you() { return this.seat ? 1 - this.game.host : this.game.host; }
  get names() { const mine = cleanName(this.nick, 'You'); return this.you ? [this.Them, mine] : [mine, this.Them]; }

  // ---- the line
  hello() { this.line.send({ t: 'hello', name: cleanName(this.nick), sat: this.sat, side: this.side, game: this.game, again: this.again[this.seat] }); }
  drop() { this.up = false; this.state = `Waiting for ${this.them} to come back`; this.on.line(); }
  told(kind) { this.state = saying(kind, this.friend && this.them); this.dead = hopeless(kind); if (this.line) this.on.line(); }
  leave() { this.line.send({ t: 'bye' }); this.stop(); }
  stop() { this.line.stop(); forget(); this.gone = true; }

  hear(m) {
    if (this.gone) return; const { seat, game } = this;
    if (m.t === 'hello') {
      const theirs = isGame(m.game) ? m.game : null; this.friend = cleanName(m.name); this.up = true; this.asked = m.side; this.farSat = !!m.sat; this.again[1 - seat] = !!m.again; this.keep();
      if (theirs && game?.n === theirs.n) this.catchUp(theirs);
      else if (seat) { this.offer = theirs; this.adopt(); }
      else if (!game && m.sat) this.deal();
      this.on.line(); return;
    }
    if (m.t === 'bye') { const was = game; if (!seat && !was) { this.up = false; this.friend = ''; this.state = 'Waiting for your friend to join'; this.keep(); this.on.line(); } else { this.stop(); this.on.left(); } return; }
    if (!this.up) return;
    if (m.t === 'sit' && !seat) { this.friend = cleanName(m.name); this.farSat = true; this.keep(); if (!game) this.deal(); else this.on.line(); }
    else if (m.t === 'deal' && seat && isGame(m.game)) { this.offer = m.game; this.adopt(); }
    else if (m.t === 'move' && game && m.n === game.n) this.take(m.ply, m.id);
    else if (m.t === 'gesture' && GESTURES.includes(m.kind)) this.on.gesture(m.kind);
    else if (m.t === 'resign' && game && m.n === game.n) this.give(1 - this.you);
    else if (m.t === 'again' && game && m.n === game.n) { this.again[1 - seat] = true; this.on.again(); this.rematch(); }
  }
  /** the same game on both sides: play what we missed. They get what they missed from our hello */
  catchUp(theirs) { for (let i = this.game.moves.length; i < theirs.moves.length; i++) this.take(i, theirs.moves[i]); if (theirs.gone === 0 || theirs.gone === 1) this.give(theirs.gone); this.rematch(); }

  // ---- the game
  sit(nick) { this.nick = nick; this.sat = true; this.keep(); this.line.send({ t: 'sit', name: cleanName(nick) }); this.adopt(); }
  /** the guest takes the game the host has going, once they have sat down */
  adopt() { const g = this.offer; if (!this.sat || !g || !this.up) return; this.offer = null; this.begin(g); }
  deal() {
    const last = this.game, host = last ? 1 - last.host : this.side === 'b' ? 1 : this.side === 'r' ? +(Math.random() < .5) : 0, other = Object.keys(CAST).find((id) => id !== this.me);
    const game = { n: (last?.n || 0) + 1, host, cast: host ? [other, this.me] : [this.me, other], moves: [] }; this.line.send({ t: 'deal', game }); this.begin(game);
  }
  begin(game) { this.game = game; this.again = [false, false]; this.keep(); this.on.begin(game); }
  /** your own move, on its way */
  played(id) { const g = this.game, ply = g.moves.length; g.moves.push(id); this.keep(); this.line.send({ t: 'move', n: g.n, ply, id }); }
  take(ply, id) { const g = this.game; if (ply !== g.moves.length || !this.on.move(id, ply)) return; g.moves.push(id); this.keep(); }
  gesture(kind) { this.line.send({ t: 'gesture', kind }); }
  resign() { this.line.send({ t: 'resign', n: this.game.n }); this.give(this.you); }
  /** side gives the game up */
  give(side) { if (this.game.gone !== undefined) return; this.game.gone = side; this.keep(); this.on.over(side); }
  /** another game, once you both want one. The colours change round */
  more() { this.again[this.seat] = true; this.line.send({ t: 'again', n: this.game.n }); this.on.again(); this.rematch(); }
  rematch() { if (!this.seat && this.up && this.again[0] && this.again[1]) this.deal(); }
}

export function forget() { store.set(null); clearLink(); }
/** Somebody who came by a link, or whose page was reloaded in the middle of a game: {seat, code, old}, or null. bad: the link is cut short */
export function arriving() {
  const code = invited(), old = store.get(); if (old && isCode(old.code) && (!code || code === old.code)) return { seat: old.seat ? 1 : 0, code: old.code, old: { ...old, game: isGame(old.game) ? old.game : null } };
  if (!code) return null; if (isCode(code)) return { seat: 1, code }; clearLink(); return { bad: true };
}
export { copyLink, invited, newCode } from '../../../site/friend.js';
