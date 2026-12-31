import { DurableObject } from 'cloudflare:workers';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Passwords are kept only as scrypt hashes, which take real work to make so that guessing is slow. A Worker may use just
// 10 ms of processor time on the free plan and a Durable Object much more, so the work is done here.
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const work = (password, salt) => new Promise((done, fail) => { scrypt(password.normalize('NFKC'), salt, 32, COST, (e, key) => (e ? fail(e) : done(key))); });
const NOBODY = `s1$${'00'.repeat(16)}$${'00'.repeat(32)}`;

export class Keeper extends DurableObject {
  async make(password) {
    const salt = randomBytes(16);
    return `s1$${salt.toString('hex')}$${(await work(password, salt)).toString('hex')}`;
  }

  /** Takes as long when there is no such account, so that the wait gives nothing away. */
  async check(password, kept) {
    const [, salt, key] = (kept || NOBODY).split('$');
    const same = timingSafeEqual(await work(password, Buffer.from(salt, 'hex')), Buffer.from(key, 'hex'));
    return same && Boolean(kept);
  }
}
