// Math that gives the same answer, to the last bit, in every browser and on the server.
//
// The language lets each browser round sin, exp and the like in its own way, and a surf ride adds up thousands of
// them. These use only operations that must be exact everywhere, so the server can replay a run and get its score.
// Coefficients are from fdlibm (Sun Microsystems, freely distributable).
const F = new Float64Array(1), U = new Uint32Array(F.buffer); // U[1] is the half with the exponent
const LN2_HI = 6.93147180369123816490e-01, LN2_LO = 1.90821492927058770002e-10, INV_LN2 = 1.44269504088896338700;
const PIO2_HI = 1.57079632673412561417, PIO2_LO = 6.07710050650619224932e-11, INV_PIO2 = 6.36619772367581382433e-01;
const PI = Math.PI;

const power2 = (k) => { U[0] = 0; U[1] = (k + 1023) << 20; return F[0]; };

export function exp(x) {
  if (x !== x) return x;
  if (x > 709.7) return Infinity;
  if (x < -745) return 0;
  const k = Math.floor(x * INV_LN2 + 0.5), hi = x - k * LN2_HI, lo = k * LN2_LO, r = hi - lo, t = r * r;
  const c = r - t * (1.66666666666666019037e-01 + t * (-2.77777777770155933842e-03 + t * (6.61375632143793436117e-05 + t * (-1.65339022054652515390e-06 + t * 4.13813679705723846039e-08))));
  const y = 1 - ((lo - (r * c) / (2 - c)) - hi);
  return k < -1000 ? y * power2(k + 1000) * power2(-1000) : y * power2(k);
}

/** For ordinary positive numbers. */
export function log(x) {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  F[0] = x;
  let k = (U[1] >>> 20) - 1023;
  U[1] = (U[1] & 0xfffff) | 0x3ff00000;
  let m = F[0];
  if (m > Math.SQRT2) { m /= 2; k++; }
  const f = m - 1, s = f / (2 + f), z = s * s, half = 0.5 * f * f;
  const R = z * (6.666666666666735130e-01 + z * (3.999999999940941908e-01 + z * (2.857142874366239149e-01 + z * (2.222219843214978396e-01 + z * (1.818357216161805012e-01 + z * (1.531383769920937332e-01 + z * 1.479819860511658591e-01))))));
  return k * LN2_HI - ((half - (s * (half + R) + k * LN2_LO)) - f);
}

/** x to the power y, for x of zero or more. */
export function pow(x, y) {
  if (y === 0) return 1;
  return x === 0 ? 0 : exp(y * log(x));
}

const sinK = (x) => { const z = x * x; return x + x * z * (-1.66666666666666324348e-01 + z * (8.33333333332248946124e-03 + z * (-1.98412698298579493134e-04 + z * (2.75573137070700676789e-06 + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10))))); };
const cosK = (x) => { const z = x * x; return 1 - z / 2 + z * z * (4.16666666666666019037e-02 + z * (-1.38888888888741095749e-03 + z * (2.48015872894767294178e-05 + z * (-2.75573143513906633035e-07 + z * (2.08757232129817482790e-09 - z * 1.13596475577881948265e-11))))); };

export function sin(x) {
  const n = Math.floor(x * INV_PIO2 + 0.5), r = (x - n * PIO2_HI) - n * PIO2_LO, q = n - 4 * Math.floor(n / 4);
  return q === 0 ? sinK(r) : q === 1 ? cosK(r) : q === 2 ? -sinK(r) : -cosK(r);
}
export function cos(x) {
  const n = Math.floor(x * INV_PIO2 + 0.5), r = (x - n * PIO2_HI) - n * PIO2_LO, q = n - 4 * Math.floor(n / 4);
  return q === 0 ? cosK(r) : q === 1 ? -sinK(r) : q === 2 ? -cosK(r) : sinK(r);
}

const AT = [3.33333333333329318027e-01, -1.99999999998764832476e-01, 1.42857142725034663711e-01, -1.11111104054623557880e-01, 9.09088713343650656196e-02, -7.69187620504482999495e-02, 6.66107313738753120669e-02, -5.83357013379057348645e-02, 4.97687799461593236017e-02, -3.65315727442169155270e-02, 1.62858201153657823623e-02];
function atan(x) { // x of zero or more
  let base = 0;
  if (x > 2.4375) { base = PI / 2; x = -1 / x; }
  else if (x > 1.1875) { base = 9.82793723247329054082e-01; x = (x - 1.5) / (1 + 1.5 * x); }
  else if (x > 0.6875) { base = PI / 4; x = (x - 1) / (1 + x); }
  else if (x > 0.4375) { base = 4.63647609000806093515e-01; x = (2 * x - 1) / (2 + x); }
  const z = x * x;
  let s = 0;
  for (let i = 10; i >= 0; i--) s = AT[i] + z * s;
  return base + (x - x * z * s);
}
export function atan2(y, x) {
  if (y === 0) return x < 0 || Object.is(x, -0) ? (Object.is(y, -0) ? -PI : PI) : y;
  if (x === 0) return y < 0 ? -PI / 2 : PI / 2;
  const a = atan(Math.abs(y / x)), b = x < 0 ? PI - a : a;
  return y < 0 ? -b : b;
}
export const acos = (x) => 2 * atan2(Math.sqrt(1 - x), Math.sqrt(1 + x));
export const hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);
