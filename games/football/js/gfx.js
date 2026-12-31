// Renderer, lights and the broadcast-camera post chain (bloom, depth of field, grade).
import * as THREE from 'three-r188';
import { Mesh, OrthographicCamera, BufferGeometry, Float32BufferAttribute, RawShaderMaterial, DirectionalLight, HemisphereLight, Scene, MeshBasicMaterial, Sphere } from 'three-r188';
const VS = `precision highp float; in vec2 position; out vec2 uv; void main(){ uv = position*.5+.5; gl_Position = vec4(position,0.,1.); }`;
const pass = (fs, u, defines = {}) => new RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: 'precision highp float; in vec2 uv; out vec4 o;\n' + fs, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, blending: THREE.NoBlending, defines });
export const QUALITY = { low: { px: .8, msaa: 0, shadow: 1024, crowd: .55, grass: 0, second: false }, medium: { px: 1, msaa: 4, shadow: 2048, crowd: .85, grass: 70000, second: true }, high: { px: 1.5, msaa: 4, shadow: 4096, crowd: 1, grass: 150000, second: true } };

export class Gfx {
  constructor(canvas, quality) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); r.info.autoReset = false;
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new Scene(); this.cam = new THREE.PerspectiveCamera(28, 1, .3, 420); this.focus = new THREE.Vector3(); this.dof = 0; this.dofDist = 10; this.shadowR = 46; this.fade = 0; this.time = 0;
    this.q = { ...QUALITY[quality] }; this.scale = 1; const s = this.scene;
    const key = this.key = new DirectionalLight('#fff4e2', 3.1); this.keyDir = new THREE.Vector3(.52, 1.0, .42).normalize(); const f2 = this.f2 = new DirectionalLight('#dfeaff', 1.5); this.f2Dir = new THREE.Vector3(-.62, 1.0, -.30).normalize();
    for (const [l, on] of [[key, true], [f2, this.q.second]]) { l.castShadow = on; l.shadow.mapSize.set(this.q.shadow, this.q.shadow); l.shadow.bias = -.0004; l.shadow.normalBias = .02; l.shadow.radius = 2.2; s.add(l, l.target); } key.shadow.intensity = .92; f2.shadow.intensity = .8;
    s.add(this.hemi = new HemisphereLight('#aebfd8', '#4b6a35', .55)); this.env();
    const g = this.fsq = new Mesh(new BufferGeometry()); g.geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 3, -1, -1, 3], 2)); g.geometry.boundingSphere = new Sphere(new THREE.Vector3(), 9); g.frustumCulled = false; this.pcam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mDown = pass(`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 d){ vec3 c = texture(t, uv + d*px).rgb; if (first>.5) { float l = max(c.r,max(c.g,c.b)); c *= smoothstep(1.05,2.6,l); c = min(c, vec3(9.)); } return c; }
      void main(){ vec3 c = s(vec2(0.))*4. + s(vec2(-1.))+s(vec2(1.))+s(vec2(-1.,1.))+s(vec2(1.,-1.)); o = vec4(c/8.,1.); }`, { t: null, px: new THREE.Vector2(), first: 0 });
    this.mUp = pass(`uniform sampler2D t, t2; uniform vec2 px; void main(){ vec3 c = texture(t,uv+px*vec2(-1.,0.)).rgb+texture(t,uv+px*vec2(1.,0.)).rgb+texture(t,uv+px*vec2(0.,1.)).rgb+texture(t,uv+px*vec2(0.,-1.)).rgb; c += 2.*(texture(t,uv+px*.5).rgb+texture(t,uv-px*.5).rgb+texture(t,uv+px*vec2(.5,-.5)).rgb+texture(t,uv+px*vec2(-.5,.5)).rgb); o = vec4(c/12.*.85 + texture(t2,uv).rgb*.6,1.); }`, { t: null, t2: null, px: new THREE.Vector2() });
    this.mDof = pass(`uniform sampler2D t, d; uniform vec2 px; uniform float near, far, fd, amt; 
      float lin(vec2 p){ float z = texture(d,p).r; return near*far/(far - z*(far-near)); }
      float coc(float z){ return clamp((1. - fd/z) * amt, -amt*.55, amt); }
      void main(){ float z0 = lin(uv), c0 = coc(z0); vec3 acc = texture(t,uv).rgb; float w = 1.; float a = fract(52.98*fract(dot(gl_FragCoord.xy, vec2(.0671,.00583))))*6.283; const int N = 40; float R = amt;
        for (int i=0;i<N;i++){ float r = sqrt((float(i)+.5)/float(N)), th = a + float(i)*2.39996; vec2 q = uv + vec2(cos(th),sin(th))*r*R*px; float z = lin(q), c = coc(z); float m = z > z0 ? min(abs(c), abs(c0)*1.6) : abs(c); float k = smoothstep(r*R - 1.5, r*R + .5, m); vec3 s = min(texture(t,q).rgb, vec3(6.)); k *= 1. + .35*dot(s,vec3(.33)); acc += s*k; w += k; }
        o = vec4(acc/w, 1.); }`, { t: null, d: null, px: new THREE.Vector2(), near: .3, far: 420, fd: 10, amt: 0 });
    this.mOut = pass(`uniform sampler2D t, b; uniform vec2 px; uniform float fade, time, sat, sharp; 
      vec3 aces(vec3 x){ mat3 a = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), c = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x = a*x; x = (x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(c*x,0.,1.); }
      void main(){ vec3 c = texture(t,uv).rgb; vec3 n = texture(t,uv+vec2(px.x,0.)).rgb+texture(t,uv-vec2(px.x,0.)).rgb+texture(t,uv+vec2(0.,px.y)).rgb+texture(t,uv-vec2(0.,px.y)).rgb; vec3 h = c - n*.25; c = max(c + clamp(h*sharp, -.12, .12), 0.);
        c += texture(b,uv).rgb*.16; vec2 v = uv-.5; c *= 1. - dot(v,v)*.42; c = aces(c*1.02); float l = dot(c, vec3(.2126,.7152,.0722)); c = mix(vec3(l), c, sat); c = pow(c, vec3(.97,1.,1.015));
        c = mix(12.92*c, 1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055, step(.0031308,c)); float g = fract(sin(dot(gl_FragCoord.xy+time*61.,vec2(12.9898,78.233)))*43758.5453); c += (g-.5)*.014; o = vec4(c*(1.-fade),1.); }`, { t: null, b: null, px: new THREE.Vector2(), fade: 0, time: 0, sat: 1.08, sharp: .35 });
    this.resize();
  }
  env() { // stadium-like reflections: dark bowl, green floor, bright floodlight panels
    const s = new Scene(), G = THREE.BoxGeometry; const box = (w, h, d, x, y, z, c, k = 1) => { const m = new Mesh(new G(w, h, d), new MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
    box(90, 40, 90, 0, 18, 0, '#1a2130', .55); box(88, .5, 88, 0, -1, 0, '#3c6b24', .55); for (const [x, z] of [[-34, -28], [34, -28], [-34, 28], [34, 28], [0, -38], [0, 38]]) box(15, 3.5, 15, x, 32, z, '#fff3df', 11); box(88, 9, 1, 0, 6, -43, '#5b4648', .7); box(88, 9, 1, 0, 6, 43, '#5b4648', .7);
    const p = new THREE.PMREMGenerator(this.r); this.scene.environment = p.fromScene(s, .03).texture; this.scene.environmentIntensity = .55; p.dispose();
  }
  setQuality(name) { this.q = { ...QUALITY[name] }; for (const l of [this.key, this.f2]) { l.shadow.mapSize.set(this.q.shadow, this.q.shadow); l.shadow.map?.dispose(); l.shadow.map = null; } this.f2.castShadow = this.q.second; this.resize(); }
  resize() {
    const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, this.q.px) * this.scale; this.r.setPixelRatio(pr); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    const W = this.W = Math.max(2, Math.floor(w * pr)), H = this.H = Math.max(2, Math.floor(h * pr)); for (const t of [this.rt, this.rtD, ...(this.bl || [])]) t?.dispose(); const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(W, H, { ...o, depthBuffer: true, samples: this.q.msaa }); this.rt.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); this.rtD = new THREE.WebGLRenderTarget(W, H, o); this.bl = []; let bw = W, bh = H; for (let i = 0; i < 5; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); this.bl.push(new THREE.WebGLRenderTarget(bw, bh, o)); if (i < 4) this.bl.push(new THREE.WebGLRenderTarget(bw, bh, o)); }
  }
  quad(m, target) { this.fsq.material = m; this.r.setRenderTarget(target); this.r.render(this.fsq, this.pcam); }
  aim(l, dir, R) { const t = this.focus, d = 90, step = 2 * R / this.q.shadow; const x = Math.round(t.x / step) * step, z = Math.round(t.z / step) * step; l.target.position.set(x, 0, z); l.position.set(x + dir.x * d, dir.y * d, z + dir.z * d); const c = l.shadow.camera; if (c.right !== R) { c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = 20; c.far = 160; c.updateProjectionMatrix(); } l.updateMatrixWorld(); l.target.updateMatrixWorld(); }
  render(dt) {
    this.time += dt; const r = this.r; r.info.reset(); this.aim(this.key, this.keyDir, this.shadowR); this.aim(this.f2, this.f2Dir, this.shadowR); r.setRenderTarget(this.rt); r.render(this.scene, this.cam);
    let src = this.rt; if (this.dof > .05) { const u = this.mDof.uniforms; u.t.value = this.rt.texture; u.d.value = this.rt.depthTexture; u.px.value.set(1 / this.W, 1 / this.H); u.near.value = this.cam.near; u.far.value = this.cam.far; u.fd.value = this.dofDist; u.amt.value = this.dof * this.H / 720; this.quad(this.mDof, this.rtD); src = this.rtD; }
    const d = this.mDown.uniforms; let t = src; const B = this.bl; for (let i = 0; i < 5; i++) { d.t.value = t.texture; d.px.value.set(1 / t.width, 1 / t.height); d.first.value = i ? 0 : 1; const tg = i < 4 ? B[i * 2] : B[8]; this.quad(this.mDown, tg); t = tg; }
    const u = this.mUp.uniforms; let up = B[8]; for (let i = 3; i >= 0; i--) { u.t.value = up.texture; u.t2.value = B[i * 2].texture; u.px.value.set(1 / up.width, 1 / up.height); this.quad(this.mUp, B[i * 2 + 1]); up = B[i * 2 + 1]; }
    const o = this.mOut.uniforms; o.t.value = src.texture; o.b.value = up.texture; o.px.value.set(1 / this.W, 1 / this.H); o.fade.value = this.fade; o.time.value = this.time % 10; o.sharp.value = this.dof > .05 ? .1 : .38; this.quad(this.mOut, null);
  }
}
export const loadTex = (src, o = {}) => new Promise((ok, no) => { const i = new Image(); i.onload = () => { const t = new THREE.Texture(i); t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.wrapS = t.wrapT = o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = o.aniso ?? 4; t.needsUpdate = true; ok(t); }; let tries = 0; i.onerror = () => { if (++tries < 4) setTimeout(() => { i.src = src + '?' + tries; }, 250 * tries); else no(Error(`Could not load ${src}. Check that the game's server is still running, then try again.`)); }; i.src = src; });
