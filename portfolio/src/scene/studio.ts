import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sound } from "../sound";
import { again, unzip } from "./materials";
import { Workbook, PAGE_W, PAGE_H, PANEL, PAPER, type Paint } from "./workbook";
import { SPREADS } from "../pages";
import type { World } from "./world";

/* "How I built this": the hut goes back to plain blocks, then to a blueprint, and the blueprint turns out to be a page of a workbook on a desk in a
   game studio. One clock (`T`, in seconds) decides everything, so it can be skipped, and played backwards to return to the hut.
   How the trick works: the hut and a block model of it are drawn from the same camera, and one is wiped into the other by how far each point is from the
   middle. The camera then backs off while its lens narrows, which keeps the hut the same size and squeezes the depth out of it. By the end it can't be told
   from a drawing, so the drawing on the page (the same model, drawn once from the same place) takes over, and the camera pulls back from that.
   The studio is a picture taken from one seat (models/studio.py) and stood up in layers at their real distances: sky, street, room, two rows of desks.
   Colours here are plain screen colours from start to finish, so nothing in this file is tone mapped. */
export const LENGTH = 12.2;
const HUT_END = 4.45, CENTRE = 2.0, HIGH = 11.4, SMALL = (PAGE_H * PANEL[3]) / HIGH;   // when the real hut is gone; the drawing's middle and height in metres; how small it is on the page
const { clamp, lerp, smoothstep: ss, smootherstep: sss } = THREE.MathUtils, v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rgb = (h: string) => new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
const BLUE = rgb("#2559a5"), CLAY = rgb("#cfc9bd"), SKY = rgb("#8f9b9b");
const NOISE = `float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }`;
/** Blue comes out from behind the hut across the screen. */
const FLOOD = `uniform float uFlood, uAspect; float flood(vec2 u){ vec2 q = (u - vec2(.5, .47)) * vec2(uAspect, 1.); float r = length(q) / length(vec2(uAspect, 1.) * .55) + (noise(u * 7.) - .5) * .22; return smoothstep(r, r + .22, uFlood * 1.42 - .06); }`;
const raw = (o: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({ toneMapped: false, ...o });
type Layer = { far: number; rect: [number, number, number, number] }; type View = { eye: [number, number, number]; layers: Record<string, Layer>; desk: { points: number; corners: number } };

export class Studio {
  T = 0; phase: "loading" | "going" | "here" | "leaving" = "loading"; whole = false; reading = false; side: 0 | 1 = 1;
  onLeft = () => {}; onChange = () => {}; book!: Workbook;
  private out: THREE.ShaderMaterial; private quad: FullScreenQuad; private hut!: THREE.FramebufferTexture; private model: THREE.WebGLRenderTarget; private room: THREE.WebGLRenderTarget;
  private blocks = new THREE.Scene(); private studio = new THREE.Scene(); private faces!: THREE.ShaderMaterial; private lines!: THREE.ShaderMaterial; private grid!: THREE.ShaderMaterial; private paint: THREE.ShaderMaterial[] = []; private blur = { value: 0 };
  private flat = new THREE.PerspectiveCamera(36, 1, .1, 100); private cam = new THREE.PerspectiveCamera(50, 1, .02, 300); private view!: View; private size = new THREE.Vector2(); private from: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  private near = 0; private across = 1; private sway = new THREE.Vector2(); private swayTo = new THREE.Vector2(); private off: (() => void)[] = []; private down: { x: number; v: number; dir: number; id: number; t: number } | null = null; private shared = { uFlood: { value: 0 }, uAspect: { value: 1 } };

  constructor(readonly w: World, readonly calm: boolean) {
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { samples: 4 }); this.model = rt(); this.room = rt();
    this.out = raw({
      depthTest: false, depthWrite: false, vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }`,
      uniforms: { ...this.shared, tHut: { value: null }, tDepth: { value: null }, tModel: { value: this.model.texture }, tRoom: { value: this.room.texture }, uInv: { value: new THREE.Matrix4() }, uClay: { value: 0 }, uGone: { value: 0 }, uHut: { value: 1 }, uRoom: { value: 0 }, uBlue: { value: BLUE }, uClayC: { value: CLAY }, uSky: { value: SKY } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D tHut, tDepth, tModel, tRoom; uniform mat4 uInv; uniform float uClay, uGone, uHut, uRoom; uniform vec3 uBlue, uClayC, uSky; ${NOISE} ${FLOOD}
        void main(){ vec3 c = vec3(0.);
          if (uRoom < 1.) {
            vec4 m = texture2D(tModel, vUv); vec3 back = mix(uSky * (1.04 - .16 * abs(vUv.y - .42)), uBlue, flood(vUv)); c = back * (1. - m.a) + m.rgb;
            if (uHut > .5) {
              float z = texture2D(tDepth, vUv).r; vec4 h = uInv * vec4(vUv * 2. - 1., z * 2. - 1., 1.); vec3 P = h.xyz / h.w, A = texture2D(tHut, vUv).rgb; bool sky = z > .99995;
              float near = sky ? 0. : 1. - smoothstep(5., 24., length(P.xz - vec2(0., -1.))), o = near * (.55 + .2 * (1. - clamp(P.y / 5., 0., 1.))) + (noise(P.xy * 1.7 + P.z) - .5) * .16 + .05;   // far things first, then the hut from the roof down
              vec3 N = normalize(cross(dFdx(P), dFdy(P)) + 1e-6); float l = .5 + .5 * max(dot(N, normalize(vec3(-.45, .8, .6))), 0.), g = dot(A, vec3(.3, .55, .15));
              vec3 grey = mix(uClayC * l * (.72 + .5 * g), uSky, 1. - near); A = mix(A, grey, smoothstep(o, o + .24, uClay * 1.22)); c = mix(A, c, smoothstep(o, o + .2, uGone * 1.2)); }
          }
          if (uRoom > 0.) c = mix(c, texture2D(tRoom, vUv).rgb, uRoom);
          gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - .5) / 255., 1.); }`,
    });
    this.quad = new FullScreenQuad(this.out);
  }

  // ------------------------------------------------------------ getting ready
  async enter() {
    const w = this.w; w.goto("outside"); await Promise.all([this.load(), (async () => { while (w.moving && w.alive) await new Promise((r) => setTimeout(r, 60)); })()]); if (!w.alive) return;
    this.resize(); this.listen(); w.studio = this; this.phase = "going"; if (this.calm) this.skip(); else sound("paper"); this.onChange();
  }
  private async load() {
    const base = `${import.meta.env.BASE_URL}studio/`, half = this.w.quality === "low" ? "_s" : "", loader = new THREE.TextureLoader(), an = Math.min(8, this.w.r.capabilities.getMaxAnisotropy());
    const tex = async (n: string) => { const t = await again(() => loader.loadAsync(`${base}${n}${half}.webp`)); t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = an; return t; }, names = ["city", "street", "room", "far", "near", "desk"];
    const [view, bin, notes, ...maps] = await Promise.all([again(() => fetch(`${base}view.json`).then((r) => r.json() as Promise<View>)), again(() => unzip(`${base}desk.bin.gz`)), document.fonts.load("500 40px Newsreader").then(() => document.fonts.load("400 40px 'Instrument Sans'")).then(() => drawing()), ...names.map(tex)]); this.view = view;
    this.build(notes); this.furnish(names.slice(0, 5), maps, bin);
    const page = new THREE.WebGLRenderTarget(this.w.quality === "low" ? 1024 : 1638, this.w.quality === "low" ? 1302 : 2083, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: an }); this.print(page);
    this.book = new Workbook(page.texture, (m) => this.sheet(m), an); this.book.group.position.y = .74; this.studio.add(this.book.group); this.off.push(() => page.dispose());
    this.w.r.compile(this.studio, this.cam);
  }

  /** The hut as a block model, its edges as lines with a width, and the squared paper with the measurements. */
  private build(notes: THREE.Texture) {
    const parts: THREE.BufferGeometry[] = [], box = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); parts.push(g); }, prism = (p: number[][], z0: number, z1: number) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y))), { depth: z1 - z0, bevelEnabled: false }); g.translate(0, 0, z0); parts.push(g); };
    prism([[-2.5, .6], [2.5, .6], [2.5, 3.2], [0, 4.66], [-2.5, 3.2]], -4, 0); prism([[-3.24, 2.85], [-3.24, 3.02], [0, 4.88], [3.24, 3.02], [3.24, 2.85], [0, 4.7]], -4.35, 1.22);
    box(6, .1, 2.2, 0, .55, 1.1); box(1.5, .1, 2.36, 0, .42, 3.42); for (const x of [-2.8, -1.2, 1.2, 2.8]) box(.16, 1.4, .16, x, -.2, 2.05); for (const x of [-.68, .68]) for (const z of [3.3, 4.5]) box(.12, 1.7, .12, x, -.05, z);
    box(1.26, 2.12, .07, 0, 1.66, .035); box(1.02, 1.98, .05, 0, 1.6, .07); box(.34, .34, .03, 0, 2.2, .1); box(.05, .05, .07, .38, 1.55, .12);
    for (const x of [-1.55, 1.55]) { box(.94, .94, .07, x, 2.05, .035); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(.36, .36, .03, x + a * .2, 2.05 + b * .2, .08); }
    box(1.2, .05, .7, 1.7, 1.33, 1.3); for (const a of [-1, 1]) for (const b of [-1, 1]) box(.06, .72, .06, 1.7 + a * .54, .96, 1.3 + b * .29);
    const at: number[] = [], to: number[] = [], end: number[] = [], ord: number[] = [], ix: number[] = [];
    for (const g of parts) { const p = new THREE.EdgesGeometry(g, 20).attributes.position; for (let i = 0; i < p.count; i += 2) { let a = v(p.getX(i), p.getY(i), p.getZ(i)), b = v(p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); if (a.y > b.y + .01) [a, b] = [b, a]; const n = at.length / 3, o = clamp((Math.min(a.y, b.y) + 1) / 6 * .8 + Math.abs(Math.sin(n * 12.9)) * .2, 0, 1); for (const [e, s] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { at.push(a.x, a.y, a.z); to.push(b.x, b.y, b.z); end.push(e, s); ord.push(o); } ix.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); } }
    const solid = mergeGeometries(parts.map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute("uv"); return q; }))!, lineGeo = new THREE.BufferGeometry(); lineGeo.setIndex(ix); for (const [k, a, n] of [["position", at, 3], ["to", to, 3], ["end", end, 2], ["ord", ord, 1]] as const) lineGeo.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    this.faces = raw({ uniforms: { ...this.shared, uRes: { value: new THREE.Vector2(1, 1) }, uBlue: { value: BLUE }, uClayC: { value: CLAY } }, vertexShader: `varying vec3 vN; void main(){ vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 vN; uniform vec2 uRes; uniform vec3 uBlue, uClayC; ${NOISE} ${FLOOD} void main(){ float l = .5 + .5 * max(dot(normalize(vN), normalize(vec3(-.45, .8, .6))), 0.); gl_FragColor = vec4(mix(uClayC * l, uBlue * (1. + (l - .8) * .16), flood(gl_FragCoord.xy / uRes)), 1.); }` });
    this.lines = raw({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: { uRes: { value: new THREE.Vector2(1, 1) }, uDraw: { value: 0 }, uWide: { value: 1.2 }, uLift: { value: .001 } },
      vertexShader: `attribute vec3 to; attribute vec2 end; attribute float ord; uniform vec2 uRes; uniform float uDraw, uWide, uLift; varying float vS;
        void main(){ float k = clamp((uDraw * 1.3 - ord) / .3, 0., 1.); mat4 m = projectionMatrix * modelViewMatrix; vec4 a = m * vec4(position, 1.), b = m * vec4(mix(position, to, k), 1.); vec2 d = (b.xy / b.w - a.xy / a.w) * uRes; float n = length(d); d = n > 1e-4 ? d / n : vec2(1., 0.); float w = uWide + .75; vS = end.y * w;
          vec4 p = end.x < .5 ? a : b; p.xy += (vec2(-d.y, d.x) * end.y * w + d * (end.x * 2. - 1.) * uWide * .6) / uRes * p.w; p.z -= uLift * p.w; gl_Position = k > 0. ? p : vec4(2., 2., 2., 1.); }`,
      fragmentShader: `uniform float uWide; varying float vS; void main(){ float a = clamp(uWide + .5 - abs(vS), 0., 1.) * .96; gl_FragColor = vec4(vec3(.96, .98, 1.) * a, a); }` });
    this.grid = raw({ transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, uniforms: { uGrid: { value: 0 }, uNotes: { value: 0 }, tNotes: { value: notes }, uPanel: { value: new THREE.Vector2(SMALL_W(), HIGH) } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec2 vP; uniform float uGrid, uNotes; uniform vec2 uPanel; uniform sampler2D tNotes; float rule(float s){ vec2 g = abs(fract(vP / s - .5) - .5) * s / fwidth(vP); return clamp(1.1 - min(g.x, g.y), 0., 1.); }
        void main(){ float a = max(rule(.5) * .13, rule(2.5) * .24) * smoothstep(0., .16, uGrid * 1.16 - length(vP) / 16.); vec2 u = vP / uPanel + .5; vec4 n = texture2D(tNotes, u) * smoothstep(0., .1, uNotes * 1.1 - u.x) * step(0., u.x) * step(u.x, 1.) * step(0., u.y) * step(u.y, 1.); gl_FragColor = vec4(vec3(.9, .95, 1.) * a, a) * (1. - n.a) + n; }` });
    const plane = new THREE.PlaneGeometry(90, 60), g = new THREE.Mesh(plane, this.grid), l = new THREE.Mesh(lineGeo, this.lines); g.position.set(0, CENTRE, 0); g.renderOrder = 1; l.renderOrder = 2; l.frustumCulled = g.frustumCulled = false; this.blocks.add(new THREE.Mesh(solid, this.faces), g, l); this.off.push(() => notes.dispose());
  }
  /** Prints the finished drawing on the page it will turn out to be on. */
  private print(to: THREE.WebGLRenderTarget) {
    const r = this.w.r, c = new THREE.PerspectiveCamera(), fov = 2.2, d = HIGH / 2 / Math.tan((fov / 2) * THREE.MathUtils.DEG2RAD), W = to.width, H = to.height, [x, y, w, h] = PANEL, box = [x * W, (1 - y - h) * H, w * W, h * H].map(Math.round); c.fov = fov; c.aspect = (w * PAGE_W) / (h * PAGE_H); c.near = d - 9; c.far = d + 9; c.position.set(0, CENTRE, d); c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.shared.uFlood.value = 9; this.lines.uniforms.uDraw.value = 1; this.lines.uniforms.uRes.value.set(box[2] / 2, box[3] / 2); this.lines.uniforms.uWide.value = W / 1100; this.lines.uniforms.uLift.value = .001; this.grid.uniforms.uGrid.value = this.grid.uniforms.uNotes.value = 1; this.faces.uniforms.uRes.value.set(1e5, 1e5);
    const clear = (hex: THREE.Vector3) => r.setClearColor(new THREE.Color().setRGB(hex.x, hex.y, hex.z), 1), was = r.autoClear; r.autoClear = false; r.setRenderTarget(to); to.scissorTest = false; to.viewport.set(0, 0, W, H); r.setRenderTarget(to); clear(rgb(PAPER)); r.clear(); r.render(new THREE.Scene(), c);   // drawn once whole, because the next pass only keeps what is inside the panel
    to.viewport.set(box[0], box[1], box[2], box[3]); to.scissor.copy(to.viewport); to.scissorTest = true; r.setRenderTarget(to); clear(BLUE); r.clear(); r.render(this.blocks, c); to.scissorTest = false; to.viewport.set(0, 0, W, H); to.scissor.set(0, 0, W, H); r.setRenderTarget(null); r.autoClear = was; r.setClearColor(0, 1); this.shared.uFlood.value = 0;
  }
  /** A picture's own colours, softened when `blur` is up. Paper and board use it too. */
  private sheet({ map, back = false, tint }: Paint) {
    const m = raw({ transparent: true, side: back ? THREE.BackSide : THREE.FrontSide, uniforms: { map: { value: map ?? null }, uTint: { value: tint ?? v(1, 1, 1) } }, defines: map === undefined ? { EDGE: 1 } : {},
      vertexShader: `attribute float shade; varying float vShade; varying vec2 vUv; void main(){ vUv = uv; vShade = shade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying float vShade; varying vec2 vUv; uniform sampler2D map; uniform vec3 uTint; void main(){
        #ifdef EDGE
          vec3 c = uTint * (.93 + .07 * sin(vUv.y * 170.));
        #else
          vec3 c = texture2D(map, vUv).rgb * uTint;
        #endif
        gl_FragColor = vec4(c * vShade, 1.); }` });
    return m;
  }
  private furnish(names: string[], maps: THREE.Texture[], bin: ArrayBuffer) {
    const eye = v(...this.view.eye), { points, corners } = this.view.desk, soft = `uniform float uBlur; vec4 soft(sampler2D t, vec2 u){ vec2 d = exp2(uBlur) * .8 / vec2(textureSize(t, 0)); vec4 c = texture2D(t, u, uBlur) * 2.; for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + .3; c += texture2D(t, u + vec2(cos(a), sin(a)) * d, uBlur); } return c / 8.; }`;
    names.forEach((n, i) => {
      const { far, rect: [x0, x1, y0, y1] } = this.view.layers[n], u = { map: { value: maps[i] }, uBlur: this.blur, uEye: { value: eye }, uRect: { value: new THREE.Vector4(x0, y0, x1 - x0, y1 - y0) } };
      const m = raw({ uniforms: u, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `varying vec3 vP; uniform sampler2D map; uniform vec3 uEye; uniform vec4 uRect; ${soft} void main(){ vec3 d = vP - uEye; vec2 t = d.xy / max(.02, -d.z); gl_FragColor = soft(map, clamp((t - uRect.xy) / uRect.zw, .0005, .9995)); }` });
      let g: THREE.BufferGeometry; if (n === "room") g = shell(); else { g = new THREE.PlaneGeometry((x1 - x0) * far, (y1 - y0) * far); g.translate(eye.x + ((x0 + x1) / 2) * far, eye.y + ((y0 + y1) / 2) * far, eye.z - far); }
      const o = new THREE.Mesh(g, m); o.renderOrder = i; o.frustumCulled = false; this.studio.add(o); this.paint.push(m);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(bin, 0, points * 3), 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(bin, points * 12, corners), 1)); g.setAttribute("uv", new THREE.BufferAttribute(new Uint16Array(bin, points * 12 + corners * 4, points * 2), 2, true));
    const desk = raw({ transparent: true, uniforms: { map: { value: maps[5] } }, side: THREE.DoubleSide, vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `varying vec2 vUv; uniform sampler2D map; void main(){ gl_FragColor = vec4(texture2D(map, vUv).rgb, 1.); }` });
    const o = new THREE.Mesh(g, desk); o.renderOrder = 8; this.studio.add(o); this.paint.push(desk); this.off.push(() => maps.forEach((t) => t.dispose()));
  }

  // ------------------------------------------------------------ what the page and the pointer ask for
  skip() { this.T = LENGTH; this.arrive(); }
  private arrive() { this.phase = "here"; this.whole = true; this.onChange(); }
  get spread() { return this.book?.want ?? 0; }
  private get single() { return this.size.x / this.size.y < .95; }
  read(on: boolean) { if (this.phase !== "here") return; this.reading = on; if (on && this.single && this.spread > 0) this.side = 0; this.onChange(); }
  /** One page on, or back. On a narrow screen only half the spread fits, so the other half comes first. */
  turn(d: 1 | -1) {
    if (this.phase !== "here") return; const n = SPREADS.length - 1; this.reading = true;
    if (this.single && ((d > 0 && this.side === 0) || (d < 0 && this.side === 1))) this.side = d > 0 ? 1 : 0; else if (this.book.want + d >= 0 && this.book.want + d <= n) { this.book.want += d; this.side = d > 0 ? 0 : 1; } this.onChange();
  }
  get ends(): [first: boolean, last: boolean] { const n = SPREADS.length - 1; return [this.spread === 0 && (!this.single || this.side === 0), this.spread === n && (!this.single || this.side === 1)]; }
  leave() { if (this.phase === "leaving" || this.phase === "loading") return; this.reading = false; this.side = 1; this.phase = "leaving"; this.book.want = 0; if (this.calm) this.finish(); this.onChange(); }
  private finish() { const w = this.w; this.off.forEach((f) => f()); this.studio.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.blocks.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); [...this.paint, this.faces, this.lines, this.grid, this.out].forEach((m) => m.dispose()); this.book.dispose(); this.hut?.dispose(); this.model.dispose(); this.room.dispose(); w.dim = 1; w.sink(0); w.studio = null; this.onLeft(); }
  private listen() {
    const c = this.w.canvas, on = <E extends Event>(n: string, f: (e: E) => void) => { c.addEventListener(n, f as EventListener); this.off.push(() => c.removeEventListener(n, f as EventListener)); }; c.style.cursor = "default"; this.off.push(() => { c.style.cursor = ""; });
    on<PointerEvent>("pointerdown", (e) => { if (this.phase !== "here" || this.down) return; try { c.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } this.down = { x: e.clientX, v: 0, dir: 0, id: e.pointerId, t: performance.now() }; });
    on<PointerEvent>("pointermove", (e) => {
      if (e.pointerType === "mouse") this.swayTo.set((e.clientX / c.clientWidth) * 2 - 1, -(e.clientY / c.clientHeight) * 2 + 1); const d = this.down; if (!d || d.id !== e.pointerId) { c.style.cursor = this.phase === "here" && this.over(e) ? "pointer" : "default"; return; }
      const dx = e.clientX - d.x; if (!d.dir && Math.abs(dx) > 10) { d.dir = dx < 0 ? 1 : -1; if (this.single && this.reading ? (d.dir > 0 ? this.side === 0 : this.side === 1) : !this.book.grab(d.dir)) d.dir *= 2; } if (Math.abs(d.dir) === 1) { d.v = clamp((-dx * d.dir - 10) / (c.clientWidth * (this.reading ? .62 : .3)), 0, 1); this.book.drag(d.v); c.style.cursor = "grabbing"; }
    });
    const up = (e: PointerEvent) => {
      const d = this.down; if (!d || d.id !== e.pointerId) return; this.down = null; const quick = performance.now() - d.t < 350;
      if (Math.abs(d.dir) === 1) { const go = e.type !== "pointercancel" && (d.v > .3 || (quick && d.v > .04)); this.book.drop(go); if (go) { this.side = d.dir > 0 ? 0 : 1; this.reading = true; } this.onChange(); return; }
      if (d.dir) { if (Math.abs(e.clientX - d.x) > 30) this.turn(d.dir > 0 ? 1 : -1); return; }
      const h = e.type === "pointercancel" ? 0 : this.over(e); if (!h) { if (this.reading && e.type !== "pointercancel") this.read(false); return; } if (!this.reading) this.read(true); else this.turn(this.single ? (e.clientX > c.clientWidth / 2 ? 1 : -1) : h);
    };
    on("pointerup", up); on("pointercancel", up); on("pointerleave", () => this.swayTo.set(0, 0));
  }
  /** Which page is under the pointer: 1 for the right, -1 for the left, 0 for neither. */
  private over(e: PointerEvent): 1 | -1 | 0 {
    const c = this.w.canvas, ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.offsetX / c.clientWidth) * 2 - 1, -(e.offsetY / c.clientHeight) * 2 + 1), this.cam); const p = ray.ray.intersectPlane(new THREE.Plane(v(0, 1, 0), -.76), v(0, 0, 0)); return p && Math.abs(p.x) < PAGE_W + .012 && Math.abs(p.z) < PAGE_H / 2 + .012 ? (p.x > 0 ? 1 : -1) : 0;
  }

  // ------------------------------------------------------------ the picture
  private resize() {
    const s = this.w.r.getDrawingBufferSize(new THREE.Vector2()); if (s.equals(this.size)) return; this.size.copy(s); this.model.setSize(s.x, s.y); this.room.setSize(s.x, s.y); this.hut?.dispose(); this.hut = new THREE.FramebufferTexture(s.x, s.y); this.out.uniforms.tHut.value = this.hut;
    this.lines.uniforms.uRes.value.set(s.x / 2, s.y / 2); this.faces.uniforms.uRes.value.copy(s); this.shared.uAspect.value = s.x / s.y; this.lines.uniforms.uWide.value = Math.max(.75, Math.min(s.x, s.y * 1.6) / 1500);
  }
  /** How many metres of the hut's world the screen is high when it is seen square on. */
  private get tall() { return Math.max(7.7, 8.5 / (this.size.x / this.size.y)); }
  /** The camera in front of the hut, for the world to draw with too: it glides square on, then backs off as its lens narrows. */
  aim(cam: THREE.PerspectiveCamera) {
    if (this.phase === "loading") return; const T = this.T; this.from ??= { pos: cam.position.clone(), look: cam.position.clone().add(cam.getWorldDirection(v(0, 0, 0)).multiplyScalar(cam.position.z)), fov: cam.fov };
    const a = this.size.x / this.size.y, fov0 = a < .8 ? 58 : 36, half = (f: number) => Math.tan((f / 2) * THREE.MathUtils.DEG2RAD), e = sss(T, 5.0, 7.5), t = half(fov0) * (half(2.2) / half(fov0)) ** e, d = this.tall / 2 / t, k = sss(T, 0, 2.0);
    cam.clearViewOffset(); cam.position.copy(this.from.pos).lerp(v(0, CENTRE, d), k); cam.fov = lerp(this.from.fov, 2 * Math.atan(t) * THREE.MathUtils.RAD2DEG, k); cam.aspect = a; cam.lookAt(this.from.look.clone().lerp(v(0, CENTRE, 0), k)); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.w.dim = 1 - ss(T, .9, 2.4); this.w.sink(sss(T, 1.0, 3.2));
  }
  private seat(dt: number) {
    const c = this.cam, a = this.size.x / this.size.y, T = this.T, fov = a > 2 ? 43 : lerp(74, 55, ss(a, .5, 1.6)), t = Math.tan((fov / 2) * THREE.MathUtils.DEG2RAD), k = 1 - Math.exp(-dt * (this.calm ? 60 : 4.2)); this.near += ((this.reading ? 1 : 0) - this.near) * k; this.across += ((this.side ? 1 : -1) - this.across) * k; this.sway.lerp(this.swayTo, 1 - Math.exp(-dt * 3));
    c.fov = fov; c.aspect = a; const [px, py, pw, ph] = PANEL, top = this.book.level + .74, start = v((px + pw / 2) * PAGE_W, top + (this.tall * SMALL) / 2 / t, (py + ph / 2 - .5) * PAGE_H), still = this.calm ? 0 : ss(T, LENGTH - 1.4, LENGTH), eye = v(...this.view.eye).add(v(this.sway.x * .045 * still, this.sway.y * .02 * still, 0));
    const down = new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), -Math.PI / 2), tilt = (p: number, y = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(p, y, 0, "YXZ")), u = sss(T, 9.0, LENGTH), r = ss(T, 9.7, LENGTH);
    const path = new THREE.CatmullRomCurve3([start, v(start.x * .35, .74 + .6, .16), eye], false, "centripetal"); path.getPoint(u, c.position); c.quaternion.copy(down).slerp(tilt(lerp(-.29, -.335, ss(a, .5, 1.6)), -this.sway.x * .02 * still), r * r * (3 - 2 * r));
    // leaning in: the whole spread on a wide screen, one page on a narrow one
    if (this.near > .0005) { const one = this.single, pitch = one ? -1.5 : -1.46, bar = .09, w = one ? PAGE_W * 1.05 : PAGE_W * 2 * 1.07, h = PAGE_H * 1.06, far = Math.max(h / 2 / t / (1 - bar * 2), w / 2 / t / a), at = v(one ? (PAGE_W / 2) * this.across : 0, .755, 0), look = v(0, 0, 1).applyQuaternion(tilt(pitch)); const n = sss(this.near, 0, 1), to = at.addScaledVector(look, far + .02); c.position.lerp(to, n); c.quaternion.slerp(tilt(pitch), n); }
    c.updateProjectionMatrix(); c.updateMatrixWorld(); this.blur.value = this.w.quality === "low" ? 0 : 4.2 * (1 - ss(T, 10.4, LENGTH + .05)) + 1.6 * this.near;
  }
  step(dt: number) {
    if (this.phase === "loading") return; const w = this.w, r = w.r, was = this.T; this.resize();
    if (this.phase === "going") { this.T = Math.min(LENGTH, this.T + dt); if (was < 8.9 && this.T >= 8.9) sound("cover"); if (this.T >= LENGTH) this.arrive(); }
    else if (this.phase === "leaving" && this.near < .02 && this.book.settled) { this.T = Math.max(0, this.T - dt * 3); if (was >= 8.9 && this.T < 8.9) sound("flick"); if (this.T <= 0) { this.finish(); return; } }
    const T = this.T, o = this.out.uniforms, room = ss(T, 8.35, 9.0), real = T < HUT_END; this.whole = !real;
    o.uClay.value = ss(T, 1.0, 3.1); o.uGone.value = ss(T, 2.6, 4.35); this.shared.uFlood.value = ss(T, 3.7, 5.7); this.lines.uniforms.uDraw.value = ss(T, 3.8, 6.4); this.grid.uniforms.uGrid.value = ss(T, 6.0, 7.5); this.grid.uniforms.uNotes.value = ss(T, 6.9, 8.4); o.uHut.value = real ? 1 : 0; o.uRoom.value = room;
    if (real && was >= HUT_END) return;   // on the way back the hut has to be drawn once before it can be shown
    if (real) { r.setRenderTarget(null); r.copyFramebufferToTexture(this.hut); o.tDepth.value = w.post.scene.depthTexture; o.uInv.value.multiplyMatrices(w.cam.matrixWorld, w.cam.projectionMatrixInverse); }
    if (room < 1) { const c = this.flat; if (real) c.copy(w.cam); else this.aim(c); const d = c.position.z; c.near = Math.max(.3, d - 9); c.far = d + 9; c.updateProjectionMatrix(); this.lines.uniforms.uLift.value = lerp(.0006, .0012, ss(d, 15, 60)); r.setClearColor(0, 0); r.setRenderTarget(this.model); r.clear(); r.render(this.blocks, c); r.setClearColor(0, 1); }
    if (room > 0) { this.book.update(dt, 1 - ss(T, 9.1, 10.8), this.calm); this.seat(dt); r.setRenderTarget(this.room); r.render(this.studio, this.cam); }
    r.setRenderTarget(null); this.quad.render(r);
  }
}
const SMALL_W = () => (HIGH * PANEL[2] * PAGE_W) / (PANEL[3] * PAGE_H);

/** The inside of the room as seen from the seat: walls, floor and ceiling. The picture is thrown on it from where it was taken. */
function shell() {
  const X = 3.9, H = 3, B = -7.2, F = .9 - .35, q: number[] = [], quad = (...p: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) q.push(...p[i]); };
  quad([-X, 0, B], [X, 0, B], [X, H, B], [-X, H, B]); quad([-X, 0, F], [X, 0, F], [X, 0, B], [-X, 0, B]); quad([-X, H, B], [X, H, B], [X, H, F], [-X, H, F]); quad([-X, 0, F], [-X, 0, B], [-X, H, B], [-X, H, F]); quad([X, 0, B], [X, 0, F], [X, H, F], [X, H, B]);
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(q, 3));
}

/** The lettering on the blueprint: border, measurements and title, drawn to the hut's own scale. */
function drawing() {
  const K = 2, W = 832 * K, H = Math.round((W * HIGH) / SMALL_W()), c = Object.assign(document.createElement("canvas"), { width: W, height: H }), g = c.getContext("2d")!, m = H / HIGH, X = (x: number) => W / 2 + x * m, Y = (y: number) => H / 2 - (y - CENTRE) * m; g.strokeStyle = g.fillStyle = "#eef5ff"; g.lineWidth = 1.5 * K; g.lineCap = "round";
  const line = (...p: number[]) => { g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); for (let i = 2; i < p.length; i += 2) g.lineTo(X(p[i]), Y(p[i + 1])); g.stroke(); }, say = (t: string, x: number, y: number, px: number, align: CanvasTextAlign = "left", font = "'Instrument Sans'") => { g.font = `400 ${px * K}px ${font}`; g.textAlign = align; g.textBaseline = "middle"; g.fillText(t, X(x), Y(y)); };
  const across = (x0: number, x1: number, y: number, t: string, lead: number) => { line(x0, y, x1, y); for (const x of [x0, x1]) { line(x, y + .1, x, lead); line(x - .07, y - .07, x + .07, y + .07); } say(t, (x0 + x1) / 2, y - .22, 23, "center"); }, up = (y0: number, y1: number, x: number, t: string, lead: number) => { line(x, y0, x, y1); for (const y of [y0, y1]) { line(x - .1, y, lead, y); line(x - .07, y - .07, x + .07, y + .07); } g.save(); g.translate(X(x) + 20 * K, Y((y0 + y1) / 2)); g.rotate(-Math.PI / 2); g.font = `400 ${23 * K}px 'Instrument Sans'`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, 0, 0); g.restore(); };
  g.strokeRect(20 * K, 20 * K, W - 40 * K, H - 40 * K); say("The swamp hut", -3.95, 6.95, 52, "left", "Newsreader"); say("Front view", -3.95, 6.4, 25);
  g.lineWidth = 1.1 * K; across(-2.5, 2.5, -1.35, "5.0 m", -.95); up(.6, 4.7, 3.72, "4.1 m", 3.34); g.setLineDash([12 * K, 8 * K]); line(-4.05, 0, -3.0, 0); line(3.0, 0, 4.05, 0); g.setLineDash([]); say("water", -4.05, .2, 20);
  const y0 = -3.35, x0 = -.55, x1 = 4.03, rows = [["Drawn by", "Mason Allen"], ["Made in", "Blender and Three.js"], ["Sheet", "1 of 10"]]; g.lineWidth = 1.3 * K; g.strokeRect(X(x0), Y(-2.42), X(x1) - X(x0), Y(-3.4) - Y(-2.42)); rows.forEach(([a, b], i) => { const y = -2.58 - i * .327; if (i) line(x0, y + .163, x1, y + .163); say(a, x0 + .14, y, 20); say(b, x0 + 1.5, y, 20); }); line(x0 + 1.35, -2.42, x0 + 1.35, y0 - .05);
  const t = new THREE.CanvasTexture(c); t.premultiplyAlpha = true; t.anisotropy = 4; return t;
}
