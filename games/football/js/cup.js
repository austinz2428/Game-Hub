// Knockout cup for national teams: sixteen of them, four rounds. Only the draw and the results, no graphics, so it can be tested in Node.
export const ROUNDS = ['Round of 16', 'Quarter-final', 'Semi-final', 'Final'];
const SIZE = 16;

const pairs = ids => Array.from({ length: ids.length / 2 }, (_, i) => ({ h: ids[i * 2], a: ids[i * 2 + 1] }));
const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** a tie is {h, a, s: [goals], p: [penalties], x: after extra time}; without `s` it is still to be played */
export function newCup(team, teams, rnd = Math.random) {
  const others = shuffle(Object.keys(teams).filter(id => id !== team && teams[id].nation), rnd).slice(0, SIZE - 1);
  return { team, rounds: [pairs(shuffle([team, ...others], rnd))] };
}
export const winnerOf = t => !t?.s ? null : t.s[0] !== t.s[1] ? (t.s[0] > t.s[1] ? t.h : t.a) : t.p[0] > t.p[1] ? t.h : t.a;
/** your next match, or null when the cup is over for you */
export const nextTie = c => c.rounds[c.rounds.length - 1].find(t => !t.s && (t.h === c.team || t.a === c.team)) || null;
/** 'on', 'won', or 'out' with the round you went out in */
export function status(c) {
  if (nextTie(c)) return { is: 'on', round: c.rounds.length - 1 };
  const i = c.rounds.findIndex(r => r.some(t => (t.h === c.team || t.a === c.team) && winnerOf(t) !== c.team));
  return i < 0 ? { is: 'won', round: 3 } : { is: 'out', round: i };
}
export const champion = c => c.rounds.length === ROUNDS.length ? winnerOf(c.rounds[3][0]) : null;

// ---------------------------------------------------------------- the other matches are worked out from how strong the teams are
const strength = t => t.players.slice(1).reduce((n, p) => n + p.att.reduce((x, y) => x + y, 0) / p.att.length, 0) / (t.players.length - 1);
const goals = (mean, rnd) => { let k = 0, p = Math.exp(-mean), sum = p; const u = rnd(); while (u > sum && k < 9) { p *= mean / ++k; sum += p; } return k; };
/** five kicks each, then one each until someone misses */
export function shootout(rnd, scored = .75) {
  const g = [0, 0], n = [0, 0]; for (let i = rnd() < .5 ? 0 : 1; ; i = 1 - i) { n[i]++; if (rnd() < scored) g[i]++; const m = Math.max(5, ...n); if (g[0] > g[1] + m - n[1] || g[1] > g[0] + m - n[0]) return g; }
}
export function simulate(tie, teams, rnd = Math.random) {
  const e = Math.exp((strength(teams[tie.h]) - strength(teams[tie.a])) * .09), play = mean => [goals(mean * e, rnd), goals(mean / e, rnd)]; tie.s = play(1.3);
  if (tie.s[0] === tie.s[1]) { const x = play(.4); tie.s = [tie.s[0] + x[0], tie.s[1] + x[1]]; tie.x = true; if (tie.s[0] === tie.s[1]) tie.p = shootout(rnd); }
  return tie;
}
/** enter your result: the rest of the round is played and the next one drawn; once you are out the cup is played to its end */
export function record(c, { s, p, x }, teams, rnd = Math.random) {
  const mine = nextTie(c); if (!mine) return c; mine.s = [...s]; if (p) mine.p = [...p]; if (x) mine.x = true; const through = winnerOf(mine) === c.team;
  for (;;) { const r = c.rounds[c.rounds.length - 1]; for (const t of r) if (!t.s) simulate(t, teams, rnd); if (r.length === 1) return c; c.rounds.push(pairs(r.map(winnerOf))); if (through) return c; }
}
/** a saved cup, or null if anything in it does not add up */
export function restore(c, teams) {
  const two = v => Array.isArray(v) && v.length === 2 && v.every(n => Number.isInteger(n) && n >= 0);
  try {
    if (!Object.hasOwn(teams, c.team) || !c.rounds[0].every(t => teams[t.h].nation && teams[t.a].nation) || !c.rounds.length || c.rounds.length > ROUNDS.length || new Set(c.rounds[0].flatMap(t => [t.h, t.a])).size !== SIZE || !c.rounds[0].some(t => t.h === c.team || t.a === c.team)) return null;
    for (const [i, r] of c.rounds.entries()) {
      if (r.length !== SIZE >> i + 1) return null; const last = i === c.rounds.length - 1, own = r.find(t => t.h === c.team || t.a === c.team);
      for (const [k, t] of r.entries()) { if (!Object.hasOwn(teams, t.h) || !Object.hasOwn(teams, t.a) || i && (t.h !== winnerOf(c.rounds[i - 1][k * 2]) || t.a !== winnerOf(c.rounds[i - 1][k * 2 + 1]))) return null; if (t.s ? !two(t.s) || t.s[0] === t.s[1] && !(two(t.p) && t.p[0] !== t.p[1]) : !last || !own || own.s) return null; }
    }
    return c;
  } catch { return null; }
}
