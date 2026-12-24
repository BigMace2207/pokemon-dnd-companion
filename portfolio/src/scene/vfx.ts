import * as THREE from "three";
import { NOISE } from "./materials";

/* Everything small that floats: fireflies, moths, smoke, steam, sparks, dust, notes. One pool, one draw call. It is drawn over the fog, so
   it hides itself behind the scene by reading the depth picture, and fades where it touches something. */
export const KIND = { dot: 0, puff: 1, note: 2, notes: 3, moth: 4, leaf: 5 } as const;
export type Speck = { kind?: number; at: THREE.Vector3; v?: THREE.Vector3; life: number; size: number; grow?: number; color: THREE.Color; alpha?: number; solid?: number; fall?: number; drag?: number; sway?: number; spin?: number; fadeIn?: number };
type Live = Required<Omit<Speck, "at" | "v">> & { at: THREE.Vector3; v: THREE.Vector3; age: number; seed: number };
/** What the scene is doing, for the things that only happen sometimes. */
export type Air = { outside: boolean; view: string; stove: number; lid: number; playing: boolean; orbs: THREE.Vector3[]; lamp: THREE.Vector3; cam: THREE.PerspectiveCamera };
const R = Math.random, between = (a: number, b: number) => a + (b - a) * R(), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), hue = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k);
const GOLD = hue("#ffb04c", 2.8), EMBER = hue("#ff7a2a", 6), GLOW = hue("#d8f27a", 5), WARM = hue("#ffc98a", 1), SMOKE = hue("#8fabb0", .42), STEAM = hue("#a89a88", .55), NOTE = hue("#ffdca0", 1.5), DROP = hue("#a9cdd2", .8), MOTH = hue("#cfa873", 1.1);

export class Vfx {
  scene = new THREE.Scene(); private live: Live[] = []; private max: number; private geo = new THREE.BufferGeometry(); private mat: THREE.ShaderMaterial; private due: Record<string, number> = {};
  private flies: { home: THREE.Vector3; r: THREE.Vector3; w: number; p: number }[]; private dust: { at: THREE.Vector3; w: number; p: number }[];

  constructor(private low: boolean, private calm: boolean) {
    this.max = low ? 170 : 360; const attr = (n: string, k: number) => this.geo.setAttribute(n, new THREE.BufferAttribute(new Float32Array(this.max * k), k).setUsage(THREE.DynamicDrawUsage)); attr("position", 3); attr("tint", 4); attr("shape", 4);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { tDepth: { value: null }, uNF: { value: new THREE.Vector2(.05, 90) }, uRes: { value: new THREE.Vector2(1, 1) }, uScale: { value: 500 } },
      vertexShader: `attribute vec4 tint, shape; varying vec4 vC, vS; varying float vZ; uniform float uScale; void main(){ vC = tint; vS = shape; vec4 p = modelViewMatrix * vec4(position, 1.); vZ = -p.z; gl_Position = projectionMatrix * p; gl_PointSize = clamp(shape.x * uScale / max(vZ, .05), 1.6, 480.); }`,
      // shape: size, kind, turn, how much it covers what is behind it (0 adds light, 1 hides)
      fragmentShader: `varying vec4 vC, vS; varying float vZ; uniform sampler2D tDepth; uniform vec2 uNF, uRes; ${NOISE}
        float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }
        float oval(vec2 p, vec2 r, float a){ float c = cos(a), s = sin(a); p = vec2(c * p.x + s * p.y, c * p.y - s * p.x) / r; return 1. - smoothstep(.82, 1.08, length(p)); }
        void main(){
          float z = texture2D(tDepth, gl_FragCoord.xy / uRes).r * 2. - 1., d = 2. * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x)); float seen = smoothstep(0., .015 + vS.x * .5, d - vZ + vS.x * .1); if (seen <= 0. || vZ < .12) discard;
          vec2 p = gl_PointCoord * 2. - 1.; float k = vS.y, a = 0., t = vS.z;
          if (k < .5) { float r = length(p); a = exp(-r * r * 5.) * (1. - smoothstep(.8, 1., r)); }
          else if (k < 1.5) { float r = length(p); a = (1. - smoothstep(.15, 1., r)) * (.35 + .9 * fbm(vec3(p * 1.4 + t * 7., t * 3.))); }
          else if (k < 3.5) { p.y = -p.y; float c = cos(t), s = sin(t); p = vec2(c * p.x + s * p.y, c * p.y - s * p.x) * 1.15; float w = .055, two = step(2.5, k);
            a = max(oval(p - vec2(-.38, -.55), vec2(.27, .19), .35), 1. - smoothstep(w, w + .05, seg(p, vec2(-.14, -.5), vec2(-.14, .68))));
            a = max(a, two > .5 ? max(max(oval(p - vec2(.36, -.42), vec2(.27, .19), .35), 1. - smoothstep(w, w + .05, seg(p, vec2(.6, -.36), vec2(.6, .8)))), 1. - smoothstep(.1, .15, seg(p, vec2(-.14, .66), vec2(.6, .78)))) : 1. - smoothstep(w, w + .06, min(seg(p, vec2(-.14, .68), vec2(.24, .34)), seg(p, vec2(.24, .34), vec2(.2, -.02))))); }
          else if (k < 4.5) { float f = .3 + .7 * abs(sin(t)), c = cos(t * .021), s = sin(t * .021); p = vec2(c * p.x + s * p.y, c * p.y - s * p.x); p.x = abs(p.x) / f; a = max(max(oval(p - vec2(.44, -.2), vec2(.48, .25), -.55), oval(p - vec2(.27, .2), vec2(.27, .24), .5) * .85), oval(vec2(p.x * f, p.y), vec2(.09, .4), 0.)); }
          else a = oval(p, vec2(.30, .85), t) * (.75 + .25 * sin(p.x * 9.));
          a *= vC.a * seen; gl_FragColor = vec4(vC.rgb * a, a * vS.w); }`,
    });
    const m = new THREE.Points(this.geo, this.mat); m.frustumCulled = false; this.scene.add(m);
    const beds: [number, number, number, number][] = [[-3.6, 5.2, 1.5, 1.6], [3.7, 4.6, 1.5, 1.7], [-5.4, 1.8, 1.4, 2], [5.6, .8, 1.4, 2], [-2.2, 8.2, 1.2, .9], [2.4, 8.4, 1.2, .9]];
    this.flies = Array.from({ length: low ? 14 : 30 }, (_, i) => { const [x, z, w, h] = beds[i % beds.length]; return { home: V(x + between(-w, w), between(.35, h), z + between(-w, w) * .7), r: V(between(.15, .5), between(.08, .28), between(.15, .4)), w: between(.25, .6), p: R() * 40 }; });
    this.dust = Array.from({ length: low ? 22 : 60 }, () => ({ at: V(between(-2.2, 2.2), between(.9, 2.7), between(-3.6, -.35)), w: between(.05, .16), p: R() * 40 }));
  }

  add(s: Speck) { if (this.live.length > this.max - this.flies.length - 6) return; this.live.push({ kind: 0, grow: 0, alpha: 1, solid: 0, fall: 0, drag: 0, sway: 0, spin: 0, fadeIn: .08, ...s, at: s.at.clone(), v: s.v?.clone() ?? V(0, 0, 0), age: 0, seed: R() * 6.28 }); }
  /** Golden sparks thrown up from a point, for the spellbook. */
  sparks = (at: THREE.Vector3, n: number, wide: number) => { if (!this.calm) for (let i = 0; i < n; i++) { const a = R() * 6.28, k = R(); this.add({ at: at.clone().add(V((R() - .5) * wide * .6, 0, (R() - .5) * wide * 1.6)), v: V(Math.cos(a) * .12 * k, between(.12, .42), Math.sin(a) * .12 * k), life: between(.6, 1.5), size: between(.006, .014), color: GOLD, drag: 1.6, fall: .12, sway: .05 }); } };
  splash(at: THREE.Vector3, n: number) { if (!this.calm) for (let i = 0; i < n; i++) { const a = R() * 6.28, k = between(.2, .7); this.add({ at, v: V(Math.cos(a) * k, between(.8, 1.9), Math.sin(a) * k), life: between(.3, .55), size: between(.022, .05), color: DROP, alpha: .8, solid: .3, fall: 5.5 }); } }
  private every(key: string, gap: number, dt: number, on: boolean, make: () => void) { if (!on) { this.due[key] = 0; return; } this.due[key] = (this.due[key] ?? 0) + dt; for (let n = 0; this.due[key] >= gap && n < 6; n++) { this.due[key] -= gap; make(); } }

  step(dt: number, t: number, s: Air) {
    if (!this.calm) this.emit(dt, s); const P = this.geo.attributes.position as THREE.BufferAttribute, C = this.geo.attributes.tint as THREE.BufferAttribute, S = this.geo.attributes.shape as THREE.BufferAttribute; let n = 0;
    const put = (p: THREE.Vector3, c: THREE.Color, a: number, size: number, kind = 0, turn = 0, solid = 0) => { if (n >= this.max || a < .004) return; P.setXYZ(n, p.x, p.y, p.z); C.setXYZW(n, c.r, c.g, c.b, a); S.setXYZW(n, size, kind, turn, solid); n++; }, q = V(0, 0, 0), T = this.calm ? 0 : t, clear = (p: THREE.Vector3) => Math.exp(-((p.distanceTo(s.cam.position) * .055) ** 2));
    if (s.outside) {
      for (const f of this.flies) { const a = T * f.w + f.p; q.set(f.home.x + Math.sin(a) * f.r.x + Math.sin(a * 2.3) * f.r.x * .4, f.home.y + Math.sin(a * 1.7 + 1) * f.r.y, f.home.z + Math.cos(a * .9) * f.r.z); const on = this.calm ? .5 : Math.max(0, Math.sin(T * (.6 + f.w) + f.p * 3)) ** 3; put(q, GLOW, on * clear(q), .034); put(q, GLOW, on * .05 * clear(q), .32); }
      if (!this.calm) for (let i = 0; i < 3; i++) { const a = T * (1.5 + i * .37) + i * 2.1, r = .2 + .07 * Math.sin(T * 2.3 + i * 3); q.set(s.lamp.x + Math.cos(a) * r, s.lamp.y + .05 * Math.sin(T * 3.1 + i) + (i - 1) * .06, s.lamp.z + Math.sin(a * 1.13) * r); put(q, MOTH, .95, .044, KIND.moth, T * (24 + i * 3) + i, 1); }
    } else for (const d of this.dust) { const a = T * d.w + d.p; q.set(d.at.x + Math.sin(a) * .22, d.at.y + Math.sin(a * .7 + 2) * .16, d.at.z + Math.cos(a * .8) * .22); const l = q.distanceToSquared(V(1.2, 2.5, -1.7)), b = q.distanceToSquared(V(-1.95, 2.55, -2.42)), near = Math.min(1, q.distanceTo(s.cam.position) - .25); if (near > 0) put(q, WARM, near * Math.min(.55, .10 / (l + .12) + .08 / (b + .12)), .009); }
    if (s.lid > .1) { const k = (s.lid - .1) * (this.calm ? 1 : .9 + .1 * Math.sin(t * 2.1)); put(q.set(-2, 1.0, -1.68), GOLD, .10 * k, .95); }
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i]; p.age += dt; if (p.age >= p.life || p.at.y < -.02) { this.live[i] = this.live[this.live.length - 1]; this.live.pop(); continue; }
      const u = p.age / p.life, k = Math.exp(-p.drag * dt); p.v.multiplyScalar(k); p.v.y -= p.fall * dt; p.at.addScaledVector(p.v, dt); q.copy(p.at); if (p.sway) { q.x += Math.sin(p.age * 2.4 + p.seed) * p.sway * u; q.z += Math.cos(p.age * 1.9 + p.seed) * p.sway * u; }
      put(q, p.color, p.alpha * Math.min(1, p.age / Math.max(.001, p.fadeIn)) * (1 - u) ** (p.kind === KIND.dot ? .8 : 1.2) * (s.outside ? clear(q) : 1), p.size + p.grow * u, p.kind, p.spin ? p.seed * (p.kind === KIND.leaf ? 1 : 0) + Math.sin(p.age * p.spin + p.seed) * (p.kind === KIND.leaf ? 1.4 : .35) : p.seed, p.solid);
    }
    this.geo.setDrawRange(0, n); P.needsUpdate = C.needsUpdate = S.needsUpdate = true;
  }

  private emit(dt: number, s: Air) {
    const inn = !s.outside, slow = this.low ? 1.8 : 1;
    this.every("smoke", .42 * slow, dt, s.outside, () => this.add({ kind: KIND.puff, at: V(2.03, 4.72, -3.48), v: V(between(-.02, .06), between(.26, .36), 0), life: 7, size: .16, grow: 1.1, color: SMOKE, alpha: .62, solid: .8, sway: .22, fadeIn: .7, drag: .06 }));
    this.every("steam", .16 * slow, dt, inn, () => this.add({ kind: KIND.puff, at: V(1.652, 1.375, -3.306), v: V(-.03, between(.09, .14), .012), life: 2.6, size: .025, grow: .2, color: STEAM, alpha: .2, solid: .25, sway: .05, fadeIn: .25 }));
    this.every("ember", s.stove > .3 ? .07 * slow : .9, dt, inn, () => this.add({ at: V(1.93 + between(-.11, .11), between(.9, 1.0), s.stove > .3 ? -3.2 : -3.28), v: V(between(-.12, .12), between(.12, .5), s.stove > .3 ? between(.12, .5) : .02), life: between(.5, 1.5), size: between(.005, .011), color: EMBER, drag: 1.4, fall: -.12, sway: .06 }));
    this.every("music", .5 * slow, dt, inn && s.playing, () => this.add({ kind: R() < .5 ? KIND.note : KIND.notes, at: V(-2.1, 1.72, R() < .5 ? -2.05 : -2.44), v: V(between(.06, .16), between(.14, .22), between(-.05, .05)), life: 2.8, size: .058, color: NOTE, alpha: .8, solid: .5, sway: .08, spin: 2, fadeIn: .3 }));
    this.every("gold", .09 * slow, dt, inn && s.lid > .3, () => this.add({ at: V(-2 + between(-.3, .3), .98, -1.66 + between(-.13, .13)), v: V(0, between(.10, .26), .02), life: between(1.4, 2.8), size: between(.006, .013), color: GOLD, sway: .1, fadeIn: .3 }));
    this.every("orbit", .035 * slow, dt, inn && s.view === "nova", () => s.orbs.forEach((o) => this.add({ at: o, life: .9, size: .012, grow: -.008, color: GOLD, alpha: .35, fadeIn: .02 })));
    this.every("leaves", .32 * slow, dt, inn && s.view === "wandering", () => this.add({ kind: KIND.leaf, at: V(-1.6 + between(-.34, .3), 2.28 + between(-.1, .2), -3.88), v: V(between(.02, .1), between(-.05, .02), between(.1, .24)), life: 3.2, size: between(.02, .032), color: hue(R() < .5 ? "#c98a3a" : "#8a9a4a", 1.1), alpha: 1, solid: 1, fall: .03, sway: .12, spin: 2.2, fadeIn: .5 }));
  }

  /** Drawn over the finished fog. */
  draw(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, depth: THREE.Texture | null, w: number, h: number) { const u = this.mat.uniforms; u.tDepth.value = depth; u.uNF.value.set(cam.near, cam.far); u.uRes.value.set(w, h); u.uScale.value = h / 2 / Math.tan((cam.fov * Math.PI) / 360); const clear = r.autoClear; r.autoClear = false; r.render(this.scene, cam); r.autoClear = clear; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
