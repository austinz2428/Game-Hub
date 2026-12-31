import test from 'node:test';
import assert from 'node:assert/strict';
import { COLOURS, PATTERNS, SYMBOLS, badgeFor, badgeOf, drawBadge, partsOf, someBadge } from '../../shared/badge.js';
import { problemWith, strengthOf } from '../../shared/password.js';

test('every badge the maker can make is accepted and drawn', () => {
  const colours = [...Object.keys(COLOURS), 'ink'], marks = ['', 'A', '7', 'É9', ...Object.keys(SYMBOLS).map((s) => `*${s}`)];
  for (const pattern of Object.keys(PATTERNS)) for (const a of Object.keys(COLOURS)) for (const b of colours) for (const mark of marks) {
    const badge = badgeOf({ pattern, a, b, mark });
    if (a === b) { assert.equal(partsOf(badge), null); continue; }
    assert.deepEqual(partsOf(badge), { pattern, a, b, mark });
    assert.match(drawBadge(badge), /^<svg class="badge".*<\/svg>$/);
  }
});

test('nothing else is accepted as a badge', () => {
  for (const bad of ['', null, undefined, 'stripe', 'stripe.amber.amber.', 'stripe.ink.amber.', 'nope.amber.ink.', 'stripe.amber.ink.ABC', 'stripe.amber.ink.<', 'stripe.amber.ink.*nope', 'stripe.amber.ink.A.B', '__proto__.amber.ink.', 'stripe.constructor.ink.', 'stripe.amber.ink.*toString', { a: 1 }]) assert.equal(partsOf(bad), null, String(bad));
  assert.match(drawBadge('stripe.amber.ink."><script>'), /^<svg class="badge"[^<]*<path/);
  assert.doesNotMatch(drawBadge('stripe.amber.ink."><script>'), /script/);
});

test('players without a badge always get the same one', () => {
  for (let i = 0; i < 500; i++) {
    const tag = (i * 7919 + 12345).toString(16).padStart(16, '0'), badge = badgeFor(tag, 'Ada');
    assert.equal(badge, badgeFor(tag, 'Ada')); assert.equal(partsOf(badge).mark, 'A');
  }
  assert.ok(partsOf(someBadge((n) => n - 1, '…')));
});

test('passwords that are easy to guess are refused', () => {
  const known = ['ada.lovelace@example.com', 'Countess'];
  for (const bad of ['', 'short', 'password123', 'Password1234', 'qwerty12345', 'aaaaaaaaaaaa', 'abababababab', 'lovelace12', 'countess123', 'GameHub1234', 'x'.repeat(129)]) { assert.ok(problemWith(bad, known), bad); assert.ok(strengthOf(bad, known) < 2, bad); }
  for (const good of ['seven green kettles', 'mV7$kd02!pQx', 'correct horse battery', 'тридцать три коровы']) { assert.equal(problemWith(good, known), '', good); assert.ok(strengthOf(good, known) >= 2, good); }
  assert.equal(strengthOf('', known), 0);
  assert.equal(strengthOf('seven Green kettles sing at 9!', known), 4);
});
