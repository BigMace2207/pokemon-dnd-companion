import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { again, FX, loadTextures, makeMaterials, NOISE, TEXTURE_COUNT, windowGlow } from "./materials";
import { makeWater } from "./water";
import { plant } from "./nature";
import { Post, type Glow, type Tier } from "./post";
import { TVMenu } from "./tvmenu";

export type View = "outside" | "inside" | "tv" | "dnd" | "boombox" | "phone" | "cv";
export type Quality = "high" | "medium" | "low";
const TIERS: Record<Quality, Tier & { shadow: number; mirror: number; plants: number }> = {
  high: { ratio: 1.5, samples: 4, fogScale: .5, fogSteps: 26, shadow: 2048, mirror: .6, plants: 1 },
  medium: { ratio: 1.1, samples: 4, fogScale: .4, fogSteps: 16, shadow: 1536, mirror: .42, plants: .8 },
  low: { ratio: .85, samples: 0, fogScale: .34, fogSteps: 10, shadow: 1024, mirror: .3, plants: .5 },
};
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/* Where the camera stands for each view. `wide` is the least width in metres that must stay in frame at the look point, so narrow
   phone screens step back or widen instead of cropping. orbit: drag swings round the look point. turn: drag turns the head. */
type Shot = { pos: THREE.Vector3; look: THREE.Vector3; fov: number; wide: number; room: "out" | "in"; drag: "orbit" | "turn" | "none"; back: View; yaw: [number, number]; pitch: [number, number] };
const SHOTS: Record<View, Shot> = {
  outside: { pos: v(-1.5, 2.25, 13.2), look: v(.1, 1.9, 0), fov: 36, wide: 7.2, room: "out", drag: "orbit", back: "outside", yaw: [-.62, .62], pitch: [-.05, .3] },
  inside: { pos: v(.1, 2.12, -.16), look: v(-.08, 1.66, -3.6), fov: 67, wide: 2.9, room: "in", drag: "turn", back: "outside", yaw: [-1.9, 1.75], pitch: [-.7, .6] },
  tv: { pos: v(0, 1.53, -2.55), look: v(0, 1.508, -3.44), fov: 36, wide: .68, room: "in", drag: "none", back: "inside", yaw: [0, 0], pitch: [0, 0] },
  dnd: { pos: v(1.0, 2.12, -.78), look: v(1.52, 1.4, -1.72), fov: 44, wide: 1.0, room: "in", drag: "orbit", back: "inside", yaw: [-.5, .5], pitch: [-.2, .25] },
  boombox: { pos: v(-1.12, 1.86, -1.98), look: v(-2.2, 1.62, -2.25), fov: 42, wide: .85, room: "in", drag: "orbit", back: "inside", yaw: [-.4, .4], pitch: [-.2, .3] },
  phone: { pos: v(-1.6, 2.02, -.92), look: v(-2.4, 1.95, -.78), fov: 42, wide: .62, room: "in", drag: "orbit", back: "inside", yaw: [-.4, .4], pitch: [-.3, .3] },
  cv: { pos: v(1.5, 2.06, 1.98), look: v(1.63, 1.36, 1.32), fov: 42, wide: .62, room: "out", drag: "orbit", back: "outside", yaw: [-.4, .4], pitch: [-.15, .2] },
};
const DOOR = [v(0, 1.98, 2.6), v(0, 2.0, .5)];

export type Hotspot = { id: View; label: string; at: THREE.Vector3; size: THREE.Vector3; from: View[] };
export const HOTSPOTS: Hotspot[] = [
  { id: "inside", label: "Go inside", at: v(0, 1.75, 0), size: v(1.25, 2.3, .5), from: ["outside"] },
  { id: "cv", label: "My CV", at: v(1.7, 1.42, 1.3), size: v(1.3, .5, .8), from: ["outside"] },
  { id: "tv", label: "Projects", at: v(.08, 1.5, -3.6), size: v(1.35, .95, .6), from: ["inside"] },
  { id: "dnd", label: "FluxDev D&D", at: v(1.55, 1.42, -1.7), size: v(1.25, .5, .95), from: ["inside"] },
  { id: "boombox", label: "A song I like", at: v(-2.24, 1.64, -2.25), size: v(.4, .5, .8), from: ["inside"] },
  { id: "phone", label: "Contact me", at: v(-2.4, 1.95, -.78), size: v(.3, .55, .5), from: ["inside"] },
];

export type WorldEvents = { onProgress(p: number): void; onReady(): void; onView(v: View): void; onMenu(a: import("./tvmenu").TVAction): void; onChannel(open: boolean): void; onHover(id: View | null): void; onPick(id: View): void; onLost(): void };
const ease = (t: number) => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export class World {
  view: View = "outside"; menu: TVMenu; ready = false;
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(36, 1, .05, 90);
  private moon = new THREE.DirectionalLight("#a9cde0", 4.2); private water!: ReturnType<typeof makeWater>; private post!: Post; private raf = 0; private last = 0; private time = 0;
  private lamps: { light: THREE.PointLight; flame: THREE.Object3D; base: number; seed: number }[] = []; private speakers: THREE.Object3D[] = []; private handset?: THREE.Object3D; private rest = v(0, 0, 0);
  private boxes: THREE.Mesh[] = []; private screen!: THREE.Mesh; private ray = new THREE.Raycaster(); private fogColor = new THREE.Color("#122a30"); private tags = new Map<View, HTMLElement>();
  // the camera: a base pose that glides between shots, plus the visitor's own drag on top
  private pos = SHOTS.outside.pos.clone(); private look = SHOTS.outside.look.clone(); private fov = 36; private yaw = 0; private pitch = 0; private yawTo = 0; private pitchTo = 0; private sway = new THREE.Vector2(); private swayTo = new THREE.Vector2();
  private glide: { path: THREE.CurvePath<THREE.Vector3> | THREE.CatmullRomCurve3; look0: THREE.Vector3; mid: boolean; to: View; t: number; dur: number; fov0: number } | null = null;
  private playing = false; private beat = 0; private lift = 0; private slow = 0; private frames = 0; private q: Quality; private fade = 0; private raise = 0; private wall = 0; private size = new THREE.Vector2(1, 1);
  private glows: Glow[] = []; private tier; private fx: Set<string>; private hoverId: View | null = null; private down: { x: number; y: number; yaw: number; pitch: number; moved: boolean; id: number } | null = null; private off: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement, private ev: WorldEvents, private opt: { quality: Quality; reduced: boolean; fx: string }) {
    this.q = opt.quality; this.tier = TIERS[this.q]; this.fx = new Set(opt.fx.split(",").filter((s) => s.startsWith("-")).map((s) => s.slice(1)));
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.r.setPixelRatio(1); this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.25; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.shadowMap.autoUpdate = false;
    this.menu = new TVMenu(this.r.capabilities.getMaxAnisotropy(), opt.reduced); this.menu.onAction = ev.onMenu; this.menu.onChange = (p) => ev.onChannel(!!p);
    for (const k of ["normal", "rough", "ao", "moss", "sss"] as const) FX[k].value = this.fx.has(k) ? 0 : 1; FX.wind.value = opt.reduced ? .25 : 1;
    this.listen(); void this.load().catch((e) => { console.error(e); ev.onLost(); });
  }

  private async load() {
    const base = `${import.meta.env.BASE_URL}scene/`; let done = 0; const step = () => this.ev.onProgress(++done / (TEXTURE_COUNT + 3)), gl = new GLTFLoader();
    const glb = async (n: string) => { const g = await again(() => gl.loadAsync(`${import.meta.env.BASE_URL}models/${n}.glb`)); step(); return g.scene; };
    const [tex, hut, kit] = await Promise.all([loadTextures(base, Math.min(8, this.r.capabilities.getMaxAnisotropy()), step), glb("hut"), glb("nature")]);
    const mats = makeMaterials(tex), s = this.scene; s.background = this.fogColor; s.fog = new THREE.FogExp2(this.fogColor, .034);
    s.environment = this.environment(); s.environmentIntensity = .34; s.add(new THREE.HemisphereLight("#5b8794", "#1a2016", .75));

    const m = this.moon; m.position.set(-14, 14.5, 5.5); m.target.position.set(0, .5, 0); m.castShadow = true; m.shadow.mapSize.setScalar(this.tier.shadow); m.shadow.radius = 3; m.shadow.bias = -.0014; m.shadow.normalBias = .06;
    Object.assign(m.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, near: 2, far: 46 }); s.add(m, m.target);

    const tv = new THREE.MeshBasicMaterial({ map: this.menu.texture, fog: false }); tv.color.setScalar(.92);
    tv.onBeforeCompile = (sh) => { sh.uniforms.uTime = FX.time; sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nuniform float uTime;\n${NOISE}`).replace("#include <map_fragment>", `#include <map_fragment>
      { vec2 e = vMapUv - .5; diffuseColor.rgb *= (.965 + .035 * sin(vMapUv.y * 960. * 1.5708)) * (1. - dot(e, e) * .55) * (.99 + .01 * sin(uTime * 47.)); diffuseColor.rgb += .008 * vec3(.6, .8, 1.);
        vec2 q = abs(e) * vec2(2., 1.5) - vec2(1., .75) + .25; diffuseColor.rgb *= smoothstep(.006, -.006, length(max(q, 0.)) - .245); }   // the tube's round corners`); };
    const pane = windowGlow();
    hut.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const n = (mesh.material as THREE.Material).name;
      mesh.material = n === "TVGlass" ? tv : n === "WindowGlow" ? pane : mats[n] ?? mesh.material; const lit = /^(TVGlass|Window|Flame|Led|WiiSlot|Dial)/.test(n); mesh.castShadow = !lit; mesh.receiveShadow = !lit;
    });
    for (const n of ["CVUnder0", "CVUnder1"]) (hut.getObjectByName(n) as THREE.Mesh).material = mats.BlankPaper; for (const n of ["CV", "CVStone"]) hut.getObjectByName(n)!.position.y += .006;   // clear of the sheets below
    this.screen = hut.getObjectByName("TVScreen") as THREE.Mesh; this.speakers = ["SpeakerL", "SpeakerR"].map((n) => hut.getObjectByName(n)!); this.handset = hut.getObjectByName("Handset"); if (this.handset) this.rest.copy(this.handset.position);
    s.add(hut, plant(kit, mats, this.tier.plants)); if (this.fx.has("shadow")) s.traverse((o) => { o.receiveShadow = false; });

    for (const [name, x, y, z, p] of [["LanternIn", 1.2, 2.5, -1.7, 3.4], ["LanternOut", .86, 2.28, .36, 2.7]] as const) {
      const light = new THREE.PointLight("#ff9c4a", p, 9, 2); light.position.set(x, y, z); s.add(light); this.lamps.push({ light, flame: hut.getObjectByName(`Flame_${name}`)!, base: p, seed: x * 9 });
    }
    const glow = new THREE.PointLight("#9fd8f2", .8, 4, 2); glow.position.set(0, 1.55, -3.0); s.add(glow);   // the television, for the props (the walls have it baked in)

    const w = this.size; this.water = makeWater(Math.max(256, w.x * this.tier.mirror), Math.max(256, w.y * this.tier.mirror), this.tier.samples ? 4 : 0, this.fogColor, .034, m.position.clone().normalize());
    if (this.fx.has("reflection")) this.water.material.uniforms.uReflect.value = 0; if (this.fx.has("noise")) this.water.material.uniforms.uRipple.value = 0; s.add(this.water);

    const hit = new THREE.MeshBasicMaterial({ visible: false });
    for (const h of HOTSPOTS) { const b = new THREE.Mesh(new THREE.BoxGeometry(h.size.x, h.size.y, h.size.z), hit); b.position.copy(h.at); b.userData.id = h.id; b.updateMatrixWorld(); this.boxes.push(b); }

    const warm = (k: number) => new THREE.Color("#ff8a35").multiplyScalar(k);
    this.glows = [{ at: v(.86, 2.28, .36), color: warm(.55) }, { at: v(-1.55, 2.0, .35), color: warm(.42) }, { at: v(1.55, 2.0, .35), color: warm(.30) }, { at: v(0, 1.5, .5), color: new THREE.Color("#7fc7e8").multiplyScalar(.30) }];
    this.post = new Post(this.r, this.tier, m, this.fogColor, this.glows);
    this.post.fogOn = !this.fx.has("fog"); this.post.bloomOn = !this.fx.has("bloom"); this.resize(true);
    this.menu.update(0); s.updateMatrixWorld(true); this.r.shadowMap.needsUpdate = true; await this.r.compileAsync(s, this.cam).catch(() => {}); step();
    this.ready = true; this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); this.ev.onReady();
  }

  /** What shiny things reflect: a dim teal sky, a dark floor, and a few warm and cool lamps. */
  private environment() {
    const s = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec3 p; void main(){ gl_FragColor = vec4(mix(vec3(.015,.018,.012), vec3(.11,.22,.27), smoothstep(-.25, .8, p.y)), 1.); }" }));
    s.add(ball); const lamp = (x: number, y: number, z: number, w: number, h: number, c: string, k: number) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); q.position.set(x, y, z); q.lookAt(0, 0, 0); s.add(q); };
    lamp(4, 4, 1, 1.6, 1.6, "#ffb066", 5); lamp(-5, 3, 3, 1.4, 2, "#ff9a4a", 3); lamp(0, 1, -7, 3, 2.2, "#a8def5", 2); lamp(-3, 7, -4, 2.5, 2.5, "#bfe0f0", 2);
    const g = new THREE.PMREMGenerator(this.r), t = g.fromScene(s, .03).texture; g.dispose(); return t;
  }

  // ------------------------------------------------------------ moving about
  private fit(shot: Shot) {   // widen first, then step back, until `wide` metres fit across
    const a = this.size.x / this.size.y, d = shot.pos.distanceTo(shot.look), need = 2 * Math.atan(shot.wide / 2 / d / a) * THREE.MathUtils.RAD2DEG, fov = Math.max(shot.fov, Math.min(need, shot.drag === "none" ? shot.fov : 74)), across = 2 * d * Math.tan((fov / 2) * THREE.MathUtils.DEG2RAD) * a;
    const k = Math.max(1, Math.min(shot.room === "in" ? 2.4 : 1.6, shot.wide / across)); const pos = shot.look.clone().lerp(shot.pos, k), look = shot.look.clone(); if (shot === SHOTS.tv && a > 1.35) { pos.x += .1; look.x += .1; }   // room for the Wii beside the set
    return { fov, pos, look };
  }
  goto(to: View) {
    if (!this.ready || (to === this.view && !this.glide)) return;
    const shot = SHOTS[to], f = this.fit(shot), from = this.eye(), cross = SHOTS[this.view].room !== shot.room; this.menu.active = to === "tv"; if (to !== "tv") this.menu.leave();
    const pts = [from.pos, ...(cross ? (shot.room === "in" ? DOOR : [...DOOR].reverse()) : []), f.pos].filter((p, i, a) => !i || p.distanceTo(a[i - 1]) > .15); if (pts.length < 2) pts.push(f.pos.clone().addScalar(.001));
    const path = new THREE.CatmullRomCurve3(pts, false, "centripetal"); this.look.copy(from.look); this.pos.copy(from.pos); this.yaw = this.yawTo = this.pitch = this.pitchTo = 0;
    this.glide = { path, look0: from.look.clone(), mid: cross, to, t: 0, dur: this.opt.reduced ? .001 : Math.min(3.4, .95 + path.getLength() * .19), fov0: this.fov }; if (this.opt.reduced) this.fade = 0;
    this.view = to; this.setHover(null); this.ev.onView(to);
  }
  back() { if (this.view === "tv" && this.menu.key("Escape")) return; this.goto(SHOTS[this.view].back); }
  /** Where the camera really is, drag included, so a glide starts from what is on screen. */
  private eye() { const d = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion), k = Math.max(.6, this.pos.distanceTo(this.look)); return { pos: this.cam.position.clone(), look: this.cam.position.clone().addScaledVector(d, k) }; }

  private place(dt: number) {
    const g = this.glide, shot = SHOTS[this.view];
    if (g) {
      g.t = Math.min(1, g.t + dt / g.dur); const e = ease(g.t), f = this.fit(SHOTS[g.to]); g.path.getPointAt(e, this.pos);
      const l = g.mid ? THREE.MathUtils.smoothstep(e, SHOTS[g.to].room === "in" ? .1 : .35, .95) : e, a = g.look0.clone().sub(this.pos).normalize(), b = f.look.clone().sub(this.pos), len = b.length();   // turn the head at an even rate
      const q0 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(v(0, 0, 0), a, v(0, 1, 0))), q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(v(0, 0, 0), b.normalize(), v(0, 1, 0)));
      this.look.copy(this.pos).addScaledVector(v(0, 0, -1).applyQuaternion(q0.slerp(q1, l)), len); this.fov = THREE.MathUtils.lerp(g.fov0, f.fov, e); if (g.t >= 1) this.glide = null;
    } else { const f = this.fit(shot); this.pos.copy(f.pos); this.look.copy(f.look); this.fov = f.fov; }
    const k = 1 - Math.exp(-dt * 9); this.yaw += (this.yawTo - this.yaw) * k; this.pitch += (this.pitchTo - this.pitch) * k; this.sway.lerp(this.swayTo, 1 - Math.exp(-dt * 3.5));
    const c = this.cam, drift = this.opt.reduced || this.view === "tv" ? 0 : 1, px = this.sway.x * .035 * drift, py = this.sway.y * .02 * drift; c.position.copy(this.pos);
    if (shot.drag === "turn") { const d = this.look.clone().sub(this.pos), s = new THREE.Spherical().setFromVector3(d); s.theta -= this.yaw + px * 1.5; s.phi = THREE.MathUtils.clamp(s.phi - this.pitch + py, .5, 2.6); c.lookAt(d.setFromSpherical(s).add(this.pos)); }
    else { const d = this.pos.clone().sub(this.look), s = new THREE.Spherical().setFromVector3(d); s.theta -= this.yaw + px; s.phi = Math.min(s.phi - this.pitch + py, 1.6); c.position.copy(this.look).add(d.setFromSpherical(s)); c.position.y = Math.max(.35, c.position.y); c.lookAt(this.look); }
    // on a narrow screen the card sits at the bottom, so slide the picture up to keep the object in sight above it
    const up = this.size.x < 700 && (this.view === "phone" || this.view === "dnd" || this.view === "boombox") ? .17 : 0; this.raise += (up - this.raise) * (this.opt.reduced ? 1 : 1 - Math.exp(-dt * 4));
    if (this.raise > .001) c.setViewOffset(this.size.x, this.size.y, 0, this.raise * this.size.y, this.size.x, this.size.y); else if (c.view) c.clearViewOffset();
    c.fov = this.fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  // ------------------------------------------------------------ pointer and keys
  private uv(e: PointerEvent) { const b = this.canvas.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); }
  private under(p: THREE.Vector2): View | null {
    this.ray.setFromCamera(p, this.cam);
    if (this.view === "tv") { const h = this.ray.intersectObject(this.screen, false)[0]; if (h?.uv) { this.canvas.style.cursor = this.menu.point(h.uv.x, h.uv.y) ? "pointer" : "default"; } else { this.menu.leave(); this.canvas.style.cursor = "default"; } return null; }
    const h = this.ray.intersectObjects(this.boxes.filter((b) => HOTSPOTS.find((s) => s.id === b.userData.id)!.from.includes(this.view) || b.userData.id === this.view), false)[0]; return (h?.object.userData.id as View) ?? null;
  }
  private setHover(id: View | null) { if (id !== this.hoverId) { this.hoverId = id; this.ev.onHover(id); } }
  private listen() {
    const c = this.canvas, on = <K extends keyof HTMLElementEventMap>(t: EventTarget, n: K | string, f: (e: never) => void, o?: AddEventListenerOptions) => { t.addEventListener(n, f as EventListener, o); this.off.push(() => t.removeEventListener(n, f as EventListener, o)); };
    on(c, "pointerdown", (e: PointerEvent) => { if (!this.ready || this.down) return; try { c.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } this.down = { x: e.clientX, y: e.clientY, yaw: this.yawTo, pitch: this.pitchTo, moved: false, id: e.pointerId }; if (this.view === "tv") this.under(this.uv(e)); });
    on(c, "pointermove", (e: PointerEvent) => {
      if (!this.ready) return; const p = this.uv(e), d = this.down; if (e.pointerType === "mouse") this.swayTo.copy(p);
      if (d && d.id === e.pointerId) {
        const dx = e.clientX - d.x, dy = e.clientY - d.y, shot = SHOTS[this.view]; if (Math.hypot(dx, dy) > 7) d.moved = true;
        if (d.moved && !this.glide && shot.drag !== "none") { const k = (shot.drag === "turn" ? 2.1 : 1.5) / Math.min(900, c.clientWidth), s = shot.drag === "turn" ? -1 : 1; this.yawTo = THREE.MathUtils.clamp(d.yaw + dx * k * s, ...shot.yaw); this.pitchTo = THREE.MathUtils.clamp(d.pitch + dy * k * (shot.drag === "turn" ? 1 : 1) * .8, ...shot.pitch); c.style.cursor = "grabbing"; }
        return;
      }
      const id = this.glide ? null : this.under(p); if (this.view !== "tv") c.style.cursor = id ? "pointer" : "grab"; this.setHover(id === this.view ? null : id);
    });
    const up = (e: PointerEvent) => { const d = this.down; if (!d || d.id !== e.pointerId) return; this.down = null; if (d.moved || e.type === "pointercancel" || !this.ready) return; const id = this.under(this.uv(e)); if (this.view === "tv") { if (!this.glide) this.menu.press(); if (e.pointerType !== "mouse") this.menu.leave(); } else if (id) this.ev.onPick(id); };
    on(c, "pointerup", up); on(c, "pointercancel", up); on(c, "pointerleave", () => { this.setHover(null); this.menu.leave(); this.swayTo.set(0, 0); });
    on(c, "webglcontextlost", (e: Event) => { e.preventDefault(); cancelAnimationFrame(this.raf); this.ready = false; this.ev.onLost(); });
    on(document, "visibilitychange", () => { cancelAnimationFrame(this.raf); if (!document.hidden && this.ready) { this.last = performance.now(); this.slow = this.frames = 0; this.raf = requestAnimationFrame(this.tick); } });
    const ro = new ResizeObserver(() => this.resize()); ro.observe(c); this.off.push(() => ro.disconnect());
  }
  turnHead(dx: number, dy: number) { const s = SHOTS[this.view]; if (s.drag === "none") return; const k = s.drag === "turn" ? 1 : -1; this.yawTo = THREE.MathUtils.clamp(this.yawTo + dx * .22 * k, ...s.yaw); this.pitchTo = THREE.MathUtils.clamp(this.pitchTo + dy * .12, ...s.pitch); }

  // ------------------------------------------------------------ what the page tells the scene
  setTag(id: View, el: HTMLElement | null) { if (el) this.tags.set(id, el); else this.tags.delete(id); }
  setPlaying(on: boolean) { this.playing = on; }
  get quality() { return this.q; }

  private resize(force = false) {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight; if (!force && w === this.size.x && h === this.size.y) return;
    this.size.set(w, h); const k = Math.min(this.tier.ratio, Math.max(1, devicePixelRatio)); this.r.setSize(Math.round(w * k), Math.round(h * k), false);
    this.cam.aspect = w / h; this.menu.setCompact(w < 640); if (this.post) { this.post.setSize(w, h, k); this.water.getRenderTarget().setSize(Math.max(256, Math.round(w * this.tier.mirror)), Math.max(256, Math.round(h * this.tier.mirror))); }
  }
  /** Slow frames for two seconds of real time: drop a level, or straight to the lowest when it is hopeless. */
  private pace(dt: number) {
    this.wall += dt; if (this.q === "low" || this.wall < 2.5 || this.fx.has("auto")) return; this.frames++; this.slow += dt; if (this.slow < 2) return;
    const fps = this.frames / this.slow; this.slow = this.frames = 0; if (fps >= 34) return;
    this.q = this.q === "high" && fps > 14 ? "medium" : "low"; const old = this.post; this.tier = { ...TIERS[this.q], shadow: this.tier.shadow, plants: this.tier.plants };
    this.post = new Post(this.r, this.tier, this.moon, this.fogColor, this.glows); this.post.fogOn = old.fogOn; this.post.bloomOn = old.bloomOn; old.dispose(); this.resize(true);
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick); const dt = Math.min(.05, (now - this.last) / 1000), real = (now - this.last) / 1000; this.last = now; this.step(dt); this.pace(real);
  };
  private step(dt: number) {
    this.time += dt; const t = this.time; FX.time.value = t; this.water.material.uniforms.uTime.value = this.opt.reduced ? 0 : t; this.fade = Math.min(1, this.fade + dt * (this.opt.reduced ? 4 : .8));
    this.menu.update(dt); this.place(dt);
    for (const l of this.lamps) { const f = this.opt.reduced ? 1 : 1 + .07 * Math.sin(t * 9.1 + l.seed) * Math.sin(t * 3.3 + l.seed) + .04 * Math.sin(t * 21 + l.seed); l.light.intensity = l.base * f; l.flame?.scale.set(1, .92 + f * .1, 1); }
    this.beat = this.playing && !this.opt.reduced ? this.beat + dt : 0; const pulse = this.beat ? Math.max(0, Math.sin(this.beat * Math.PI * 4)) ** 3 : 0; for (const s of this.speakers) s?.scale.set(1 + pulse * .07, 1 + pulse * .07, 1 + pulse * .5);
    const up = this.view === "phone" ? 1 : 0; this.lift += (up - this.lift) * (1 - Math.exp(-dt * 6)); if (this.handset) { this.handset.position.set(this.rest.x, this.rest.y + this.lift * .055, this.rest.z + this.lift * .05); this.handset.rotation.z = this.lift * .35; }
    const inside = SHOTS[this.view].room === "in" && this.cam.position.z < .1; this.water.visible = !(inside && (this.view === "tv" || this.view === "boombox" || this.view === "dnd"));
    this.post.render(this.scene, this.cam, t, { bloom: this.view === "tv" ? .16 : .5, vignette: this.view === "tv" ? .5 : 1, fade: this.fade }); this.tagsMove();
  }

  /** Labels follow their objects; ones out of sight wait at the edge of the screen, pointing the way. */
  private tagsMove() {
    const { x: W, y: H } = this.size, p = v(0, 0, 0), stacked: [string, number][] = [];
    for (const h of HOTSPOTS) {
      const el = this.tags.get(h.id); if (!el) continue; const show = !this.glide && h.from.includes(this.view); if (el.dataset.on !== String(show)) el.dataset.on = String(show); if (!show) continue;
      p.copy(h.at); p.y += h.id === "inside" ? .1 : h.size.y / 2 + .06; p.applyMatrix4(this.cam.matrixWorldInverse); const behind = p.z > -.05, sx = behind ? Math.sign(p.x || 1) * 9 : 0; p.applyMatrix4(this.cam.projectionMatrix);
      const half = el.offsetWidth / 2 + 14, X = behind ? (sx > 0 ? W : 0) : (p.x * .5 + .5) * W, Y = behind ? H * .5 : (-p.y * .5 + .5) * H, x = Math.min(W - half, Math.max(half, X)), edge = X < half || X > W - half; let y = Math.min(H - 96, Math.max(edge ? 128 : 84, Y));
      const side = X < half - 30 ? "left" : X > W - half + 30 ? "right" : "none"; if (el.dataset.side !== side) el.dataset.side = side; if (side !== "none") { for (const [s, Y0] of stacked) if (s === side && Math.abs(Y0 - y) < 46) y = Y0 + 46; stacked.push([side, y]); } el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  dispose() { cancelAnimationFrame(this.raf); this.off.forEach((f) => f()); this.post?.dispose(); this.water?.dispose(); this.scene.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); }); this.r.dispose(); }
}
