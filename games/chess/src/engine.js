// Chess rules and search on a 0x88 board. Pieces: 1..6 = white PNBRQK, 9..14 = red.
import { log } from '../../../shared/fix.js';
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const CAP = 1 << 17, EP = 1 << 18, CASTLE = 1 << 19, DBL = 1 << 20;
export const from = m => m & 127, to = m => (m >> 7) & 127, promo = m => (m >> 14) & 7;
export const isCap = m => !!(m & CAP), isEp = m => !!(m & EP), isCastle = m => !!(m & CASTLE);
const NO = [-33, -31, -18, -14, 14, 18, 31, 33], KO = [-17, -16, -15, -1, 1, 15, 16, 17];
const BO = [-17, -15, 15, 17], RO = [-16, -1, 1, 16];
const DIRS = { [B]: BO, [R]: RO, [Q]: KO };
export const name = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
export const sq = n => (n.charCodeAt(0) - 97) + (n.charCodeAt(1) - 49) * 16;
export const uci = m => name(from(m)) + name(to(m)) + (promo(m) ? ' nbrq'[promo(m) - 1] : '');

let seed = 20240607;
const r32 = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const Z1 = Int32Array.from({ length: 16 * 128 }, r32), Z2 = Int32Array.from({ length: 16 * 128 }, r32);
const ZT1 = r32(), ZT2 = r32();
const ZC1 = Int32Array.from({ length: 16 }, r32), ZC2 = Int32Array.from({ length: 16 }, r32);
const ZE1 = Int32Array.from({ length: 8 }, r32), ZE2 = Int32Array.from({ length: 8 }, r32);

const CR = new Uint8Array(128).fill(15);
CR[0] = 13; CR[7] = 14; CR[4] = 12; CR[112] = 7; CR[119] = 11; CR[116] = 3;

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export class Position {
  constructor(fen = START) {
    this.b = new Uint8Array(128); this.kings = [0, 0]; this.stack = [];
    const [rows, t, c, e, h] = fen.split(' ');
    rows.split('/').forEach((row, i) => {
      let f = 0;
      for (const ch of row) {
        if (ch > '0' && ch < '9') { f += +ch; continue; }
        const k = ' pnbrqk'.indexOf(ch.toLowerCase()), s = (7 - i) * 16 + f++;
        this.b[s] = ch === ch.toLowerCase() ? k + 8 : k;
        if (k === K) this.kings[this.b[s] >> 3] = s;
      }
    });
    this.turn = t === 'b' ? 1 : 0;
    this.castle = (c.includes('K') ? 1 : 0) | (c.includes('Q') ? 2 : 0) | (c.includes('k') ? 4 : 0) | (c.includes('q') ? 8 : 0);
    this.ep = e && e !== '-' ? sq(e) : -1;
    this.half = +h || 0;
    this.h1 = this.h2 = 0;
    for (let s = 0; s < 128; s++) if (this.b[s]) { this.h1 ^= Z1[this.b[s] * 128 + s]; this.h2 ^= Z2[this.b[s] * 128 + s]; }
    if (this.turn) { this.h1 ^= ZT1; this.h2 ^= ZT2; }
    this.h1 ^= ZC1[this.castle]; this.h2 ^= ZC2[this.castle];
    if (this.ep >= 0) { this.h1 ^= ZE1[this.ep & 7]; this.h2 ^= ZE2[this.ep & 7]; }
  }

  attacked(s, by) {
    const b = this.b, c = by << 3, d = by ? 1 : -1;
    let t = s + d * 15; if (!(t & 0x88) && b[t] === (c | P)) return true;
    t = s + d * 17; if (!(t & 0x88) && b[t] === (c | P)) return true;
    for (const o of NO) { t = s + o; if (!(t & 0x88) && b[t] === (c | N)) return true; }
    for (let i = 0; i < 8; i++) {
      const o = KO[i], diag = o & 1 && o !== 1 && o !== -1;
      t = s + o;
      if (!(t & 0x88) && b[t] === (c | K)) return true;
      while (!(t & 0x88)) {
        const p = b[t];
        if (p) { if (p === (c | Q) || p === (c | (diag ? B : R))) return true; break; }
        t += o;
      }
    }
    return false;
  }
  inCheck(side = this.turn) { return this.attacked(this.kings[side], side ^ 1); }

  // Pseudo-legal moves.
  gen(capsOnly = false) {
    const out = [], b = this.b, me = this.turn, c = me << 3;
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s]; if (!p || p >> 3 !== me) continue;
      const k = p & 7;
      if (k === P) {
        const d = me ? -16 : 16, last = me ? 0 : 7;
        const push = (t, f) => {
          if (t >> 4 === last) { for (let q = Q; q >= N; q--) out.push(s | t << 7 | q << 14 | f); }
          else out.push(s | t << 7 | f);
        };
        let t = s + d;
        if (!b[t] && (!capsOnly || t >> 4 === last)) {
          push(t, 0);
          if (!capsOnly && s >> 4 === (me ? 6 : 1) && !b[t + d]) out.push(s | (t + d) << 7 | DBL);
        }
        for (const e of [-1, 1]) {
          t = s + d + e; if (t & 0x88) continue;
          if (b[t] && b[t] >> 3 !== me) push(t, CAP);
          else if (t === this.ep) out.push(s | t << 7 | CAP | EP);
        }
      } else if (k === N || k === K) {
        for (const o of k === N ? NO : KO) {
          const t = s + o; if (t & 0x88) continue;
          if (!b[t]) { if (!capsOnly) out.push(s | t << 7); } else if (b[t] >> 3 !== me) out.push(s | t << 7 | CAP);
        }
        if (k === K && !capsOnly) {
          const r = this.castle >> (me * 2), h = me * 112;
          if (r & 3 && !this.attacked(s, me ^ 1)) {
            if (r & 1 && !b[h + 5] && !b[h + 6] && !this.attacked(h + 5, me ^ 1)) out.push(s | (h + 6) << 7 | CASTLE);
            if (r & 2 && !b[h + 3] && !b[h + 2] && !b[h + 1] && !this.attacked(h + 3, me ^ 1)) out.push(s | (h + 2) << 7 | CASTLE);
          }
        }
      } else {
        for (const o of DIRS[k]) {
          let t = s + o;
          while (!(t & 0x88)) {
            if (b[t]) { if (b[t] >> 3 !== me) out.push(s | t << 7 | CAP); break; }
            if (!capsOnly) out.push(s | t << 7);
            t += o;
          }
        }
      }
    }
    return out;
  }

  put(s, p) { const i = p * 128 + s; this.b[s] = p; this.h1 ^= Z1[i]; this.h2 ^= Z2[i]; }
  del(s) { const i = this.b[s] * 128 + s; this.b[s] = 0; this.h1 ^= Z1[i]; this.h2 ^= Z2[i]; }

  // Plays a move. Returns false, with the position unchanged, if it leaves the king in check.
  make(m) {
    const f = m & 127, t = (m >> 7) & 127, me = this.turn, p = this.b[f];
    const capSq = m & EP ? t + (me ? 16 : -16) : t, cap = this.b[capSq];
    this.stack.push({ m, cap, capSq, castle: this.castle, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2 });
    if (cap) this.del(capSq);
    this.del(f); this.put(t, promo(m) ? me << 3 | promo(m) : p);
    if ((p & 7) === K) {
      this.kings[me] = t;
      if (m & CASTLE) { const h = me * 112, k = t > f; this.del(h + (k ? 7 : 0)); this.put(h + (k ? 5 : 3), me << 3 | R); }
    }
    if (this.ep >= 0) { this.h1 ^= ZE1[this.ep & 7]; this.h2 ^= ZE2[this.ep & 7]; }
    this.ep = m & DBL ? (f + t) >> 1 : -1;
    if (this.ep >= 0) { this.h1 ^= ZE1[this.ep & 7]; this.h2 ^= ZE2[this.ep & 7]; }
    this.h1 ^= ZC1[this.castle]; this.h2 ^= ZC2[this.castle];
    this.castle &= CR[f] & CR[t];
    this.h1 ^= ZC1[this.castle] ^ ZT1; this.h2 ^= ZC2[this.castle] ^ ZT2;
    this.half = cap || (p & 7) === P ? 0 : this.half + 1;
    this.turn ^= 1;
    if (this.attacked(this.kings[me], me ^ 1)) { this.undo(); return false; }
    return true;
  }
  undo() {
    const u = this.stack.pop(), m = u.m, f = m & 127, t = (m >> 7) & 127, b = this.b;
    this.turn ^= 1; const me = this.turn;
    b[f] = promo(m) ? me << 3 | P : b[t]; b[t] = 0;
    if (u.cap) b[u.capSq] = u.cap;
    if ((b[f] & 7) === K) {
      this.kings[me] = f;
      if (m & CASTLE) { const h = me * 112, k = t > f; b[h + (k ? 5 : 3)] = 0; b[h + (k ? 7 : 0)] = me << 3 | R; }
    }
    this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.h1 = u.h1; this.h2 = u.h2;
    return u;
  }
  nullMove() {
    this.stack.push({ m: 0, cap: 0, capSq: 0, castle: this.castle, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2 });
    if (this.ep >= 0) { this.h1 ^= ZE1[this.ep & 7]; this.h2 ^= ZE2[this.ep & 7]; }
    this.ep = -1; this.turn ^= 1; this.h1 ^= ZT1; this.h2 ^= ZT2;
  }
  undoNull() { const u = this.stack.pop(); this.turn ^= 1; this.ep = u.ep; this.h1 = u.h1; this.h2 = u.h2; }

  legal() { return this.gen().filter(m => this.make(m) && (this.undo(), true)); }
  repeats() {
    let n = 0; const st = this.stack;
    for (let i = st.length - 2, e = st.length - this.half; i >= 0 && i >= e; i -= 2) if (st[i].h1 === this.h1 && st[i].h2 === this.h2) n++;
    return n;
  }
  bare() {
    const minors = [];
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) continue;
      const k = this.b[s] & 7;
      if (k === P || k === R || k === Q) return false;
      if (k === N || k === B) minors.push([k, (s + (s >> 4)) & 1]);
    }
    return minors.length < 2 || minors.every(m => m[0] === B && m[1] === minors[0][1]);
  }
  // null while the game is on, otherwise { winner: 0 | 1 | -1, why }
  result() {
    if (!this.legal().length) return this.inCheck() ? { winner: this.turn ^ 1, why: 'Checkmate' } : { winner: -1, why: 'Stalemate' };
    if (this.repeats() >= 2) return { winner: -1, why: 'Same position three times' };
    if (this.half >= 100) return { winner: -1, why: 'Fifty moves without a capture or pawn move' };
    if (this.bare()) return { winner: -1, why: 'Not enough pieces left to checkmate' };
    return null;
  }
  san(m) {
    const L = ' PNBRQK', k = this.b[from(m)] & 7; let s;
    if (isCastle(m)) s = to(m) > from(m) ? 'O-O' : 'O-O-O';
    else if (k === P) s = (isCap(m) ? name(from(m))[0] + 'x' : '') + name(to(m)) + (promo(m) ? '=' + L[promo(m)] : '');
    else {
      const o = this.legal().filter(x => x !== m && to(x) === to(m) && this.b[from(x)] === this.b[from(m)]);
      let d = '';
      if (o.length) {
        const f = from(m);
        if (!o.some(x => (from(x) & 7) === (f & 7))) d = name(f)[0];
        else if (!o.some(x => from(x) >> 4 === f >> 4)) d = name(f)[1];
        else d = name(f);
      }
      s = L[k] + d + (isCap(m) ? 'x' : '') + name(to(m));
    }
    this.make(m);
    if (this.inCheck()) s += this.legal().length ? '+' : '#';
    this.undo();
    return s;
  }
}

// ---- evaluation -------------------------------------------------------------------------
const VAL = [0, 100, 325, 335, 500, 975, 0];
const row = s => s.trim().split(/\s+/).map(Number);
// Tables read from white's side, rank 8 first.
const PST = [null,
  row(`0 0 0 0 0 0 0 0 50 50 50 50 50 50 50 50 12 14 22 32 32 22 14 12 5 6 12 27 27 12 6 5 0 0 4 24 24 2 0 0 5 -4 -8 2 2 -10 -4 5 5 10 10 -22 -22 10 10 5 0 0 0 0 0 0 0 0`),
  row(`-50 -40 -30 -30 -30 -30 -40 -50 -40 -20 0 0 0 0 -20 -40 -30 0 10 15 15 10 0 -30 -30 5 15 20 20 15 5 -30 -30 0 15 20 20 15 0 -30 -30 5 12 15 15 12 5 -30 -40 -20 0 5 5 0 -20 -40 -50 -36 -30 -30 -30 -30 -36 -50`),
  row(`-20 -10 -10 -10 -10 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 5 10 10 5 0 -10 -10 5 5 10 10 5 5 -10 -10 0 12 10 10 12 0 -10 -10 10 10 10 10 10 10 -10 -10 8 0 4 4 0 8 -10 -20 -10 -12 -10 -10 -12 -10 -20`),
  row(`0 0 0 0 0 0 0 0 8 12 12 12 12 12 12 8 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 0 0 3 7 7 4 0 0`),
  row(`-20 -10 -10 -5 -5 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 5 5 5 5 0 -10 -5 0 5 5 5 5 0 -5 0 0 5 5 5 5 0 -5 -10 5 5 5 5 5 0 -10 -10 0 5 2 2 0 0 -10 -20 -10 -10 0 -5 -10 -10 -20`),
  row(`-30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -20 -30 -30 -40 -40 -30 -30 -20 -10 -20 -20 -25 -25 -20 -20 -10 14 14 -4 -10 -10 -4 14 14 16 28 12 -4 0 8 30 18`)];
const KEND = row(`-50 -40 -30 -20 -20 -30 -40 -50 -30 -20 -10 0 0 -10 -20 -30 -30 -10 20 30 30 20 -10 -30 -30 -10 30 40 40 30 -10 -30 -30 -10 30 40 40 30 -10 -30 -30 -10 20 30 30 20 -10 -30 -30 -30 0 0 0 0 -30 -30 -50 -30 -30 -30 -30 -30 -30 -50`);
const PASS = [0, 5, 10, 20, 38, 65, 105, 0];
const pf = [new Int8Array(8), new Int8Array(8)], pmin = [new Int8Array(8), new Int8Array(8)];

export function evaluate(p) {
  const b = p.b; let sc = 0, phase = 0; const bish = [0, 0];
  pf[0].fill(0); pf[1].fill(0); pmin[0].fill(9); pmin[1].fill(9);
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) { s += 7; continue; }
    if ((b[s] & 7) === P) { const c = b[s] >> 3, f = s & 7, r = c ? 7 - (s >> 4) : s >> 4; pf[c][f]++; if (r < pmin[c][f]) pmin[c][f] = r; }
  }
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) { s += 7; continue; }
    const pc = b[s]; if (!pc) continue;
    const c = pc >> 3, k = pc & 7, f = s & 7, r = c ? 7 - (s >> 4) : s >> 4;
    if (k === K) continue;
    let v = VAL[k] + PST[k][(7 - r) * 8 + f];
    if (k === P) {
      const L = f > 0, H = f < 7, o = c ^ 1;
      if (pf[c][f] > 1) v -= 9;
      if (!(L && pf[c][f - 1]) && !(H && pf[c][f + 1])) v -= 11;
      const clear = g => pmin[o][g] === 9 || 7 - pmin[o][g] <= r;
      if (clear(f) && (!L || clear(f - 1)) && (!H || clear(f + 1))) v += PASS[r];
    } else {
      phase += k === Q ? 4 : k === R ? 2 : 1;
      if (k === B && ++bish[c] === 2) v += 32;
      if (k === R && !pf[c][f]) v += pf[c ^ 1][f] ? 10 : 20;
      if (k === B || k === R) { let n = 0; for (const o of DIRS[k]) { let t = s + o; while (!(t & 0x88)) { n++; if (b[t]) break; t += o; } } v += (n - 6) * 3; }
    }
    sc += c ? -v : v;
  }
  const g = Math.min(phase, 24) / 24;
  for (let c = 0; c < 2; c++) {
    const s = p.kings[c], f = s & 7, r = c ? 7 - (s >> 4) : s >> 4, i = (7 - r) * 8 + f;
    let v = PST[K][i] * g + KEND[i] * (1 - g);
    for (let x = Math.max(0, f - 1); x <= Math.min(7, f + 1); x++) if (!pf[c][x]) v -= 13 * g;
    sc += c ? -v : v;
  }
  return Math.round(p.turn ? -sc : sc) + 8;
}

// ---- search -----------------------------------------------------------------------------
const MATE = 30000, SIZE = 1 << 19;
let tk1, tk2, tm, td; // hash table: key, check, move, packed depth/flag/score
let nodes, most, stopped, killers, hist;

function order(p, ms, hm, ply) {
  const b = p.b, sc = new Int32Array(ms.length), kk = killers[ply] || [];
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    sc[i] = m === hm ? 1e9 : m & CAP ? 1e7 + VAL[m & EP ? P : b[to(m)] & 7] * 10 - VAL[b[from(m)] & 7] : promo(m) === Q ? 9e6
      : m === kk[0] ? 8e6 : m === kk[1] ? 7e6 : hist[(m & 16383)] | 0;
  }
  return sc;
}
function next(ms, sc, i) {
  let j = i; for (let k = i + 1; k < ms.length; k++) if (sc[k] > sc[j]) j = k;
  const m = ms[j], s = sc[j]; ms[j] = ms[i]; sc[j] = sc[i]; ms[i] = m; sc[i] = s; return m;
}
function quiesce(p, a, be, ply) {
  if (++nodes > most) stopped = true;
  if (stopped) return 0;
  const chk = ply < 40 && p.inCheck(); let best = -MATE + ply;
  if (!chk) { best = evaluate(p); if (best >= be) return best; if (best > a) a = best; }
  const ms = p.gen(!chk), sc = order(p, ms, 0, ply);
  for (let i = 0; i < ms.length; i++) {
    const m = next(ms, sc, i);
    if (!chk && !promo(m) && best + VAL[m & EP ? P : p.b[to(m)] & 7] + 180 < a) continue;
    if (!p.make(m)) continue;
    const v = -quiesce(p, -be, -a, ply + 1); p.undo();
    if (stopped) return 0;
    if (v > best) { best = v; if (v > a) a = v; if (v >= be) break; }
  }
  return best;
}
function search(p, d, a, be, ply, canNull) {
  if (stopped) return 0;
  if (ply && (p.half >= 100 || p.repeats())) return 0;
  const chk = p.inCheck(); if (chk) d++;
  if (d <= 0) return quiesce(p, a, be, ply);
  if (++nodes > most) { stopped = true; return 0; }
  const ix = p.h1 & (SIZE - 1); let hm = 0;
  if (tk1[ix] === p.h1 && tk2[ix] === p.h2) {
    hm = tm[ix];
    const e = td[ix], ed = (e >> 2) & 63, fl = e & 3; let v = e >> 8;
    if (v > MATE - 500) v -= ply; else if (v < -MATE + 500) v += ply;
    if (ply && ed >= d && (fl === 0 || (fl === 1 && v >= be) || (fl === 2 && v <= a))) return v;
  }
  if (canNull && !chk && d >= 3 && ply && be < MATE - 500) {
    let big = 0; for (let s = 0; s < 120; s++) if (!(s & 0x88) && p.b[s] >> 3 === p.turn && (p.b[s] & 7) > P && (p.b[s] & 7) < K) big++;
    if (big > 1) { p.nullMove(); const v = -search(p, d - 3, -be, -be + 1, ply + 1, false); p.undoNull(); if (stopped) return 0; if (v >= be) return be; }
  }
  const ms = p.gen(), sc = order(p, ms, hm, ply), a0 = a; let best = -MATE * 2, bm = 0, n = 0;
  for (let i = 0; i < ms.length; i++) {
    const m = next(ms, sc, i); if (!p.make(m)) continue;
    n++; let v; const quiet = !(m & CAP) && !promo(m);
    if (n === 1) v = -search(p, d - 1, -be, -a, ply + 1, true);
    else {
      const r = d >= 3 && n > 4 && quiet && !chk ? (n > 12 ? 2 : 1) : 0;
      v = -search(p, d - 1 - r, -a - 1, -a, ply + 1, true);
      if (v > a && (r || v < be)) v = -search(p, d - 1, -be, -a, ply + 1, true);
    }
    p.undo(); if (stopped) return 0;
    if (v > best) { best = v; bm = m; if (v > a) a = v; }
    if (a >= be) {
      if (quiet) { const k = killers[ply] || (killers[ply] = []); if (k[0] !== m) { k[1] = k[0]; k[0] = m; } hist[m & 16383] += d * d; }
      break;
    }
  }
  if (!n) return chk ? -MATE + ply : 0;
  let v = best; if (v > MATE - 500) v += ply; else if (v < -MATE + 500) v -= ply;
  tk1[ix] = p.h1; tk2[ix] = p.h2; tm[ix] = bm; td[ix] = v << 8 | Math.min(d, 63) << 2 | (best >= be ? 1 : best > a0 ? 0 : 2);
  return best;
}
function reset(limit) {
  if (!tk1) { tk1 = new Int32Array(SIZE); tk2 = new Int32Array(SIZE); tm = new Int32Array(SIZE); td = new Int32Array(SIZE); }
  else { tk1.fill(0); tk2.fill(0); tm.fill(0); td.fill(0); }
  nodes = 0; stopped = false; most = limit; killers = []; hist = new Int32Array(16384);
}

// level: { depth, nodes, slack }. Slack is how many centipawns of sloppiness the player allows.
// It stops after a number of positions, never by the clock, and takes its luck from random. So the same position
// and seed always give the same move, which is how the server knows the computer's side of a game is genuine.
export function think(p, { depth = 30, nodes: limit = 250000, slack = 0 } = {}, random = Math.random) {
  const roots = p.legal(); if (!roots.length) return null;
  reset(limit);
  if (!slack) {
    let m = roots[0], score = 0, d = 1;
    for (; d <= depth; d++) {
      const v = search(p, d, -MATE * 2, MATE * 2, 0, false); if (stopped) break;
      const ix = p.h1 & (SIZE - 1);
      if (tk1[ix] === p.h1 && tk2[ix] === p.h2 && roots.includes(tm[ix])) m = tm[ix];
      score = v; if (Math.abs(v) > MATE - 500) break;
    }
    return { move: m, score, depth: d - 1, nodes };
  }
  let scored = roots.map(m => ({ m, v: 0 }));
  for (let d = 1; d <= depth; d++) {
    const nxt = [];
    for (const { m } of scored) { p.make(m); const v = -search(p, d - 1, -MATE * 2, MATE * 2, 1, false); p.undo(); if (stopped) break; nxt.push({ m, v }); }
    if (stopped) break;
    scored = nxt.sort((x, y) => y.v - x.v);
  }
  const pick = scored.map(x => ({ ...x, n: x.v - log(1 / (random() * .999 + .0005)) * slack })).sort((x, y) => y.n - x.n)[0];
  return { move: pick.m, score: scored[0].v, nodes, scored };
}
