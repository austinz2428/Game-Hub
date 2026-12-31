import { NATIONS } from './nations.js';
// Fictional clubs, players and sponsors. att = [pace, shooting, passing, defending, dribbling]
// head = index of the head model, skin/hair colours are applied at runtime.
const P = (num, name, pos, att, head, o = {}) => ({ num, name, pos, att, head, h: 1.8, ...o });
export const TEAMS = {
  rav: {
    id: 'rav', name: 'Ravensmoor', full: 'Ravensmoor FC', code: 'RVM', est: 1889, formation: '433',
    sponsor: 'HALDEN', ground: 'The Foundry', primary: '#b3122b', ink: '#ffffff', dark: '#160b10', radar: '#ff3b4e',
    home: { shirt: '#b3122b', trim: '#15131a', accent: '#e9b44c', shorts: '#15131a', socks: '#b3122b', num: '#ffffff', style: 'shadow' },
    away: { shirt: '#ece7da', trim: '#b3122b', accent: '#15131a', shorts: '#ece7da', socks: '#ece7da', num: '#15131a', style: 'sash' },
    gk: { shirt: '#e2a51e', trim: '#15131a', accent: '#15131a', shorts: '#e2a51e', socks: '#e2a51e', num: '#15131a', style: 'plain' },
    banners: ['RAVENSMOOR', 'THE FOUNDRY', 'FORGED 1889', 'NORTH BANK LOUD', 'IRON & EMBER'],
    players: [
      P(1, 'Lindqvist', 'GK', [55, 30, 62, 84, 50], 0, { h: 1.92, hair: '#b99a63' }),
      P(2, 'Barakat', 'RB', [82, 55, 73, 78, 74], 10, { hair: '#17110d', beard: .9 }),
      P(5, 'Mensah', 'CB', [76, 45, 66, 85, 60], 1, { h: 1.88 }),
      P(4, 'Thornley', 'CB', [68, 48, 70, 84, 58], 6, { h: 1.9, hair: '#5a3b22', beard: .8 }),
      P(3, 'Sakamoto', 'LB', [84, 58, 76, 76, 78], 4, { h: 1.74, hair: '#100c0b' }),
      P(6, 'Ferrante', 'DM', [70, 66, 84, 80, 76], 2, { hair: '#22150e', beard: .7 }),
      P(8, 'Dacosta', 'CM', [76, 74, 85, 70, 83], 5, { hair: '#1a100b' }),
      P(10, 'Vasile', 'CM', [78, 80, 87, 55, 87], 7, { h: 1.76, hair: '#3c2517', beard: .5 }),
      P(7, 'Whitcombe', 'RW', [90, 78, 77, 42, 88], 9, { h: 1.76, hair: '#7b4a23' }),
      P(9, 'Adeyemi', 'ST', [87, 87, 70, 38, 82], 3, { h: 1.86 }),
      P(11, 'Solheim', 'LW', [88, 82, 79, 40, 86], 0, { hair: '#d9b871' }),
    ],
  },
  mar: {
    id: 'mar', name: 'Marisol', full: 'Marisol CF', code: 'MRS', est: 1904, formation: '433',
    sponsor: 'lumière', ground: 'Estadio del Faro', primary: '#1c5fd6', ink: '#ffffff', dark: '#0a1428', radar: '#dfeaff',
    home: { shirt: '#f1f3f6', trim: '#2f78e0', accent: '#8dbbf5', shorts: '#f1f3f6', socks: '#f1f3f6', num: '#1a3f8f', style: 'hoopfade' },
    away: { shirt: '#152a5c', trim: '#8dbbf5', accent: '#8dbbf5', shorts: '#152a5c', socks: '#152a5c', num: '#ffffff', style: 'plain' },
    gk: { shirt: '#5a2bd0', trim: '#20105a', accent: '#c7b4ff', shorts: '#5a2bd0', socks: '#5a2bd0', num: '#ffffff', style: 'plain' },
    banners: ['MARISOL', 'LUZ DEL FARO', 'SIEMPRE AZUL', 'DESDE 1904', 'PEÑA NORTE'],
    players: [
      P(13, 'Okafor', 'GK', [56, 28, 60, 85, 48], 8, { h: 1.93, beard: .9 }),
      P(2, 'Ibarra', 'RB', [83, 52, 74, 77, 73], 2, { hair: '#1b120d' }),
      P(4, 'Kozlov', 'CB', [70, 44, 68, 85, 57], 6, { h: 1.91, hair: '#8a6a44' }),
      P(5, 'Traoré', 'CB', [78, 40, 65, 84, 62], 1, { h: 1.89, beard: .6 }),
      P(12, 'Mori', 'LB', [85, 54, 77, 75, 79], 11, { h: 1.73, hair: '#15100e' }),
      P(6, 'Castellano', 'DM', [69, 68, 85, 81, 75], 10, { hair: '#24160e', beard: .8 }),
      P(8, 'Brandt', 'CM', [75, 77, 86, 68, 80], 9, { hair: '#c8a05c' }),
      P(10, 'Rocha', 'CM', [80, 81, 86, 50, 89], 5, { h: 1.73, hair: '#120c09' }),
      P(7, 'Diallo', 'RW', [92, 77, 75, 40, 87], 3, { h: 1.78 }),
      P(9, 'Petrov', 'ST', [80, 88, 72, 40, 79], 7, { h: 1.88, hair: '#53351f', beard: .8 }),
      P(17, 'Lindo', 'LW', [89, 80, 78, 41, 88], 8, { h: 1.75 }),
    ],
  },
  tid: {
    id: 'tid', name: 'Tidewater', full: 'Tidewater City', code: 'TWC', est: 1921, formation: '442',
    sponsor: 'BRISK', ground: 'Harbour Road', primary: '#f0b91c', ink: '#0d1b30', dark: '#0d1b30', radar: '#ffd23f',
    home: { shirt: '#f0b91c', trim: '#0d1b30', accent: '#ffffff', shorts: '#0d1b30', socks: '#f0b91c', num: '#0d1b30', style: 'stripes' },
    away: { shirt: '#26323f', trim: '#f0b91c', accent: '#f0b91c', shorts: '#26323f', socks: '#26323f', num: '#f0b91c', style: 'plain' },
    gk: { shirt: '#22b07d', trim: '#0d1b30', accent: '#0d1b30', shorts: '#22b07d', socks: '#22b07d', num: '#0d1b30', style: 'plain' },
    banners: ['TIDEWATER CITY', 'HARBOUR ROAD', 'WE COME IN WAVES', 'SINCE 1921', 'EAST PIER'],
    players: [
      P(1, 'Haskell', 'GK', [54, 30, 63, 82, 48], 9, { h: 1.91, hair: '#6b4528' }),
      P(2, 'Oyelaran', 'RB', [84, 50, 72, 77, 74], 1, {}),
      P(5, 'Brennan', 'CB', [66, 46, 67, 84, 55], 0, { h: 1.9, hair: '#a4582a', beard: .6 }),
      P(6, 'Van Aalst', 'CB', [71, 44, 72, 83, 60], 6, { h: 1.92, hair: '#b08a55' }),
      P(3, 'Cruz', 'LB', [83, 57, 75, 75, 77], 5, { h: 1.75, hair: '#120d0a' }),
      P(7, 'Nakata', 'RM', [86, 74, 80, 52, 84], 4, { h: 1.75, hair: '#1a1412' }),
      P(8, 'Pemberton', 'CM', [73, 72, 83, 76, 76], 2, { hair: '#4a2e1b', beard: .5 }),
      P(4, 'Kanté-Roy', 'CM', [79, 64, 82, 82, 78], 8, { h: 1.72 }),
      P(11, 'Moreau', 'LM', [88, 76, 79, 45, 86], 10, { hair: '#2a1a10' }),
      P(9, 'Stanhope', 'ST', [82, 85, 71, 40, 78], 7, { h: 1.87, hair: '#9a7647', beard: .4 }),
      P(10, 'Asante', 'ST', [90, 83, 74, 38, 85], 3, { h: 1.79 }),
    ],
  },
  eis: {
    id: 'eis', name: 'Eisenwald', full: 'SV Eisenwald', code: 'EIS', est: 1899, formation: '442',
    sponsor: 'NORDKRAFT', ground: 'Waldstadion', primary: '#0f7a4a', ink: '#ffffff', dark: '#07160f', radar: '#35e08d',
    home: { shirt: '#0f7a4a', trim: '#f4f4ef', accent: '#0a0f0c', shorts: '#f4f4ef', socks: '#0f7a4a', num: '#ffffff', style: 'halves' },
    away: { shirt: '#17191a', trim: '#35c47e', accent: '#35c47e', shorts: '#17191a', socks: '#17191a', num: '#35c47e', style: 'plain' },
    gk: { shirt: '#e2622a', trim: '#17191a', accent: '#17191a', shorts: '#e2622a', socks: '#e2622a', num: '#17191a', style: 'plain' },
    banners: ['EISENWALD', 'WALDSTADION', 'GRÜN IM HERZEN', 'SEIT 1899', 'NORDKURVE'],
    players: [
      P(1, 'Reinhardt', 'GK', [55, 32, 66, 85, 50], 6, { h: 1.94, hair: '#7a5a3a' }),
      P(2, 'Yıldız', 'RB', [81, 58, 74, 78, 75], 10, { hair: '#1c130d', beard: .7 }),
      P(4, 'Vogler', 'CB', [69, 47, 71, 86, 58], 0, { h: 1.91, hair: '#c9a566' }),
      P(5, 'Diop', 'CB', [77, 42, 66, 84, 61], 8, { h: 1.9 }),
      P(3, 'Kessel', 'LB', [82, 56, 76, 77, 74], 9, { hair: '#6d4a2c' }),
      P(7, 'Amani', 'RM', [89, 75, 77, 47, 86], 1, { h: 1.76 }),
      P(6, 'Steiner', 'CM', [72, 73, 86, 80, 77], 7, { hair: '#39261a', beard: .8 }),
      P(8, 'Hwang', 'CM', [78, 76, 84, 70, 82], 11, { h: 1.78, hair: '#15110f' }),
      P(11, 'Bauer', 'LM', [86, 77, 78, 46, 83], 2, { hair: '#70451f' }),
      P(9, 'Falk', 'ST', [79, 88, 73, 42, 77], 6, { h: 1.89, hair: '#ad8347', beard: .7 }),
      P(10, 'N’Dour', 'ST', [90, 82, 76, 39, 87], 3, { h: 1.8 }),
    ],
  },
};
Object.assign(TEAMS, NATIONS);

// ---------------------------------------------------------------- what the two teams wear against each other
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); export const apart = (a, b) => { const B = rgb(b); return Math.hypot(...rgb(a).map((v, i) => v - B[i])); };
const plain = (shirt, dark) => ({ shirt, trim: dark, accent: dark, shorts: shirt, socks: shirt, num: dark, style: 'plain' });
const KEEPERS = [plain('#22b07d', '#0d1b30'), plain('#e2622a', '#17191a'), plain('#8a3fd1', '#f4f4f4'), plain('#f2d21e', '#17191a'), plain('#2b2f36', '#f4f4f4'), plain('#ef7fb4', '#17191a')], REFS = [['#c9f03a', '#15181f'], ['#15181f', '#c9f03a'], ['#e0559a', '#15181f']];
/** lighter version of a colour, for dots on the dark radar */
const lum = c => c[0] * .3 + c[1] * .59 + c[2] * .11, lift = h => { let c = rgb(h); if (lum(c) < 105) { const k = 255 / Math.max(...c, 1); c = c.map(v => v * k); } while (lum(c) < 105) c = c.map(v => v + (255 - v) * .12); return '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); };
/** both teams as they appear in this fixture: kit is what the outfield wears, and nobody on the pitch can be mistaken for the other side */
export function dress(home, away) {
  const see = k => k.tone || k.shirt, H = see(home.home); let kit = apart(H, see(away.home)) >= 150 || apart(H, see(away.home)) >= apart(H, see(away.away)) ? 'home' : 'away'; if (apart(H, see(away[kit])) < 125) { away = { ...away, third: { ...plain('#f3f4f0', away.dark), trim: away.primary } }; kit = 'third'; } const A = see(away[kit]);
  const keeper = (t, not) => [t.gk, ...KEEPERS].find(k => not.every(c => apart(k.shirt, c) >= 105)) || t.gk, hk = keeper(home, [H, A, home.home.shirt, away[kit].shirt]), ak = keeper(away, [H, A, home.home.shirt, away[kit].shirt, hk.shirt]);
  const h = { ...home, gk: hk, kit: 'home' }, a = { ...away, gk: ak, kit }; if (home.nation) h.radar = lift(h.home.shirt); if (away.nation) a.radar = lift(a[kit].shirt);
  if (apart(h.radar, a.radar) < 120) { a.radar = lift(a[kit].shirt); if (apart(h.radar, a.radar) < 120) h.radar = lift(h.home.shirt); if (apart(h.radar, a.radar) < 110) a.radar = ['#ffd23f', '#ff5a5f', '#f5f6f4'].find(c => apart(c, h.radar) >= 150); }
  if (apart(h.primary, a.primary) < 100) { const k = a[kit]; a.primary = [k.shirt, k.trim, k.accent].find(c => apart(h.primary, c) >= 100) || '#f3f4f0'; a.ink = lum(rgb(a.primary)) > 120 ? '#14161c' : '#ffffff'; }
  const ref = REFS.find(r => [H, A].every(c => apart(r[0], c) >= 120)) || REFS[2]; return { home: h, away: a, ref };
}
// x: own goal -1 → opponent goal 1, z: + is the team's right side when attacking +x
export const FORMATIONS = {
  433: [[-1, 0], [-.52, .72], [-.66, .24], [-.66, -.24], [-.52, -.72], [-.22, 0], [.06, .36], [.10, -.36], [.62, .78], [.74, 0], [.62, -.78]],
  442: [[-1, 0], [-.54, .74], [-.66, .24], [-.66, -.24], [-.54, -.74], [.14, .78], [-.08, .24], [-.08, -.24], [.14, -.78], [.70, .20], [.66, -.20]],
  4231: [[-1, 0], [-.52, .72], [-.66, .24], [-.66, -.24], [-.52, -.72], [-.20, .24], [-.20, -.24], [.28, 0], [.40, .76], [.76, 0], [.40, -.76]],
  352: [[-1, 0], [-.04, .82], [-.65, .42], [-.68, 0], [-.65, -.42], [-.24, 0], [.10, .34], [.10, -.34], [.72, .20], [.68, -.20], [-.04, -.82]],
  343: [[-1, 0], [.0, .78], [-.65, .42], [-.68, 0], [-.65, -.42], [-.10, .24], [-.10, -.24], [.0, -.78], [.60, .66], [.74, 0], [.60, -.66]],
  532: [[-1, 0], [-.48, .80], [-.65, .36], [-.68, 0], [-.65, -.36], [-.48, -.80], [-.20, 0], [.10, .36], [.10, -.36], [.72, .20], [.68, -.20]],
};
export const FORMATION_ORDER = ['433', '442', '4231', '352', '343', '532'];
/** how far a player can be moved on the formation board: [back, front, side] */
export const REACH = [-.8, .86, .9];
/** slot for each of a club's players in formation f, keeping everyone as close as possible to their usual position */
export function lineup(club, f) {
  const own = FORMATIONS[club.formation], s = FORMATIONS[f].map(q => [...q]), sq = v => v * v, c = (k, q) => sq(own[k][0] - q[0]) + sq(own[k][1] - q[1]);
  for (let go = true; go;) { go = false; for (let a = 1; a < 11; a++) for (let b = a + 1; b < 11; b++) if (c(a, s[b]) + c(b, s[a]) < c(a, s[a]) + c(b, s[b]) - 1e-9) { [s[a], s[b]] = [s[b], s[a]]; go = true; } }
  return s;
}
/** saved choice {f, custom} -> {f, slots}; anything damaged falls back to the club's usual formation */
export function shapeOf(club, saved) {
  const c = saved?.custom, ok = Array.isArray(c) && c.length === 11 && c.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite));
  if (saved?.f === 'custom' && ok) return { f: 'custom', slots: c.map(([x, z], k) => k ? [Math.max(REACH[0], Math.min(REACH[1], x)) + 0, Math.max(-REACH[2], Math.min(REACH[2], z)) + 0] : [-1, 0]) };
  const f = Object.hasOwn(FORMATIONS, saved?.f ?? '') ? String(saved.f) : club.formation; return { f, slots: lineup(club, f) };
}
export const roleOf = ([x, z]) => x < -.42 ? 'def' : x > .5 ? 'fwd' : 'mid';
/** plain name of a position on the board */
export function placeName([x, z]) {
  if (x <= -.95) return 'goalkeeper'; const w = Math.abs(z), side = z > 0 ? 'right' : 'left', r = roleOf([x, z]);
  if (r === 'def') return w > .55 ? side + '-back' : 'centre-back'; if (r === 'fwd') return w > .45 ? side + ' wing' : 'striker';
  return w > .55 ? side + ' midfield' : x < -.15 ? 'defensive midfield' : x > .2 ? 'attacking midfield' : 'central midfield';
}
