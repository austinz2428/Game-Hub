// Rides by itself through the same keys a player has. Used behind the menu and by the tests.
import { clamp } from './gl.js';
export class Pilot {
  constructor(style = 'mixed') { this.style = style; this.k = 0; this.t = 0; }
  input(s, dt) {
    const o = { steer: 0, up: false, down: false, space: false, jump: false, release: false }, w = s.w, d = s.dir; if (s.mode === 'wait' || s.mode === 'paddle') { o.up = s.P[0] < 4.6 * w.H; if (s.ready && s.V[0] > -w.c * .28) o.jump = true; return o; } if (s.mode !== 'ride') return o; const sg = s.P[2] - w.zb, L = w.Ls, yn = s.yn ?? .3; this.t += dt; if (s.rideT < 1.6) return o; const ca = Math.cos(s.th);
    if (this.style === 'trim') { o.up = sg < L * .55; o.down = sg > L * 1.4; return o; }
    if (this.style === 'tube') { o.down = sg > -.4 * w.Lf; o.up = sg < -w.Lf * 1.15; return o; }
    // up to the lip, turn hard, back down, bottom turn
    if (this.k === 0) { if (yn < .1 || this.t > 2.2) { this.k = 1; this.t = 0; } if (sg > L * 1.15) { this.k = 3; this.t = 0; } } else if (this.k === 1) { if (s.th < 48 * Math.PI / 180) o.steer = d; if (yn > .56 || this.t > 2.3) { this.k = 2; this.t = 0; this.n = (this.n || 0) + 1; this.fly = this.n % 4 === 2; } } else if (this.k === 2) { o.steer = -d; if (s.th < -80 * Math.PI / 180 || this.t > 1.8) { this.k = 0; this.t = 0; } }
    else { if (this.t < 1.35) o.steer = -d; else if (this.t < 2.9 && s.th < -48 * Math.PI / 180) o.steer = d; else { this.k = 0; this.t = 0; } }
    if (sg < L * .28 && this.k !== 3) { o.up = true; if (sg < 0) { o.steer = 0; this.k = 0; this.t = 0; } } if (this.k === 1 && this.fly) { o.space = yn > .2; } return o;
  }
}
