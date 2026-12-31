// What someone did during a ride, packed small: for every step its length, how far they steered and what they held.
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
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
  }
}

const held = (steer, keys) => ({ steer, ...Object.fromEntries(KEYS.map((k, i) => [k, Boolean(keys & (1 << i))])) });

/** The steps of a packed ride: [length, input] pairs. */
export function* steps(packed) {
  const bytes = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0)), n = bytes.length / 9;
  if (!Number.isInteger(n)) throw new Error('Cut short');
  const dt = new Float32Array(bytes.buffer, 0, n), steer = new Float32Array(bytes.buffer, n * 4, n);
  for (let i = 0; i < n; i++) yield [dt[i], held(steer[i], bytes[n * 8 + i])];
}
