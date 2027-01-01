// Pool Hall inside the hub. Each file hangs itself on the page, in this order.
import './js/physics.js';
import './js/rules.js';
import './js/brain.js';
import './js/clips.js';
import './js/sound.js';
import './js/render.js';
import './js/scene.js';
import { play } from './js/game.js';
import { isCode, newCode, open, random } from '../../site/friend.js';
import { connect } from '../../site/hub.js';

globalThis.Net = { open: (code, seat, id, on) => open('pool-hall', code, seat, id, on), random, isCode, newCode };

// Two sets of best scores into one: the most points at snooker, the fewest shots at everything else
function bests(a = {}, b = {}) {
  const all = { ...a, ...b };
  for (const k of Object.keys(all)) if (k in a && k in b) all[k] = (k.startsWith('snooker') ? Math.max : Math.min)(a[k], b[k]);
  return all;
}
await connect('pool', (both, here, there) => {
  const a = here['eight-ball'] || {}, b = there['eight-ball'] || {};
  both['eight-ball'] = { ...both['eight-ball'], bests: bests(a.bests, b.bests) };
  for (const k of ['helped', 'called', 'walked']) if (a[k] || b[k]) both['eight-ball'][k] = true;
});
play();
