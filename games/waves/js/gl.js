// Small WebGL2 layer: vectors, matrices, programs, textures, targets.
import * as X from '../../../shared/fix.js';
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const V = {
  add: (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: a => X.hypot(a[0], a[1], a[2]), cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: a => { const l = X.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix: (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)],
  rot: (v, k, a) => { const c = X.cos(a), s = X.sin(a), d = V.dot(k, v) * (1 - c), x = V.cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; }
};
export const M = {
  mul(a, b, o = new Float32Array(16)) { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); },
  ortho(s, n, f) { return new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]); },
  look(e, t, up) { const z = V.norm(V.sub(e, t)), x = V.norm(V.cross(up, z)), y = V.cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, e), -V.dot(y, e), -V.dot(z, e), 1]); },
  basis(x, y, z, p, s = 1) { return new Float32Array([x[0] * s, x[1] * s, x[2] * s, 0, y[0] * s, y[1] * s, y[2] * s, 0, z[0] * s, z[1] * s, z[2] * s, 0, p[0], p[1], p[2], 1]); }
};
export let gl;
export function init(canvas) {
  gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) return null;
  gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); gl.aniso = gl.getExtension('EXT_texture_filter_anisotropic'); return gl;
}
export function program(vs, fs, name = '') {
  const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;\n' + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(name + ' ' + gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
  ['aPos', 'aNor', 'aUv', 'aJi', 'aJw', 'aA', 'aB'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(name + ' ' + gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); let unit = 0; gl.useProgram(p);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), l = gl.getUniformLocation(p, a.name), k = a.name.replace('[0]', ''); u[k] = { l, t: a.type, s: a.size }; if (a.type === gl.SAMPLER_2D || a.type === gl.SAMPLER_2D_SHADOW) { u[k].unit = unit; gl.uniform1i(l, unit++); } }
  return { p, use(...sets) { gl.useProgram(p); for (const s of sets) this.set(s); return this; }, set(o) { for (const k in o) { const q = u[k], v = o[k]; if (!q) continue; switch (q.t) { case gl.FLOAT: q.s > 1 ? gl.uniform1fv(q.l, v) : gl.uniform1f(q.l, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(q.l, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(q.l, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(q.l, v); break; case gl.FLOAT_MAT4: gl.uniformMatrix4fv(q.l, false, v); break; case gl.INT: gl.uniform1i(q.l, v); break; default: gl.activeTexture(gl.TEXTURE0 + q.unit); gl.bindTexture(gl.TEXTURE_2D, v); } } } };
}
const LOC = { pos: 0, nor: 1, uv: 2, ji: 3, jw: 4, a: 5, b: 6 };
/** attrs: { pos: [typedArray, size, normalized?, integer?] }, idx: typed array */
export function mesh(attrs, idx, dyn) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const bufs = {};
  for (const k in attrs) { const [d, n, norm, int] = attrs[k], b = bufs[k] = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); const T = d instanceof Float32Array ? gl.FLOAT : d instanceof Int8Array ? gl.BYTE : gl.UNSIGNED_BYTE; gl.enableVertexAttribArray(LOC[k]); int ? gl.vertexAttribIPointer(LOC[k], n, T, 0, 0) : gl.vertexAttribPointer(LOC[k], n, T, !!norm, 0, 0); }
  let it = 0; if (idx) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); it = idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; } gl.bindVertexArray(null);
  return { vao, bufs, n: idx ? idx.length : 0, draw() { gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, this.n, it, 0); } };
}
export function tex(w, h, ifmt, fmt, type, data, o = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data); const f = o.near ? gl.NEAREST : gl.LINEAR, c = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, c); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, c); return t;
}
export function mips(t, an = 8) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); if (gl.aniso) gl.texParameterf(gl.TEXTURE_2D, gl.aniso.TEXTURE_MAX_ANISOTROPY_EXT, an); return t; }
export async function image(url) {
  const r = await fetch(url); if (!r.ok) throw Error(`Could not load ${url}`); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); return mips(t);
}
export function fbo(color, depth) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0); if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); return f; }
export const TRI = 'out vec2 uv; void main(){ uv = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(uv*2.-1., 1., 1.); }';
let empty; export function fullscreen() { empty ||= gl.createVertexArray(); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }
