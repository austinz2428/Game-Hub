import { NATIONS, flag } from './nations.js';
// Draws kit, crest and name/number textures on canvas from the club data.
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
export const FONT = '"Saira Extra Condensed"';
export function crest(x, id, cx, cy, s) { // s = height
  if (id === 'none') return;
  x.save(); x.translate(cx, cy); x.scale(s / 100, s / 100); const shield = (a, b) => { x.beginPath(); x.moveTo(-a, -b); x.lineTo(a, -b); x.lineTo(a, b * .15); x.quadraticCurveTo(a * .92, b * .75, 0, b * 1.02); x.quadraticCurveTo(-a * .92, b * .75, -a, b * .15); x.closePath(); };
  if (NATIONS[id]) { x.fillStyle = '#0c1019'; shield(41, 49); x.fill(); x.fillStyle = '#f6f3ea'; shield(39.5, 47.5); x.fill(); shield(36, 44); x.clip(); x.translate(-36, -44); flag(x, id, 72, 90); }
  else if (id === 'rav') { x.fillStyle = '#e9b44c'; shield(41, 50); x.fill(); x.fillStyle = '#15131a'; shield(37, 46); x.fill(); x.fillStyle = '#b3122b'; shield(37, 46); x.save(); x.clip(); x.fillRect(0, -50, 60, 110); x.restore(); x.fillStyle = '#f7f1e4'; x.beginPath(); x.moveTo(-26, 4); x.bezierCurveTo(-20, -26, 6, -34, 18, -20); x.lineTo(31, -13); x.lineTo(16, -8); x.bezierCurveTo(16, 8, 4, 18, -8, 20); x.lineTo(-22, 32); x.lineTo(-16, 14); x.closePath(); x.fill(); x.fillStyle = '#15131a'; x.beginPath(); x.arc(9, -17, 3, 0, 7); x.fill(); }
  else if (id === 'mar') { x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, 49, 0, 7); x.fill(); x.fillStyle = '#1c5fd6'; x.beginPath(); x.arc(0, 0, 45, 0, 7); x.fill(); x.fillStyle = '#8dbbf5'; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(s * 6, -20); x.lineTo(s * 42, -30); x.lineTo(s * 42, -8); x.closePath(); x.fill(); } x.fillStyle = '#fff'; x.beginPath(); x.moveTo(-7, -14); x.lineTo(7, -14); x.lineTo(13, 30); x.lineTo(-13, 30); x.fill(); x.fillRect(-10, -28, 20, 12); x.beginPath(); x.moveTo(-11, -28); x.lineTo(0, -38); x.lineTo(11, -28); x.fill(); x.fillStyle = '#1c5fd6'; x.fillRect(-9, -4, 18, 7); x.fillRect(-11, 12, 22, 7); }
  else if (id === 'tid') { x.fillStyle = '#0d1b30'; shield(41, 48); x.fill(); x.fillStyle = '#f0b91c'; shield(36, 43); x.fill(); x.strokeStyle = '#0d1b30'; x.lineWidth = 8; for (let k = 0; k < 3; k++) { x.beginPath(); for (let i = -40; i <= 40; i += 4) x.lineTo(i, -2 + k * 15 + Math.sin(i * .2) * 4); x.save(); shield(36, 43); x.restore(); x.stroke(); } x.fillStyle = '#0d1b30'; x.beginPath(); x.arc(0, -24, 9, 0, 7); x.fill(); }
  else { x.fillStyle = '#f4f4ef'; x.beginPath(); for (let i = 0; i < 6; i++) x.lineTo(Math.sin(i * 1.0472) * 50, -Math.cos(i * 1.0472) * 50); x.fill(); x.fillStyle = '#0f7a4a'; x.beginPath(); for (let i = 0; i < 6; i++) x.lineTo(Math.sin(i * 1.0472) * 45, -Math.cos(i * 1.0472) * 45); x.fill(); x.fillStyle = '#f4f4ef'; for (const [px, k] of [[0, 1], [-19, .7], [19, .7]]) for (let j = 0; j < 3; j++) { x.beginPath(); x.moveTo(px, -34 * k + j * 15 * k); x.lineTo(px + (8 + j * 5) * k, -14 * k + j * 15 * k); x.lineTo(px - (8 + j * 5) * k, -14 * k + j * 15 * k); x.fill(); } x.fillRect(-3, 20, 6, 12); }
  x.restore();
}
export function crestURL(id) { const [c, x] = cv(160, 160); crest(x, id, 80, 80, 150); return c.toDataURL(); }
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))); return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`; };
/** 2048² atlas. top half: shirt front | back, bottom: shorts front | back (70%), socks (30%) */
export function kitCanvas(team, k, long) {
  const S = 2048, [c, x] = cv(S, S), H = S / 2, F = 1024; const px = m => (m / .6 + 1) / 2 * F, py = y => H - (y - .88) / .74 * H; // metres → px on a shirt half
  const half = back => {
    x.save(); x.translate(back ? F : 0, 0); x.beginPath(); x.rect(0, 0, F, H); x.clip(); x.fillStyle = k.shirt; x.fillRect(0, 0, F, H);
    if (k.style === 'shadow') { x.fillStyle = shade(k.shirt, -.10); for (let i = -12; i < 30; i++) { x.beginPath(); x.moveTo(i * 62, 0); x.lineTo(i * 62 + 26, 0); x.lineTo(i * 62 + 26 - 260, H); x.lineTo(i * 62 - 260, H); x.fill(); } }
    if (k.style === 'stripes') { x.fillStyle = k.trim; for (let i = -6; i <= 6; i++) x.fillRect(px(i * .105) - 20, 0, 40, H); }
    if (k.style === 'halves') { x.fillStyle = shade(k.shirt, -.32); x.fillRect(back ? 0 : F / 2, 0, F / 2, H); }
    if (k.style === 'sash') { x.fillStyle = k.trim; x.beginPath(); const m = back ? -1 : 1, X = v => F / 2 + v * m; x.moveTo(X(-230), 0); x.lineTo(X(-90), 0); x.lineTo(X(240), H); x.lineTo(X(100), H); x.fill(); }
    if (k.style === 'hoopfade') { for (let i = 0; i < 9; i++) { x.globalAlpha = .10 + i * .055; x.fillStyle = k.accent; x.fillRect(0, py(1.22 - i * .034), F, 15); } x.globalAlpha = 1; }
    if (k.style === 'checks') { const q = .086; x.fillStyle = k.trim; for (let i = -5; i < 5; i++) for (let j = 0; j < 10; j++) if ((i + j) & 1) x.fillRect(px(i * q), py(1.62 - j * q), px(q) - px(0) + 1, py(0) - py(q) + 1); if (back) { x.fillStyle = k.shirt; x.fillRect(px(-.15), py(1.475), px(.15) - px(-.15), py(1.05) - py(1.475)); } }
    // side panels, cuffs, hem, collar
    for (const s of [-1, 1]) { x.fillStyle = k.trim; x.beginPath(); x.moveTo(px(s * .172), H); x.lineTo(px(s * .180), py(1.30)); x.lineTo(px(s * .30), py(1.28)); x.lineTo(px(s * .30), H); x.fill(); x.strokeStyle = k.accent; x.lineWidth = 5; x.beginPath(); x.moveTo(px(s * .168), H); x.lineTo(px(s * .176), py(1.30)); x.stroke(); }
    x.fillStyle = k.trim; x.beginPath(); x.ellipse(F / 2, py(1.535), 78, back ? 30 : 62, 0, 0, 7); x.fill(); x.fillStyle = shade(k.trim, .06); x.beginPath(); x.ellipse(F / 2, py(1.545), 62, back ? 20 : 48, 0, 0, 7); x.fill(); x.fillStyle = k.trim; x.fillRect(0, py(.895), F, 20);
    if (!long) for (const s of [-1, 1]) { x.save(); x.translate(px(s * .293), py(1.315)); x.rotate(s * -.86); x.fillStyle = k.trim; x.fillRect(-90, -9, 180, 60); x.fillStyle = k.accent; x.fillRect(-90, -15, 180, 6); x.restore(); }
    if (!back) { x.fillStyle = k.num; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 74px ${FONT}, Arial Narrow, sans-serif`; x.letterSpacing = '3px'; if (k.style === 'stripes' && team.sponsor) { x.fillStyle = k.shirt; x.fillRect(F / 2 - 120, py(1.285) - 38, 240, 76); x.fillStyle = k.num; } let fs = 74; while (x.measureText(team.sponsor).width > 228) x.font = `700 ${fs -= 2}px ${FONT}, Arial Narrow, sans-serif`; x.fillText(team.sponsor, F / 2, py(1.285)); x.letterSpacing = '0px'; crest(x, team.id, px(.085), py(1.41), 76); x.fillStyle = k.num; x.beginPath(); x.moveTo(px(-.10), py(1.425)); x.lineTo(px(-.078), py(1.40)); x.lineTo(px(-.066), py(1.425)); x.lineTo(px(-.083), py(1.412)); x.fill(); }
    x.restore();
  };
  half(false); half(true);
  const SW = S * .7, hw = SW / 2; for (let b = 0; b < 2; b++) { x.save(); x.beginPath(); x.rect(b * hw, H, hw, H); x.clip(); x.fillStyle = k.shorts; x.fillRect(b * hw, H, hw, H); x.fillStyle = k.trim === k.shorts ? k.shirt : k.trim; for (const s of [-1, 1]) { const e = b * hw + hw / 2 + s * hw * .42; x.fillRect(e - 26, H, 52, H); } x.fillStyle = k.accent; for (const s of [-1, 1]) x.fillRect(b * hw + hw / 2 + s * hw * .42 - s * 30 - 3, H, 6, H); x.restore(); }
  crest(x, team.id, hw * .30, S - 215, 70);
  x.fillStyle = k.socks; x.fillRect(SW, H, S - SW, H); const top = S - H * (.02 + .46 * (.475 / .52)) * 1; x.fillStyle = k.trim; x.fillRect(SW, S - .46 * 2 * H * .93, S - SW, 46); x.fillStyle = k.accent; x.fillRect(SW, S - .46 * 2 * H * .93 + 56, S - SW, 10); x.fillStyle = k.socks === k.trim ? k.accent : k.trim; x.fillRect(SW, S - 210, S - SW, 14);
  return c;
}
/** name + number decals, 4×4 cells of 256 */
export function decalCanvas(team, k, gk) {
  const [c, x] = cv(1024, 1024); x.textAlign = 'center'; team.players.forEach((p, i) => { const col = p.pos === 'GK' ? gk.num : k.num, X = (i % 4) * 256, Y = (i >> 2) * 256; x.save(); x.beginPath(); x.rect(X, Y, 256, 256); x.clip(); x.fillStyle = col; const n = p.name.toUpperCase(); let fs = 50; x.font = `700 ${fs}px ${FONT}, Arial Narrow, sans-serif`; x.letterSpacing = '4px'; while (x.measureText(n).width > 236) { fs -= 2; x.font = `700 ${fs}px ${FONT}, Arial Narrow, sans-serif`; } x.fillText(n, X + 128, Y + 48); x.letterSpacing = '0px'; x.font = `800 214px ${FONT}, Arial Narrow, sans-serif`; x.fillText(String(p.num), X + 128, Y + 232); x.restore(); }); return c;
}
