// The games, their leaderboards and the daily challenges. The site, the games and the server all read this file, so
// they can't disagree about what a board is or what today's challenge is.
import { seedOf, seeded } from './random.js';

const shots = { low: true, unit: ['shot', 'shots'] };
const moves = { low: true, unit: ['move', 'moves'] };
const result = { result: true };
// A board that adds up: every run puts something on top of what the player already has there.
const wins = { adds: true, unit: ['win', 'wins'] };

// A run can count on several boards. Those with 'also' take what any run of the game brings: see replay.js. A run that is
// for no other board starts on the one marked 'plain'.
export const GAMES = {
  pool: {
    name: 'Pool Hall', path: '/play/pool/',
    boards: [
      { id: 'pool.wins', name: 'Wins', asks: 'Win racks against the computer', how: 'Any game against any opponent. Every win adds one.', also: true, plain: true, ...wins },
      { id: 'pool.run', name: 'Best run', asks: 'Pot the most balls in one turn', how: 'Any rack against the computer or alone in Practice counts, won or lost.', also: true, unit: ['ball', 'balls'] },
      { id: 'pool.eight', name: '8 ball', asks: 'Clear your balls and the 8 in the fewest shots', ...shots },
      { id: 'pool.nine', name: '9 ball', asks: 'Pot the 9 in the fewest shots', ...shots },
      { id: 'pool.ten', name: '10 ball', asks: 'Pot the 10 last in the fewest shots', ...shots },
      { id: 'pool.snooker', name: 'Snooker', asks: 'Score the most points in a frame', unit: ['point', 'points'] },
    ],
    how: 'Racks you play alone, in Practice, count.',
  },
  chess: {
    name: 'Across the board', path: '/play/chess/',
    boards: [
      { id: 'chess.wins', name: 'Wins', asks: 'Beat the computer as often as you can', how: 'Any level. Games where you use Undo don’t count.', also: true, ...wins },
      { id: 'chess.captures', name: 'Captures', asks: 'Take the most pieces, added up over all your games', how: 'Games against the computer count, won or lost, unless you use Undo.', also: true, adds: true, unit: ['piece', 'pieces'] },
      { id: 'chess.easy', name: 'Easy', asks: 'Beat the easy computer in the fewest moves', ...moves },
      { id: 'chess.medium', name: 'Medium', asks: 'Beat the medium computer in the fewest moves', ...moves },
      { id: 'chess.hard', name: 'Hard', asks: 'Beat the hard computer in the fewest moves', ...moves },
    ],
    how: 'Games where you use Undo don’t count.',
  },
  waves: {
    name: 'Overhead', path: '/play/waves/',
    boards: [
      { id: 'waves.total', name: 'Total', asks: 'Add up the scores of all your waves', how: 'Every wave you ride adds to it.', also: true, adds: true, hundredths: true },
      { id: 'waves.longest', name: 'Longest ride', tab: 'Longest', asks: 'Stay on one wave the longest', how: 'Any wave at any spot counts.', also: true, tenths: true, unit: ['s', 's'] },
      { id: 'waves.kaimana', name: 'Kaimana Point', tab: 'Kaimana', asks: 'Ride the highest-scoring wave', hundredths: true },
      { id: 'waves.reef', name: 'Glass Reef', asks: 'Ride the highest-scoring wave', hundredths: true },
      { id: 'waves.outer', name: 'Outer Ledge', tab: 'Outer', asks: 'Ride the highest-scoring wave', hundredths: true },
    ],
    how: 'Every wave of a heat counts.',
  },
  football: {
    name: 'Matchday', path: '/play/football/',
    boards: [
      { id: 'football.wins', name: 'Wins', asks: 'Win the most matches', how: 'Any opponent and any length, cup matches too.', also: true, plain: true, ...wins },
      { id: 'football.goals', name: 'Goals', asks: 'Score the most goals, added up over all your matches', how: 'Every match counts, won or lost. Penalty shootouts don’t.', also: true, adds: true, unit: ['goal', 'goals'] },
      { id: 'football.amateur', name: 'Amateur', asks: 'Win by the most goals against amateur opponents', ...result },
      { id: 'football.pro', name: 'Pro', asks: 'Win by the most goals against pro opponents', ...result },
      { id: 'football.legend', name: 'Legend', asks: 'Win by the most goals against legend opponents', ...result },
    ],
    how: 'Any two teams, with four minutes each half. Cup matches don’t count.',
  },
};

// The computer opponents at chess. Nodes, not seconds, so a move can be worked out again: see chess/src/engine.js.
export const LEVELS = {
  easy: { depth: 1, slack: 110, nodes: 1e6 },
  medium: { depth: 3, slack: 14, nodes: 1e6 },
  hard: { nodes: 600000 },
};

const OPENINGS = [
  ['the Italian Game', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5'],
  ['the Ruy Lopez', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6'],
  ['the Scotch Game', 'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6'],
  ['the Sicilian Defence', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6'],
  ['the French Defence', 'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6'],
  ['the Caro-Kann', 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5'],
  ['the Scandinavian', 'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5'],
  ['the Vienna Game', 'e2e4 e7e5 b1c3 g8f6 f1c4 f8c5'],
  ['the Four Knights', 'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6'],
  ['the Queen’s Gambit', 'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6'],
  ['the Slav Defence', 'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6'],
  ['the London System', 'd2d4 d7d5 c1f4 g8f6 e2e3 e7e6'],
  ['the King’s Indian', 'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6'],
  ['the English Opening', 'c2c4 e7e5 b1c3 g8f6 g1f3 b8c6'],
];
export const SPOTS = {
  kaimana: { name: 'Kaimana Point', H: 7 },
  reef: { name: 'Glass Reef', H: 4.6 },
  outer: { name: 'The Outer Ledge', H: 10 },
};
/** The teams a football challenge can be between, as they are called in a sentence. */
export const SIDES = {
  esp: 'Spain', arg: 'Argentina', fra: 'France', eng: 'England', por: 'Portugal', bra: 'Brazil', mor: 'Morocco',
  bel: 'Belgium', ned: 'the Netherlands', col: 'Colombia', ger: 'Germany', sui: 'Switzerland', mex: 'Mexico',
  ita: 'Italy', cro: 'Croatia', usa: 'the USA', jpn: 'Japan', sen: 'Senegal', nor: 'Norway', uru: 'Uruguay',
  den: 'Denmark', aut: 'Austria', irn: 'Iran', ecu: 'Ecuador', can: 'Canada',
};
const HALF = { board: 240, daily: 120 }; // seconds
const RACKS = { nine: '9 ball', eight: '8 ball', ten: '10 ball' };

const DAY = 86400000;
export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
export const dayEnds = (date) => Date.parse(`${date}T00:00:00Z`) + DAY;
export const dailyId = (game, date = today()) => `daily.${date}.${game}`;

/** A wave from two random numbers: its shape, and a height a little either side of the spot's usual. */
const wave = (spot, random) => ({ spot, seed: random() * 60 + 1, H: SPOTS[spot].H * (0.92 + 0.16 * random()) });

/** Everything about a run that isn't up to the player. The same board and seed always give the same run. */
export function setupFor(id, seed) {
  const [kind, a, b] = id.split('.');
  if (byId.get(id)?.also) return { seed }; // the player picks the rest, and the log says what
  if (kind !== 'daily') return kind === 'waves' ? wave(a, seeded(seed)) : kind === 'chess' ? { level: a, seed } : kind === 'football' ? { difficulty: a, half: HALF.board, seed } : { game: a, seed };
  const day = Math.floor(Date.parse(`${a}T00:00:00Z`) / DAY), own = seedOf(id), random = seeded(own);
  if (b === 'pool') return { game: Object.keys(RACKS)[day % 3], seed: own };
  if (b === 'waves') return wave(Object.keys(SPOTS)[(day + 1) % 3], random);
  if (b === 'football') {
    const ids = Object.keys(SIDES), [home] = ids.splice(Math.floor(random() * ids.length), 1), away = ids[Math.floor(random() * ids.length)];
    return { difficulty: ['pro', 'legend', 'amateur'][day % 3], half: HALF.daily, seed: own, home, away, side: random() < 0.5 ? 0 : 1 };
  }
  const [name, line] = OPENINGS[Math.floor(random() * OPENINGS.length)];
  return { level: day % 2 ? 'medium' : 'easy', seed: own, side: random() < 0.5 ? 0 : 1, name, opening: line.split(' ') };
}

/** One sentence on what today's challenge asks. */
export function dailyText(game, date) {
  const s = setupFor(dailyId(game, date));
  if (game === 'pool') return `One rack of ${RACKS[s.game]}, set the same for everyone. Fewest shots wins.`;
  if (game === 'waves') return `One ${s.H.toFixed(1)} m wave at ${s.spot === 'outer' ? 'the Outer Ledge' : SPOTS[s.spot].name}. Highest score wins.`;
  if (game === 'football') return `Beat ${SIDES[s.side ? s.home : s.away]} as ${SIDES[s.side ? s.away : s.home]} on ${s.difficulty === 'pro' ? 'Pro' : s.difficulty === 'legend' ? 'Legend' : 'Amateur'}, two minutes each half. Biggest win is first.`;
  return `Beat the ${s.level} computer from ${s.name}, playing ${s.side ? 'Black' : 'White'}. Fewest moves wins.`;
}

const DAILY = { pool: shots, chess: moves, waves: { hundredths: true }, football: result };
const byId = new Map(Object.entries(GAMES).flatMap(([game, g]) => g.boards.map((b) => [b.id, { ...b, game }])));

/** A board from its name, or null if there is no such board. */
export function boardOf(id) {
  if (byId.has(id)) return byId.get(id);
  const [, date, game] = /^daily\.(\d{4}-\d\d-\d\d)\.(\w+)$/.exec(id) || [];
  if (!date || !Object.hasOwn(GAMES, game) || Number.isNaN(Date.parse(date)) || today(Date.parse(date)) !== date) return null;
  return { id, game, date, name: 'Today', ...DAILY[game] };
}

/** Whether a run can start on this board. The others only take what runs on other boards bring. */
export const starts = (board) => !board.also || Boolean(board.plain);

/** A football result as one number, so that boards can be sorted by it: a bigger win is higher, then more goals. */
export const resultScore = (scored, conceded) => (scored - conceded) * 100 + scored;

export function format(board, score) {
  if (board.result) {
    const scored = ((score % 100) + 100) % 100;
    return `${scored}–${scored - (score - scored) / 100}`;
  }
  if (board.hundredths) return (score / 100).toFixed(2);
  if (board.tenths) return `${(score / 10).toFixed(1)} ${board.unit[0]}`;
  return `${score} ${board.unit[score === 1 ? 0 : 1]}`;
}

const ORDINAL = new Intl.PluralRules('en', { type: 'ordinal' });
export const ordinal = (n) => n + { one: 'st', two: 'nd', few: 'rd', other: 'th' }[ORDINAL.select(n)];
