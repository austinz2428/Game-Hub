// How good a password is. The page shows it while you type, and the server refuses the same ones.
export const SHORTEST = 10, LONGEST = 128;

const COMMON = ['password', 'passwort', 'qwerty', 'qwertz', 'azerty', 'letmein', 'welcome', 'iloveyou', 'admin', 'abc123', 'monkey', 'dragon', 'football', 'baseball', 'sunshine', 'princess', 'superman', 'trustno1', 'gamehub', 'game hub', 'poolhall', 'overhead', '12345', '54321', 'asdfgh', 'zxcvb', '1q2w3e'];

/** Why a password can't be used, or '' if it can. known: things about the player that others may know. */
export function problemWith(password, known = []) {
  const p = String(password ?? '');
  if ([...p].length < SHORTEST) return `Use at least ${SHORTEST} characters.`;
  if (p.length > LONGEST) return `Use at most ${LONGEST} characters.`;
  const plain = p.toLowerCase();
  let left = plain;
  for (const word of [...known.flatMap((k) => String(k || '').toLowerCase().split(/[@.\s]+/)).filter((k) => k.length > 3), ...COMMON]) left = left.split(word).join('');
  if (left.length < 5) return plain.length === left.length ? 'Use at least 10 characters.' : 'That’s too easy to guess. Add a few words that have nothing to do with you.';
  if (new Set(plain).size < 5) return 'That repeats too much. Mix in other letters.';
  return '';
}

/** 0 to 4, for the meter. */
export function strengthOf(password, known) {
  const p = String(password ?? '');
  if (!p) return 0;
  if (problemWith(p, known)) return 1;
  const kinds = [/\p{Ll}/u, /\p{Lu}/u, /\d/, /[^\p{L}\d]/u].filter((k) => k.test(p)).length, size = p.length + kinds * 2 + Math.min(6, new Set(p).size / 2);
  return size >= 28 ? 4 : size >= 21 ? 3 : 2;
}
