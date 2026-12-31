// Where the ball is while someone throws it, shared by the match (which moves the ball) and the player animation (which puts the hands on it).
/** keys: time in the throw (s), then left, up and forward of the feet for a player 1.8 m tall (m). `bowl` and `roll` are the goalkeeper's overarm and underarm throws */
export const BALL = {
  throwin: [[0, 0, 1.93, .06], [.15, 0, 1.93, .0], [.38, 0, 1.76, -.34], [.55, 0, 1.96, -.08], [.68, 0, 2.0, .36], [.86, 0, 1.55, .72], [1.1, 0, 1.12, .5], [1.4, 0, .9, .2]],
  bowl: [[0, 0, 1.2, .38], [.1, -.4, 1.05, .3], [.2, -.38, 1.3, -.68], [.3, -.45, 1.48, -.66], [.41, -.52, 1.86, -.24], [.52, -.36, 1.86, .44], [1.1, -.36, 1.86, .44]],
  roll: [[0, 0, 1.2, .38], [.1, -.3, .92, .42], [.2, -.36, .86, -.32], [.3, -.35, .85, -.4], [.4, -.32, .48, .14], [.5, -.27, .32, .5], [1.1, -.27, .32, .5]] };
export function ballAt(kind, t) { const K = BALL[kind]; let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], u = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))), w = u * u * (3 - 2 * u); return [1, 2, 3].map(j => a[j] + (b[j] - a[j]) * w); }
