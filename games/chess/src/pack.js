// Reads the packed models in models/. A third header value marks byte-sized normals and weights.
import * as THREE from 'three';
export async function readPack(url) {
  const buf = await (await fetch(url)).arrayBuffer(), n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n;
  const get = (h, T) => new T(buf, base + h[0], h[1]);
  for (const m of head.meshes) {
    const g = m.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(get(m.pos, Float32Array), 3)); g.setAttribute('normal', m.nrm[2] ? new THREE.BufferAttribute(get(m.nrm, Int8Array), 3, true) : new THREE.BufferAttribute(get(m.nrm, Float32Array), 3)); if (m.uv) g.setAttribute('uv', new THREE.BufferAttribute(get(m.uv, Float32Array), 2));
    if (m.col) g.setAttribute('color', new THREE.BufferAttribute(get(m.col, Uint8Array), 3, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(get(m.ji, Uint8Array), 4)); g.setAttribute('skinWeight', m.jw[2] ? new THREE.BufferAttribute(get(m.jw, Uint8Array), 4, true) : new THREE.BufferAttribute(get(m.jw, Float32Array), 4)); g.setIndex(new THREE.BufferAttribute(get(m.ix, Uint16Array), 1));
  }
  return head;
}
export function texture(url, srgb = true) {
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => { const t = new THREE.Texture(i); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; ok(t); }; i.onerror = no; i.src = url; });
}
