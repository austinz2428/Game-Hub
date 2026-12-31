// The badge a player makes for themselves: a pattern in two colours with a mark in the middle. It is kept as one
// short word, "stripe.amber.ink.A7", which the server checks and every page can draw.
export const COLOURS = { amber: '#f7b92f', coral: '#ff8163', pink: '#ff97c0', lilac: '#c6a8fa', sky: '#86c0ff', aqua: '#68ddc7', lime: '#c6df4f', cream: '#f3e9d4' };
export const INK = '#17122b';
export const PATTERNS = { plain: 'Plain', stripe: 'Stripe', halves: 'Halves', checks: 'Checks', waves: 'Waves', rings: 'Rings', rays: 'Rays', dots: 'Dots' };
export const SYMBOLS = { ball: 'Eight ball', pawn: 'Pawn', wave: 'Wave', crown: 'Crown', star: 'Star', bolt: 'Bolt', moon: 'Moon', heart: 'Heart' };

const DRAWN = {
  plain: () => '',
  stripe: (b) => `<path fill="${b}" d="M0 17h64v30H0z"/>`,
  halves: (b) => `<path fill="${b}" d="M64 0v64H0z"/>`,
  checks: (b) => `<path fill="${b}" d="M0 0h16v16H0zM32 0h16v16H32zM16 16h16v16H16zM48 16h16v16H48zM0 32h16v16H0zM32 32h16v16H32zM16 48h16v16H16zM48 48h16v16H48z"/>`,
  waves: (b) => `<path fill="none" stroke="${b}" stroke-width="7" d="${[4, 20, 36, 52, 68].map((y) => `M-8 ${y}q10-11 20 0t20 0 20 0 20 0`).join('')}"/>`,
  rings: (b) => `<g fill="none" stroke="${b}" stroke-width="5"><circle cx="32" cy="32" r="28.500"/><circle cx="32" cy="32" r="18.500"/></g>`,
  rays: (b) => `<path fill="${b}" d="${Array.from({ length: 8 }, (_, i) => { const p = (a) => `${(32 + 48 * Math.cos(a)).toFixed(1)} ${(32 + 48 * Math.sin(a)).toFixed(1)}`, a = i * Math.PI / 4; return `M32 32L${p(a)}L${p(a + Math.PI / 8)}z`; }).join('')}"/>`,
  dots: (b) => `<g fill="${b}">${[[10, 12], [32, 7], [54, 12], [5, 32], [59, 32], [10, 52], [32, 57], [54, 52], [21, 21], [43, 21], [21, 43], [43, 43]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.200"/>`).join('')}</g>`,
};
const SIGNS = {
  ball: '<circle cx="32" cy="28.300" r="4.100" fill="none" stroke-width="3"/><circle cx="32" cy="36.800" r="5" fill="none" stroke-width="3"/>',
  pawn: '<path stroke="none" d="M32 21.500a4.800 4.800 0 0 1 2.900 8.600c.4 4 1.900 6.200 4.100 8.100v3.300H25v-3.300c2.200-1.900 3.700-4.100 4.100-8.100A4.800 4.800 0 0 1 32 21.500z"/>',
  wave: '<path stroke="none" d="M20.500 40.500c1.200-9.800 7-16 14.200-16 5.200 0 8.500 3.300 8.500 7.100 0 2.800-1.900 4.700-4.300 4.700-2 0-3.400-1.300-3.400-3-3.200.7-3.400 5 .600 7.200z"/>',
  crown: '<path stroke="none" d="m21.500 25.500 5.700 4.700L32 22.500l4.800 7.700 5.700-4.700-2.300 15H23.800z"/>',
  star: '<path stroke="none" d="m32 20.800 3.300 7.300 8 .8-6 5.300 1.700 7.800-7-4-7 4 1.700-7.800-6-5.300 8-.8z"/>',
  bolt: '<path stroke="none" d="M34.500 20 24 34.500h6.500L28.800 44 40 29.500h-6.800z"/>',
  moon: '<path stroke="none" d="M35.500 21.500a11 11 0 1 0 7 15.300 9.300 9.300 0 0 1-7-15.300z"/>',
  heart: '<path stroke="none" d="M32 42.500c-7-5-10.800-8.800-10.800-13.200a5.700 5.700 0 0 1 10.800-2.600 5.700 5.700 0 0 1 10.800 2.600c0 4.400-3.800 8.200-10.800 13.200z"/>',
};

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** The parts of a badge, or null if it isn't one. */
export function partsOf(badge) {
  const [pattern, a, b, mark = '', ...rest] = String(badge).split('.');
  const fine = !rest.length && own(PATTERNS, pattern) && own(COLOURS, a) && (b === 'ink' || own(COLOURS, b)) && a !== b
    && (/^[\p{L}\p{N}]{0,2}$/u.test(mark) || (mark[0] === '*' && own(SYMBOLS, mark.slice(1))));
  return fine ? { pattern, a, b, mark } : null;
}
export const badgeOf = ({ pattern, a, b, mark }) => `${pattern}.${a}.${b}.${mark}`;

/** A badge for somebody who hasn't made one. pick(n) gives a whole number below n. */
export function someBadge(pick, name = '') {
  const colours = Object.keys(COLOURS), a = colours[pick(colours.length)], others = [...colours.filter((c) => c !== a), 'ink', 'ink', 'ink'];
  return badgeOf({ pattern: Object.keys(PATTERNS)[1 + pick(7)], a, b: others[pick(others.length)], mark: (/[\p{L}\p{N}]/u.exec(name)?.[0] || '').toUpperCase() });
}
/** Always the same one for the same player. */
export function badgeFor(tag, name) {
  let n = parseInt(String(tag).slice(0, 8), 16) || 7;
  return someBadge((most) => { n = (Math.imul(n, 48271) >>> 0) % 2147483647; return n % most; }, name);
}

/** The badge as an SVG. The page rounds it off with .badge { border-radius: 50% }. Its ring keeps it apart from a page of the same colour. */
export function drawBadge(badge) {
  const p = partsOf(badge) || { pattern: 'plain', a: 'cream', b: 'ink', mark: '' }, colour = (c) => (c === 'ink' ? INK : COLOURS[c]);
  const middle = !p.mark ? '' : `<circle cx="32" cy="32" r="15.500" fill="#fffaf0"/>${p.mark[0] === '*' ? `<g fill="${INK}" stroke="${INK}">${SIGNS[p.mark.slice(1)]}</g>`
    : `<text x="32" y="32" dy=".345em" text-anchor="middle" fill="${INK}" font-size="${[...p.mark].length > 1 ? 21 : 25}">${p.mark}</text>`}`;
  return `<svg class="badge" viewBox="0 0 64 64" aria-hidden="true"><path fill="${colour(p.a)}" d="M0 0h64v64H0z"/>${DRAWN[p.pattern](colour(p.b))}<circle cx="32" cy="32" r="30.700" fill="none" stroke="${INK}" stroke-width="2.600"/>${middle}</svg>`;
}
