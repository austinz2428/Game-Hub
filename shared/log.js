// What someone did during a ride, packed small: for every step its length, how far they steered and what they held.
const pack = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
const unpack = (packed) => Uint8Array.from(atob(packed), (c) => c.charCodeAt(0));

const KEYS = ['up', 'down', 'space', 'jump', 'release'];

export class RideLog {
  constructor() { this.dt = []; this.steer = []; this.keys = []; }

  /** Rounds a step to what the log can hold and remembers it. The ride has to use what comes back. */
  step(dt, input) {
    const steer = Math.fround(input.steer || 0), d = Math.fround(dt);
    const keys = KEYS.reduce((n, k, i) => n | (input[k] ? 1 << i : 0), 0);
    this.dt.push(d); this.steer.push(steer); this.keys.push(keys);
    return [d, held(steer, keys)];
  }

  toString() {
    const n = this.dt.length, bytes = new Uint8Array(n * 9);
    bytes.set(new Uint8Array(Float32Array.from(this.dt).buffer), 0);
    bytes.set(new Uint8Array(Float32Array.from(this.steer).buffer), n * 4);
    bytes.set(this.keys, n * 8);
    return pack(bytes);
  }
}

const held = (steer, keys) => ({ steer, ...Object.fromEntries(KEYS.map((k, i) => [k, Boolean(keys & (1 << i))])) });

/** The steps of a packed ride: [length, input] pairs. */
export function* steps(packed) {
  const bytes = unpack(packed), n = bytes.length / 9;
  if (!Number.isInteger(n)) throw new Error('Cut short');
  const dt = new Float32Array(bytes.buffer, 0, n), steer = new Float32Array(bytes.buffer, n * 4, n);
  for (let i = 0; i < n; i++) yield [dt[i], held(steer[i], bytes[n * 8 + i])];
}

// What someone did during a football match: where the stick was and which buttons were down, for every step of play.
// Steps that are the same are kept once, with how many there were.
const HELD = ['shoot', 'finesse', 'lob', 'rush', 'jockey', 'help'], HITS = ['pass', 'shoot', 'switch', 'slide', 'through', 'lob', 'onetwo', 'finesse', 'skill'];
const FULL = 32767; // a stick pushed all the way

export class MatchLog {
  constructor() { this.runs = []; }

  /** Rounds a step to what the log can hold and remembers it. The match has to use what comes back. */
  step(input) {
    const [a, b, keys] = small(input);
    this.add(a, b, keys);
    return played(a, b, keys);
  }
  add(a, b, keys) {
    const R = this.runs, n = R.length;
    if (n && R[n - 3] === a && R[n - 2] === b && R[n - 1] === keys && R[n - 4] < FULL) R[n - 4]++; else R.push(1, a, b, keys);
  }

  toString() { return pack(new Uint8Array(Int16Array.from(this.runs).buffer)); }
}

/** A step as three whole numbers: the stick to either side and along, and the buttons. */
export const small = ({ x, z, sprint, held = {}, hit = {} }) => [
  Math.round(x * FULL), Math.round(z * FULL),
  [sprint, ...HELD.map((k) => held[k]), ...HITS.map((k) => hit[k])].reduce((sum, on, i) => sum | (on ? 1 << i : 0), 0),
];
/** Whether three numbers can be a step at all. */
export const isStep = (a, b, keys) => [a, b, keys].every(Number.isInteger) && Math.hypot(a, b) <= FULL + 2 && keys >= 0 && keys < 1 << (1 + HELD.length + HITS.length);
/** The steps of a packed match as small numbers, one after another in one long list. */
export function unfold(packed) {
  const runs = new Int16Array(unpack(packed).buffer), all = [];
  if (runs.length % 4) throw new Error('Cut short');
  for (let i = 0; i < runs.length; i += 4) for (let n = runs[i]; n > 0; n--) all.push(runs[i + 1], runs[i + 2], runs[i + 3] & 0xffff);
  return all;
}

/** What small() made, as the match wants it. */
export const played = (a, b, keys) => {
  const on = (i) => Boolean(keys & (1 << i));
  return { x: a / FULL, z: b / FULL, sprint: on(0), held: Object.fromEntries(HELD.map((k, i) => [k, on(1 + i)])), hit: Object.fromEntries(HITS.map((k, i) => [k, on(1 + HELD.length + i)])) };
};

/** The steps of a packed match, one after another. */
export function* plays(packed) {
  const runs = new Int16Array(unpack(packed).buffer);
  if (runs.length % 4) throw new Error('Cut short');
  for (let i = 0; i < runs.length; i += 4) {
    if (runs[i] < 1) throw new Error('Cut short');
    const step = played(runs[i + 1], runs[i + 2], runs[i + 3]);
    for (let n = runs[i]; n > 0; n--) yield step;
  }
}
