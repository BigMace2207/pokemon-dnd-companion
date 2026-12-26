import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { again, FX, loadTextures, makeMaterials, NOISE, TEXTURE_COUNT, unpack, unzip } from "./materials";
import { makeWater } from "./water";
import { plant } from "./nature";
import { Post, type Glow, type Tier } from "./post";
import { TVMenu } from "./tvmenu";
import { QuireBook } from "./quirebook";
import { Vfx } from "./vfx";
import { sound, type Sound } from "../sound";
import { QUOTES } from "../data";
import type { Studio } from "./studio";

/** Projects with an object of their own in the hut, by their id in data.ts. */
export type Prop = "quire" | "wandering" | "brain" | "nova" | "xr";
export type View = "outside" | "inside" | "tv" | "dnd" | "boombox" | "phone" | "cv" | "letter" | "devlog" | "quotes" | Prop;
/** Things that just do something when you touch them. */
export type Toy = "rod" | "bell" | "chair" | "stove";
export type Spot = View | Toy;
const TOYS: string[] = ["rod", "bell", "chair", "stove"]; export const isToy = (id: Spot): id is Toy => TOYS.includes(id);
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
  quire: { pos: v(-1.02, 2.3, -2.72), look: v(-1.14, 1.64, -3.38), fov: 38, wide: .66, room: "in", drag: "orbit", back: "inside", yaw: [-.45, .45], pitch: [-.2, .2] },
  wandering: { pos: v(-1.5, 2.3, -2.72), look: v(-1.6, 2.28, -3.92), fov: 40, wide: .9, room: "in", drag: "orbit", back: "inside", yaw: [-.35, .35], pitch: [-.2, .2] },
  brain: { pos: v(-1.02, 1.95, -.72), look: v(-1.92, .98, -1.66), fov: 42, wide: .95, room: "in", drag: "orbit", back: "inside", yaw: [-.4, .4], pitch: [-.15, .2] },
  nova: { pos: v(-.42, 1.68, -2.78), look: v(-.62, 1.3, -3.55), fov: 36, wide: .5, room: "in", drag: "orbit", back: "inside", yaw: [-.5, .5], pitch: [-.2, .3] },
  xr: { pos: v(1.32, 2.02, -.72), look: v(2.34, 1.9, -.46), fov: 42, wide: .66, room: "in", drag: "orbit", back: "inside", yaw: [-.35, .35], pitch: [-.2, .2] },
  letter: { pos: v(-.42, 1.86, 1.42), look: v(-.84, 1.5, .1), fov: 40, wide: .62, room: "out", drag: "orbit", back: "outside", yaw: [-.4, .4], pitch: [-.2, .2] },
  devlog: { pos: v(1.28, 1.98, 2.02), look: v(1.33, 1.38, 1.5), fov: 40, wide: .5, room: "out", drag: "orbit", back: "outside", yaw: [-.4, .4], pitch: [-.15, .2] },
  quotes: { pos: v(-1.32, 2.12, -1.3), look: v(-2.42, 2.12, -1.42), fov: 42, wide: .8, room: "in", drag: "orbit", back: "inside", yaw: [-.35, .35], pitch: [-.2, .2] },
};
const TV_FULL = .92, TV_IDLE = .58;   // how bright the television is when you're at it, and from across the room
const DRY: View[] = ["tv", "boombox", "quire", "wandering", "brain", "nova"];   // no window in the picture, so the water needn't be drawn
const ARRIVE = v(-4.6, 3.5, 20.5);   // where the first glide starts
const DOOR = [v(0, 1.98, 2.6), v(0, 2.0, .5)];

/** `minor` ones show a brass tack until pointed at, so the room isn't papered with labels. */
export type Hotspot = { id: Spot; label: string; at: THREE.Vector3; size: THREE.Vector3; from: View[]; minor?: boolean };
export const HOTSPOTS: Hotspot[] = [
  { id: "inside", label: "Go inside", at: v(0, 1.75, 0), size: v(1.25, 2.3, .5), from: ["outside"] },
  { id: "cv", label: "My CV", at: v(1.7, 1.42, 1.3), size: v(1.3, .5, .8), from: ["outside"] },
  { id: "letter", label: "Post a letter", at: v(-.86, 1.5, .12), size: v(.34, .42, .24), from: ["outside"], minor: true },
  { id: "devlog", label: "Devlog", at: v(1.33, 1.4, 1.5), size: v(.26, .12, .22), from: ["outside"], minor: true },
  { id: "bell", label: "Ring the bell", at: v(-.86, 2.12, .2), size: v(.32, .56, .32), from: ["outside"], minor: true },
  { id: "chair", label: "Rock the chair", at: v(-1.82, 1.12, .98), size: v(.76, 1.15, .9), from: ["outside"], minor: true },
  { id: "rod", label: "Cast the line", at: v(-.72, 1.06, 4.72), size: v(.62, .95, 1.0), from: ["outside"], minor: true },
  { id: "tv", label: "Projects", at: v(.12, 1.5, -3.6), size: v(1.1, .95, .6), from: ["inside"] },
  { id: "quire", label: "Quire", at: v(-1.2, 1.68, -3.36), size: v(.58, .4, .5), from: ["inside"] },
  { id: "dnd", label: "FluxDev D&D", at: v(1.55, 1.42, -1.7), size: v(1.25, .5, .95), from: ["inside"] },
  { id: "boombox", label: "A song I like", at: v(-2.24, 1.64, -2.25), size: v(.4, .5, .8), from: ["inside"] },
  { id: "phone", label: "Contact me", at: v(-2.4, 1.95, -.78), size: v(.3, .55, .5), from: ["inside"] },
  { id: "wandering", label: "Wandering", at: v(-1.72, 2.3, -3.92), size: v(.84, .54, .14), from: ["inside"], minor: true },
  { id: "brain", label: "Second Brain", at: v(-2.0, .9, -1.66), size: v(.88, .66, .52), from: ["inside"], minor: true },
  { id: "nova", label: "Fluxdev Nova", at: v(-.66, 1.28, -3.55), size: v(.38, .38, .38), from: ["inside"], minor: true },
  { id: "xr", label: "Medical Assets", at: v(2.36, 1.93, -.42), size: v(.24, .52, .44), from: ["inside"], minor: true },
  ...(QUOTES.length ? [{ id: "quotes", label: "What people have said", at: v(-2.42, 2.12, -1.42), size: v(.12, .48, .68), from: ["inside"], minor: true } as Hotspot] : []),
  { id: "stove", label: "Open the stove", at: v(1.93, 1.0, -3.4), size: v(.62, .8, .56), from: ["inside"], minor: true },
];

export type WorldEvents = { onProgress(p: number): void; onReady(): void; onView(v: View): void; onArrive(v: View): void; onMenu(a: import("./tvmenu").TVAction): void; onChannel(id: string | null): void; onHover(id: Spot | null): void; onPick(id: Spot): void; onLost(): void };
/** How far the chair's lowest point of its curved rockers is above its origin when it is tipped by a: it is held at that height, so it rolls on the boards (the proudest of which stand 6 mm above the rest). */
const rocker = (a: number) => .033 * Math.cos(a) - Math.sin(a) ** 2 / (1.12 * Math.cos(a));
/** A swing that can't be pushed past `most`, however often it is knocked. */
const capped = (a: number, most: number) => most * Math.tanh(a / most);
const ease = (t: number) => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export class World {
  view: View = "outside"; menu: TVMenu; ready = false;
  readonly r: THREE.WebGLRenderer; private scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(36, 1, .05, 90);
  private moon = new THREE.DirectionalLight("#a9cde0", 4.2); private water!: ReturnType<typeof makeWater>; post!: Post; private raf = 0; private last = 0; private time = 0;
  private lamps: { light: THREE.PointLight; flame: THREE.Object3D; base: number; seed: number; out: boolean }[] = []; private porch = 1; private speakers: THREE.Object3D[] = []; private handset?: THREE.Object3D; private rest = v(0, 0, 0);
  private boxes: THREE.Mesh[] = []; private screen!: THREE.Mesh; private ray = new THREE.Raycaster(); private fogColor = new THREE.Color("#122a30"); private tags = new Map<Spot, HTMLElement>();
  // the camera: a base pose that glides between shots, plus the visitor's own drag on top
  private pos = SHOTS.outside.pos.clone(); private look = SHOTS.outside.look.clone(); private fov = 36; private yaw = 0; private pitch = 0; private yawTo = 0; private pitchTo = 0; private sway = new THREE.Vector2(); private swayTo = new THREE.Vector2();
  private glide: { path: THREE.CurvePath<THREE.Vector3> | THREE.CatmullRomCurve3; look0: THREE.Vector3; mid: boolean; to: View; t: number; dur: number; fov0: number } | null = null;
  private playing = false; private beat = 0; private lift = 0; private slow = 0; private frames = 0; private q: Quality; private fade = 0; private raise = 0; private aside = 0; private wall = 0; private size = new THREE.Vector2(1, 1);
  // moving parts: each has a resting pose and a value the frame loop eases or swings
  private parts = new Map<string, { o: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }>(); private door = 0; private doorTo = 0; private lid = 0; private cab = 0; private stoveTo = 0; private stove = 0; private sheet = 0; private log = 0;
  private swings: Record<"bell" | "chair", { a: number; v: number }> = { bell: { a: 0, v: 0 }, chair: { a: 0, v: 0 } }; private cast = 9; private from = v(0, 0, 0); private rings: { m: THREE.Mesh; t: number; size: number }[] = []; private string!: THREE.Line; private fire?: THREE.PointLight; private spin = 0;
  private book!: QuireBook; private air!: Vfx; private reels: THREE.Object3D[] = []; private needle?: THREE.Object3D; private needle0 = 0; private cone0 = 0; private wind = 0; private tube?: THREE.MeshBasicMaterial; private drops = 3; private roll = 9; private rolled = false; private hung: { o: THREE.Object3D[]; hook: THREE.Vector3; from: THREE.Vector3[]; k: number; lamp: number }[] = []; private fish!: THREE.Group; private leap = 0; private next = 6;
  private gone = false; dim = 1; private swamp?: THREE.Group;   // how bright the lamps are, and the plants: the studio puts one out and sinks the other
  studio: Studio | null = null;   // while it is up, it draws the picture
  paused = false;   // the phone's own television screen is covering the scene
  private glows: Glow[] = []; private tier; private fx: Set<string>; private hoverId: Spot | null = null; private down: { x: number; y: number; yaw: number; pitch: number; moved: boolean; id: number } | null = null; private off: (() => void)[] = [];

  constructor(readonly canvas: HTMLCanvasElement, private ev: WorldEvents, private opt: { quality: Quality; reduced: boolean; fx: string; start: View }) {
    this.q = opt.quality; this.tier = TIERS[this.q]; this.fx = new Set(opt.fx.split(",").filter((s) => s.startsWith("-")).map((s) => s.slice(1)));
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.r.setPixelRatio(1); this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.25; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.shadowMap.autoUpdate = false;
    this.menu = new TVMenu(opt.reduced, "set", this.r.capabilities.getMaxAnisotropy()); this.menu.onAction = ev.onMenu; this.menu.onChange = (p) => ev.onChannel(p?.id ?? null);
    for (const k of ["normal", "rough", "ao", "moss", "sss"] as const) FX[k].value = this.fx.has(k) ? 0 : 1; FX.wind.value = opt.reduced ? .25 : 1;
    this.listen(); void this.load().catch((e) => { console.error(e); ev.onLost(); });
  }

  private async load() {
    const base = `${import.meta.env.BASE_URL}scene/`; let done = 0; const step = () => this.ev.onProgress(++done / (TEXTURE_COUNT + 3)), gl = new GLTFLoader();
    const glb = async (n: string) => { const g = await again(async () => gl.parseAsync(unpack(await unzip(`${import.meta.env.BASE_URL}models/${n}.pack.gz`)), "")); step(); return g.scene; };
    const [{ tex, later }, hut, kit] = await Promise.all([loadTextures(base, Math.min(8, this.r.capabilities.getMaxAnisotropy()), this.q === "low", step), glb("hut"), glb("nature")]);
    const mats = makeMaterials(tex), s = this.scene; s.background = this.fogColor; s.fog = new THREE.FogExp2(this.fogColor, .034);
    s.environment = this.environment(); s.environmentIntensity = .34; s.add(new THREE.HemisphereLight("#5b8794", "#1a2016", .75));

    const m = this.moon; m.position.set(-14, 14.5, 5.5); m.target.position.set(0, .5, 0); m.castShadow = true; m.shadow.mapSize.setScalar(this.tier.shadow); m.shadow.radius = 3; m.shadow.bias = -.0014; m.shadow.normalBias = .06;
    Object.assign(m.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, near: 2, far: 46 }); s.add(m, m.target);

    const tv = new THREE.MeshBasicMaterial({ map: this.menu.texture, fog: false }); tv.color.setScalar(TV_IDLE); this.tube = tv;
    tv.onBeforeCompile = (sh) => { sh.uniforms.uTime = FX.time; sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nuniform float uTime;\n${NOISE}`).replace("#include <map_fragment>", `#include <map_fragment>
      { vec2 e = vMapUv - .5; diffuseColor.rgb *= (.965 + .035 * sin(vMapUv.y * 960. * 1.5708)) * (1. - dot(e, e) * .55) * (.99 + .01 * sin(uTime * 47.)); diffuseColor.rgb += .008 * vec3(.6, .8, 1.);
        vec2 q = abs(e) * vec2(2., 1.5) - vec2(1., .75) + .25; diffuseColor.rgb *= smoothstep(.006, -.006, length(max(q, 0.)) - .245); }   // the tube's round corners`); };
    hut.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const n = (mesh.material as THREE.Material).name;
      mesh.material = n === "TVGlass" ? tv : ((mesh.name.startsWith("Static_") || mesh.parent?.name.startsWith("Static_")) && mats[`${n}Baked`]) || (mats[n] ?? mesh.material); const lit = /^(TVGlass|Glass|Flame|Ember|Led|WiiSlot|Dial|Fairy)/.test(n); mesh.castShadow = !lit; mesh.receiveShadow = !lit;
    });
    for (const n of ["CVUnder0", "CVUnder1"]) (hut.getObjectByName(n) as THREE.Mesh).material = mats.BlankPaper; for (const [n, up] of [["CV", .006], ["CVStone", .0098], ["D20", .0014], ["D20b", .0014]] as const) hut.getObjectByName(n)!.position.y += up;   // clear of the sheets below
    this.screen = hut.getObjectByName("TVScreen") as THREE.Mesh; this.speakers = ["SpeakerL", "SpeakerR"].map((n) => hut.getObjectByName(n)!); this.handset = hut.getObjectByName("Handset"); if (this.handset) this.rest.copy(this.handset.position);
    for (const n of ["Door", "ChestLid", "CabinetDoor", "StoveDoor", "RockingChair", "Bell", "Boat", "Rod", "Bobber", "Orb0", "Orb1", "Orb2", "Pendulum", "CV", "CVStone", "D20", "D20b", "LogCover", "LetterFlap", "Letter"]) { const o = hut.getObjectByName(n); if (o) this.parts.set(n, { o, q: o.quaternion.clone(), p: o.position.clone() }); }
    const board = hut.getObjectByName("Pinboard"); if (board) board.visible = QUOTES.length > 0; const mail = this.parts.get("Letter"); if (mail) mail.o.visible = false;
    hut.updateMatrixWorld(true); const tip = hut.getObjectByName("RodTip"); if (tip) this.parts.get("Rod")?.o.attach(tip);
    this.string = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(17 * 3), 3)), new THREE.LineBasicMaterial({ color: "#aebdb8", transparent: true, opacity: .26 })); this.string.frustumCulled = false; s.add(this.string);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.RingGeometry(.88, 1, 48), new THREE.MeshBasicMaterial({ color: "#a9cdd2", transparent: true, opacity: 0, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.visible = false; m.userData.nocollide = true; s.add(m); this.rings.push({ m, t: 9, size: 1 }); }
    this.book = new QuireBook(mats); s.add(this.book.group); this.air = new Vfx(this.q === "low", this.opt.reduced); this.book.spark = this.air.sparks; this.cone0 = this.speakers[0]?.position.z ?? 0;
    this.reels = ["ReelL", "ReelR"].map((n) => hut.getObjectByName(n)!).filter(Boolean); this.needle = hut.getObjectByName("Needle"); this.needle0 = this.needle?.position.x ?? 0;
    this.fish = new THREE.Group(); this.fish.name = "Fish"; const skin = new THREE.MeshStandardMaterial({ color: "#8b9b96", roughness: .3, metalness: .35, side: THREE.DoubleSide }), body = new THREE.Mesh(new THREE.LatheGeometry([[0, -.15], [.011, -.14], [.024, -.09], [.040, -.03], [.045, .03], [.036, .085], [.018, .125], [0, .14]].map(([r, y]) => new THREE.Vector2(r, y)), 16).rotateZ(-Math.PI / 2).scale(1, 1, .55), skin);
    const fin = (p: number[][]) => { const g = new THREE.ShapeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)))), n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, .8, .6); return new THREE.Mesh(g, skin); };   // lit from above like the back, or a flat fin is black at night
    this.fish.add(body, fin([[-.13, 0], [-.215, .06], [-.185, 0], [-.21, -.055]]), fin([[.03, .04], [-.035, .072], [-.055, .03]])); this.fish.visible = false; s.add(this.fish);
    this.swamp = plant(kit, mats, this.tier.plants); s.add(hut, this.swamp); if (this.fx.has("shadow")) s.traverse((o) => { o.receiveShadow = false; });

    for (const [name, x, y, z, p] of [["LanternIn", 1.2, 2.5, -1.7, 3.4], ["LanternOut", .86, 2.28, .36, 3.8], ["LanternBed", -1.95, 2.55, -2.42, 2.6], ["LanternPorch", -2.62, 1.555, .5, 2.2]].slice(0, this.q === "low" ? 3 : 4) as [string, number, number, number, number][]) {
      const light = new THREE.PointLight("#ff9c4a", p, 9, 2); light.position.set(x, y, z); s.add(light); this.lamps.push({ light, flame: hut.getObjectByName(`Flame_${name}`)!, base: p, seed: x * 9, out: name === "LanternOut" || name === "LanternPorch" });
    }
    // three of the lanterns hang, so they stir a little in the draught, each with its light
    for (const [name, drop, k] of [["LanternIn", .45, 1], ["LanternOut", .32, 1.6], ["LanternBed", .9, .5]] as const) { const a = hut.getObjectByName(name), f = hut.getObjectByName(`Flame_${name}`), i = ["LanternIn", "LanternOut", "LanternBed"].indexOf(name); if (a && f) this.hung.push({ o: [a, f], hook: a.position.clone().add(v(0, drop, 0)), from: [a.position.clone(), f.position.clone()], k, lamp: i }); }
    const glow = new THREE.PointLight("#9fd8f2", .8, 4, 2); glow.position.set(0, 1.55, -3.0); s.add(glow);   // the television, for the props (the walls have it baked in)
    if (this.q !== "low") { this.fire = new THREE.PointLight("#ff6a24", .8, 3, 2); this.fire.position.set(1.93, .98, -3.02); s.add(this.fire); }

    const w = this.size; this.water = makeWater(Math.max(256, w.x * this.tier.mirror), Math.max(256, w.y * this.tier.mirror), this.tier.samples ? 4 : 0, this.fogColor, .034, m.position.clone().normalize());
    if (this.fx.has("reflection")) this.water.material.uniforms.uReflect.value = 0; if (this.fx.has("noise")) this.water.material.uniforms.uRipple.value = 0; s.add(this.water);

    const hit = new THREE.MeshBasicMaterial({ visible: false });
    for (const h of HOTSPOTS) { const b = new THREE.Mesh(new THREE.BoxGeometry(h.size.x, h.size.y, h.size.z), hit); b.position.copy(h.at); b.userData.id = h.id; b.updateMatrixWorld(); this.boxes.push(b); }

    const warm = (k: number) => new THREE.Color("#ff8a35").multiplyScalar(k);
    this.glows = [{ at: v(.86, 2.28, .36), color: warm(.55) }, { at: v(-1.55, 2.0, .3), color: warm(.16) }, { at: v(1.55, 2.0, .3), color: warm(.13) }, { at: v(-2.62, 1.55, .5), color: warm(.22) }, { at: v(2.8, 1.95, -1.9), color: warm(.12) }];
    this.post = new Post(this.r, this.tier, m, this.fogColor, this.glows); this.post.air = this.fx.has("air") ? null : this.air;
    this.post.fogOn = !this.fx.has("fog"); this.post.bloomOn = !this.fx.has("bloom"); this.resize(true);
    this.menu.update(0); s.updateMatrixWorld(true); this.r.shadowMap.needsUpdate = true; 
    // compiled for the picture the scene is really drawn into: for the screen itself they'd be different programs, and the right ones would then hold up the first frame
    this.r.setRenderTarget(this.post.scene); const built = this.r.compileAsync(s, this.cam); this.r.setRenderTarget(null); await built.catch(() => {}); step();
    this.ready = true; const at = this.opt.start; if (at !== "outside") { this.view = at; this.menu.active = at === "tv"; this.ev.onView(at); this.ev.onArrive(at); } else if (!this.opt.reduced) { const f = this.fit(SHOTS.outside); this.pos.copy(ARRIVE); this.look.copy(f.look); this.glide = { path: new THREE.CatmullRomCurve3([ARRIVE, ARRIVE.clone().lerp(f.pos, .55).add(v(-.5, -.3, 0)), f.pos]), look0: f.look.clone(), mid: false, to: "outside", t: 0, dur: 3.6, fov0: f.fov + 6 }; }
    this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); this.ev.onReady(); later().catch(() => { /* the flat colours stay */ });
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
    const inside = shot.room === "in", room = (c: "x" | "z", lo: number, hi: number) => { const s = shot.pos[c] - shot.look[c]; return Math.abs(s) < .01 ? 9 : ((s > 0 ? hi : lo) - shot.look[c]) / s; };   // how far back the walls and the shut door allow
    const k = Math.max(1, Math.min(inside ? Math.min(2.4, room("x", -2.2, 2.2), room("z", -3.7, -.16)) : 1.6, shot.wide / across)); const pos = shot.look.clone().lerp(shot.pos, k), look = shot.look.clone(); if (shot === SHOTS.tv && a > 1.35) { pos.x += .1; look.x += .1; }   // room for the Wii beside the set
    return { fov, pos, look };
  }
  goto(to: View) {
    if (!this.ready || (to === this.view && !this.glide)) return;
    const shot = SHOTS[to], f = this.fit(shot), from = this.eye(), cross = SHOTS[this.view].room !== shot.room; this.menu.active = to === "tv"; if (to !== "tv") this.menu.leave();
    const pts = [from.pos, ...(cross ? (shot.room === "in" ? DOOR : [...DOOR].reverse()) : []), f.pos].filter((p, i, a) => !i || p.distanceTo(a[i - 1]) > .15); if (pts.length < 2) pts.push(f.pos.clone().addScalar(.001));
    const path = new THREE.CatmullRomCurve3(pts, false, "centripetal"); this.look.copy(from.look); this.pos.copy(from.pos); this.yaw = this.yawTo = this.pitch = this.pitchTo = 0;
    this.glide = { path, look0: from.look.clone(), mid: cross, to, t: 0, dur: this.opt.reduced ? .001 : Math.min(3.4, .95 + path.getLength() * .19), fov0: this.fov }; if (this.opt.reduced) this.fade = 0;
    if (to === "cv" || this.view === "cv") sound("paper"); if (to === "brain" || to === "xr") setTimeout(() => sound("lid"), this.opt.reduced ? 0 : 500);
    this.view = to; this.setHover(null); this.ev.onView(to);
  }
  back() { if (this.view === "tv" && this.menu.key("Escape")) return; this.goto(SHOTS[this.view].back); }
  /** Touch one of the things that just do something. */
  play(id: Toy) {
    if (id === "bell") { this.swings.bell.v += this.opt.reduced ? .8 : 4.6; sound("shipbell"); }
    else if (id === "chair") { this.swings.chair.v += this.opt.reduced ? .15 : .62; sound("rock"); }
    else if (id === "stove") { this.stoveTo = this.stoveTo ? 0 : 1; sound(this.stoveTo ? "stove" : "shut"); }
    else if (this.cast > 2.2) { this.cast = 0; const b = this.parts.get("Bobber"); if (b) { this.from.copy(b.o.position); b.p.set(-1.5 - Math.random() * .6, b.p.y, 5.7 + Math.random() * .6); } sound("cast"); }
  }
  get moving() { return !this.ready || !!this.glide; }
  get alive() { return !this.gone; }
  /** Lets the plants and trees sink into the water: 0 is standing, 1 is gone. */
  sink(k: number) { if (this.swamp) { this.swamp.scale.y = Math.max(.001, 1 - k); this.swamp.visible = k < 1; } }
  private mailed = 9;
  /** The letter goes through the slot. */
  post_() { this.mailed = this.opt.reduced ? 9 : 0; sound("letter"); }
  /** Where the camera really is, drag included, so a glide starts from what is on screen. */
  private eye() { const d = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion), k = Math.max(.6, this.pos.distanceTo(this.look)); return { pos: this.cam.position.clone(), look: this.cam.position.clone().addScaledVector(d, k) }; }

  private place(dt: number) {
    const g = this.glide, shot = SHOTS[this.view];
    if (g) {
      g.t = Math.min(1, g.t + dt / g.dur); const e = ease(g.t), f = this.fit(SHOTS[g.to]); g.path.getPointAt(e, this.pos);
      const l = g.mid ? THREE.MathUtils.smoothstep(e, SHOTS[g.to].room === "in" ? .1 : .35, .95) : e, a = g.look0.clone().sub(this.pos).normalize(), b = f.look.clone().sub(this.pos), len = b.length();   // turn the head at an even rate
      const q0 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(v(0, 0, 0), a, v(0, 1, 0))), q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(v(0, 0, 0), b.normalize(), v(0, 1, 0)));
      this.look.copy(this.pos).addScaledVector(v(0, 0, -1).applyQuaternion(q0.slerp(q1, l)), len); this.fov = THREE.MathUtils.lerp(g.fov0, f.fov, e); if (g.t >= 1) { this.glide = null; this.ev.onArrive(g.to); }
    } else { const f = this.fit(shot); this.pos.copy(f.pos); this.look.copy(f.look); this.fov = f.fov; }
    const k = 1 - Math.exp(-dt * 9); this.yaw += (this.yawTo - this.yaw) * k; this.pitch += (this.pitchTo - this.pitch) * k; this.sway.lerp(this.swayTo, 1 - Math.exp(-dt * 3.5));
    const c = this.cam, drift = this.opt.reduced || this.view === "tv" ? 0 : 1, px = this.sway.x * .035 * drift, py = this.sway.y * .02 * drift; c.position.copy(this.pos);
    if (shot.drag === "turn") { const d = this.look.clone().sub(this.pos), s = new THREE.Spherical().setFromVector3(d); s.theta -= this.yaw + px * 1.5; s.phi = THREE.MathUtils.clamp(s.phi - this.pitch + py, .5, 2.6); c.lookAt(d.setFromSpherical(s).add(this.pos)); }
    else { const d = this.pos.clone().sub(this.look), s = new THREE.Spherical().setFromVector3(d); s.theta -= this.yaw + px; s.phi = Math.min(s.phi - this.pitch + py, 1.6); c.position.copy(this.look).add(d.setFromSpherical(s)); c.position.y = Math.max(.35, c.position.y); c.lookAt(this.look); }
    // keep the object clear of its card: up on a narrow screen, where the card sits at the bottom, and to the left on a wide one
    const card = this.view !== "outside" && this.view !== "inside" && this.view !== "tv" && this.view !== "cv", narrow = this.size.x < 700, up = card && narrow ? (this.view === "letter" ? .29 : .17) : 0, side = card && !narrow ? Math.min(.14, 200 / this.size.x) : 0; this.aside += (side - this.aside) * (this.opt.reduced ? 1 : 1 - Math.exp(-dt * 3)); this.raise += (up - this.raise) * (this.opt.reduced ? 1 : 1 - Math.exp(-dt * 4));
    if (this.raise > .001 || this.aside > .001) c.setViewOffset(this.size.x, this.size.y, this.aside * this.size.x, this.raise * this.size.y, this.size.x, this.size.y); else if (c.view) c.clearViewOffset();
    c.fov = this.fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  // ------------------------------------------------------------ pointer and keys
  private uv(e: PointerEvent) { const b = this.canvas.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); }
  private under(p: THREE.Vector2): Spot | null {
    this.ray.setFromCamera(p, this.cam);
    if (this.view === "tv") { const h = this.ray.intersectObject(this.screen, false)[0]; if (h?.uv) { this.menu.point(h.uv.x, h.uv.y); } else this.menu.leave(); return null; }
    const h = this.ray.intersectObjects(this.boxes.filter((b) => HOTSPOTS.find((s) => s.id === b.userData.id)!.from.includes(this.view) || b.userData.id === this.view), false)[0]; return (h?.object.userData.id as Spot) ?? null;
  }
  /** Tells the spellbook which of its cards is under the pointer. */
  private touchCard(on: boolean) { const h = on && this.view === "quire" && this.book.open ? this.ray.intersectObjects(this.book.cards, false)[0] : undefined; this.book.point(h ? (h.object.userData.card as number) : -1, h?.uv); return !!h; }
  private throwDice() { if (this.roll > 1.5 && !this.opt.reduced) { this.roll = 0; sound("dice"); } }
  /** A ring spreading on the water. */
  private ripple(x: number, z: number, size = 1) { const r = this.rings.reduce((a, b) => (b.t > a.t ? b : a)); r.t = 0; r.size = size; r.m.position.set(x, .014, z); }
  private setHover(id: Spot | null) { if (id !== this.hoverId) { this.hoverId = id; this.ev.onHover(id); } }
  private listen() {
    const c = this.canvas, on = <K extends keyof HTMLElementEventMap>(t: EventTarget, n: K | string, f: (e: never) => void, o?: AddEventListenerOptions) => { t.addEventListener(n, f as EventListener, o); this.off.push(() => t.removeEventListener(n, f as EventListener, o)); };
    on(c, "pointerdown", (e: PointerEvent) => { if (!this.ready || this.down || this.studio) return; try { c.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } if (e.pointerType !== "mouse") { this.ray.setFromCamera(this.uv(e), this.cam); this.touchCard(!this.glide); } this.down = { x: e.clientX, y: e.clientY, yaw: this.yawTo, pitch: this.pitchTo, moved: false, id: e.pointerId }; if (this.view === "tv") this.under(this.uv(e)); });
    on(c, "pointermove", (e: PointerEvent) => {
      if (!this.ready || this.studio) return; const p = this.uv(e), d = this.down; if (e.pointerType === "mouse") this.swayTo.copy(p);
      if (d && d.id === e.pointerId) {
        const dx = e.clientX - d.x, dy = e.clientY - d.y, shot = SHOTS[this.view]; if (Math.hypot(dx, dy) > 7) d.moved = true;
        if (d.moved && !this.glide && shot.drag !== "none") { const k = (shot.drag === "turn" ? 2.1 : 1.5) / Math.min(900, c.clientWidth), s = shot.drag === "turn" ? -1 : 1; this.yawTo = THREE.MathUtils.clamp(d.yaw + dx * k * s, ...shot.yaw); this.pitchTo = THREE.MathUtils.clamp(d.pitch + dy * k * (shot.drag === "turn" ? 1 : 1) * .8, ...shot.pitch); c.style.cursor = "grabbing"; }
        return;
      }
      const id = this.glide ? null : this.under(p), onCard = this.touchCard(!this.glide && e.pointerType === "mouse"); if (this.view !== "tv") c.style.cursor = (id && id !== "quire") || onCard || (id && this.view !== "quire") ? "pointer" : "grab"; this.setHover(id === this.view ? null : id);
    });
    const up = (e: PointerEvent) => { const d = this.down; if (!d || d.id !== e.pointerId) return; this.down = null; if (d.moved || e.type === "pointercancel" || !this.ready) return; const id = this.under(this.uv(e)); if (id === "dnd" && this.view === "dnd") { this.throwDice(); return; } if (this.view === "tv") { if (!this.glide) this.menu.press(); if (e.pointerType !== "mouse") this.menu.leave(); } else if (id) this.ev.onPick(id); };
    on(c, "pointerup", up); on(c, "pointercancel", up); on(c, "pointerleave", () => { this.setHover(null); this.menu.leave(); this.swayTo.set(0, 0); });
    on(c, "webglcontextlost", (e: Event) => { e.preventDefault(); cancelAnimationFrame(this.raf); this.ready = false; this.ev.onLost(); });
    on(document, "visibilitychange", () => { cancelAnimationFrame(this.raf); if (!document.hidden && this.ready) { this.last = performance.now(); this.slow = this.frames = 0; this.raf = requestAnimationFrame(this.tick); } });
    const ro = new ResizeObserver(() => this.resize()); ro.observe(c); this.off.push(() => ro.disconnect());
  }
  turnHead(dx: number, dy: number) { const s = SHOTS[this.view]; if (s.drag === "none") return; const k = s.drag === "turn" ? 1 : -1; this.yawTo = THREE.MathUtils.clamp(this.yawTo + dx * .22 * k, ...s.yaw); this.pitchTo = THREE.MathUtils.clamp(this.pitchTo + dy * .12, ...s.pitch); }

  // ------------------------------------------------------------ what the page tells the scene
  setTag(id: Spot, el: HTMLElement | null) { if (el) this.tags.set(id, el); else this.tags.delete(id); }
  setPlaying(on: boolean) { this.playing = on; }
  get quality() { return this.q; }

  private resize(force = false) {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight; if (!force && w === this.size.x && h === this.size.y) return;
    this.size.set(w, h); const k = Math.min(this.tier.ratio, Math.max(1, devicePixelRatio)); this.r.setSize(Math.round(w * k), Math.round(h * k), false);
    this.cam.aspect = w / h; if (this.post) { this.post.setSize(w, h, k); this.water.getRenderTarget().setSize(Math.max(256, Math.round(w * this.tier.mirror)), Math.max(256, Math.round(h * this.tier.mirror))); }
  }
  /** Slow frames for two seconds of real time: drop a level, or straight to the lowest when it is hopeless. */
  private pace(dt: number) {
    this.wall += dt; if (this.q === "low" || this.wall < 2.5 || this.fx.has("auto")) return; this.frames++; this.slow += dt; if (this.slow < 2) return;
    const fps = this.frames / this.slow; this.slow = this.frames = 0; if (fps >= 34) return;
    this.q = this.q === "high" && fps > 14 ? "medium" : "low"; const old = this.post; this.tier = { ...TIERS[this.q], shadow: this.tier.shadow, plants: this.tier.plants };
    this.post = new Post(this.r, this.tier, this.moon, this.fogColor, this.glows); this.post.fogOn = old.fogOn; this.post.bloomOn = old.bloomOn; this.post.air = old.air; old.dispose(); this.resize(true);
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick); if (this.paused) { this.last = now; return; } const dt = THREE.MathUtils.clamp((now - this.last) / 1000, 0, .05), real = (now - this.last) / 1000; this.last = now; this.step(dt); if (this.studio) this.slow = this.frames = 0; else this.pace(real);
  };
  private step(dt: number) {
    if (this.studio?.whole) { this.studio.step(dt); return; }
    this.time += dt; const t = this.time; FX.time.value = t; this.water.material.uniforms.uTime.value = this.opt.reduced ? 0 : t; this.fade = Math.min(1, this.fade + dt * (this.opt.reduced ? 4 : .8));
    this.menu.update(dt); this.place(dt); this.studio?.aim(this.cam);
    if (this.tube) { const to = this.view === "tv" ? TV_FULL : TV_IDLE, c = this.tube.color.r; this.tube.color.setScalar(this.opt.reduced ? to : c + (to - c) * (1 - Math.exp(-dt * 3))); }
    this.porch += ((this.cam.position.z < 0 && this.door < .3 ? 0 : 1) - this.porch) * (1 - Math.exp(-dt * 7));   // lamps outside would shine through the shut door
    for (const l of this.lamps) { const f = this.opt.reduced ? 1 : 1 + .07 * Math.sin(t * 9.1 + l.seed) * Math.sin(t * 3.3 + l.seed) + .04 * Math.sin(t * 21 + l.seed); l.light.intensity = l.base * f * (l.out ? this.porch : 1) * this.dim; l.flame?.scale.set(1, .92 + f * .1, 1); }
    this.beat = this.playing && !this.opt.reduced ? this.beat + dt : 0; const pulse = this.beat ? Math.max(0, Math.sin(this.beat * Math.PI * 4)) ** 3 : 0; for (const s of this.speakers) if (s) s.position.z = this.cone0 + pulse * .0034;   // in and out, as a speaker moves
    if (this.beat) { for (const r of this.reels) r.rotation.z -= dt * 2.4; if (this.needle) this.needle.position.x = this.needle0 + .012 * Math.sin(this.beat * .5) * Math.sin(this.beat * .17); }
    const up = this.view === "phone" ? 1 : 0; this.lift += (up - this.lift) * (1 - Math.exp(-dt * 6)); if (this.handset) { this.handset.position.set(this.rest.x, this.rest.y + this.lift * .055, this.rest.z + this.lift * .05); this.handset.rotation.z = this.lift * .35; }
    this.move(dt, t); this.stir(dt, t);
    const inside = SHOTS[this.view].room === "in" && this.cam.position.z < .1; this.water.visible = !(inside && this.door < .02 && DRY.includes(this.view));
    this.post.render(this.scene, this.cam, t, { bloom: this.view === "tv" ? .16 : .5, vignette: this.view === "tv" ? .5 : 1, fade: this.fade }); if (this.studio) this.studio.step(dt); else this.tagsMove();
  }

  /** Everything on a hinge, a string or the water. */
  private move(dt: number, t: number) {
    const Q = new THREE.Quaternion(), X = v(1, 0, 0), Y = v(0, 1, 0), calm = this.opt.reduced, near = (a: number, b: number, k: number) => (calm ? b : a + (b - a) * (1 - Math.exp(-dt * k)));
    const turn = (n: string, axis: THREE.Vector3, a: number) => { const p = this.parts.get(n); if (p) p.o.quaternion.copy(p.q).multiply(Q.setFromAxisAngle(axis, a)); };
    // the door opens as you come up to it and shuts behind you; pointing at it leaves it ajar
    const g = this.glide, z = this.pos.z, going = !!g?.mid && (SHOTS[g.to].room === "in" ? z < 8.5 && z > .2 : z < 3.4), to = going ? 1 : this.hoverId === "inside" ? .13 : 0;
    if (to !== this.doorTo) { const s: Sound | null = to === 1 ? "open" : this.doorTo === 1 ? "shut" : null; if (s && !calm) sound(s); this.doorTo = to; }
    const was = this.door; this.door = near(this.door, to, to === 1 ? 3.6 : 5); if (Math.abs(this.door - to) < .001) this.door = to; turn("Door", Y, this.door * -1.72); if (this.door === to && was !== to) this.r.shadowMap.needsUpdate = true;
    const there = (n: View) => (this.view === n && (!g || g.t > .45) ? 1 : this.hoverId === n ? .1 : 0);   // pointing at a lid or a door leaves it ajar
    this.lid = near(this.lid, there("brain"), 4); turn("ChestLid", X, this.lid * -1.12); this.cab = near(this.cab, there("xr"), 4); turn("CabinetDoor", Y, this.cab * 1.6);
    this.book.update(dt, this.view === "quire" && (!g || g.t > .45), this.hoverId === "quire", calm);
    this.stove = near(this.stove, this.stoveTo || (this.hoverId === "stove" ? .1 : 0), 5); turn("StoveDoor", Y, this.stove * -1.7); if (this.fire) this.fire.intensity = (.7 + this.stove * 3.2) * (calm ? 1 : .86 + .14 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1));
    for (const [n, k, damp] of [["bell", 95, 1.5], ["chair", 9.5, .42]] as const) { const s = this.swings[n]; s.v += (-k * s.a - damp * s.v) * dt; s.a += s.v * dt; }
    turn("Bell", X, capped(this.swings.bell.a, .3)); const tip0 = capped(this.swings.chair.a + (calm ? 0 : .012 * Math.sin(t * .8)), .16), chair = this.parts.get("RockingChair"); turn("RockingChair", X, tip0); if (chair) chair.o.position.y = chair.p.y - rocker(tip0) + .0072 + .056 * Math.abs(tip0);
    this.spin += dt * (calm ? 0 : this.view === "nova" ? .9 : .28); [1.6, 1, .62].forEach((k, i) => turn(`Orb${i}`, Y, this.spin * k)); if (!calm) turn("Pendulum", v(0, 0, 1), .15 * Math.sin(t * 5.4));
    const boat = this.parts.get("Boat"); if (boat && !calm) { boat.o.position.y = boat.p.y + .012 * Math.sin(t * .9); boat.o.quaternion.copy(boat.q).multiply(Q.setFromEuler(new THREE.Euler(.008 * Math.sin(t * .7), 0, .018 * Math.sin(t * .83 + 1)))); }
    // the CV comes up off the table to be read
    // first the stone that holds it down is set aside, then the sheet is free to rise; the other way about when it is put back
    const read = this.view === "cv" && (!g || g.t > .5); this.sheet = calm ? (read ? 1 : 0) : THREE.MathUtils.clamp(this.sheet + (read ? dt : -dt) / 1.05, 0, 1); const cv = this.parts.get("CV"), stone = this.parts.get("CVStone"), k = THREE.MathUtils.smootherstep(this.sheet, .38, 1), off = THREE.MathUtils.smootherstep(this.sheet, 0, .46);
    if (cv && stone) { cv.o.position.set(cv.p.x - .04 * k, cv.p.y + .26 * k, cv.p.z + .16 * k); turn("CV", X, .75 * k); stone.o.position.set(stone.p.x + .24 * off, stone.p.y + .07 * Math.sin(off * Math.PI), stone.p.z); }
    // the notebook opens when it is read; the letter box's flap lifts as the letter goes in
    this.log = near(this.log, there("devlog"), 4); turn("LogCover", v(0, 0, 1), this.log * 2.96); const m0 = (this.mailed = Math.min(9, this.mailed + dt)), mail = this.parts.get("Letter"), slot = THREE.MathUtils.smoothstep(m0, .7, 1.25); if (mail) { mail.o.visible = m0 < 1.3; mail.o.position.set(mail.p.x, mail.p.y + .16 * (1 - THREE.MathUtils.smoothstep(m0, 0, .7)), mail.p.z + .34 * (1 - THREE.MathUtils.smoothstep(m0, 0, .7)) - .2 * slot); }
    turn("LetterFlap", X, -Math.max(there("letter") < 1 ? there("letter") * 3 : 0, THREE.MathUtils.smoothstep(m0, .45, .7) * (1 - THREE.MathUtils.smoothstep(m0, 1.25, 1.55)) * 1.15));
    // the line: a flick of the rod, the float's arc through the air, then rings on the water
    const rod = this.parts.get("Rod"), bob = this.parts.get("Bobber"), tip = rod?.o.getObjectByName("RodTip"); if (!rod || !bob || !tip) return;
    const c0 = this.cast; if (c0 < 9) this.cast = c0 + dt * (calm ? 6 : 1); const c = this.cast, fly = THREE.MathUtils.smoothstep(c, .45, 1.15);
    turn("Rod", X, (c < .4 ? -Math.sin((c / .4) * Math.PI / 2) * .5 : -.5 * Math.exp(-(c - .4) * 7) * Math.abs(Math.cos((c - .4) * 13))) + (calm ? 0 : .004 * (Math.sin(t * 1.3) - 1)));   // it drops back into its rest and bounces there
    const dip = c > 1.15 && c < 2.4 ? -.05 * Math.exp(-(c - 1.15) * 3.4) * Math.cos((c - 1.15) * 11) : 0; rod.o.updateMatrixWorld(true); const a = tip.getWorldPosition(v(0, 0, 0)), hang = v(a.x - .11, a.y - .35, a.z + .17);   // it swings clear of the rod
    if (c < .45) bob.o.position.copy(this.from).lerp(hang, THREE.MathUtils.smoothstep(c, .05, .42)); else if (c < 1.15) { bob.o.position.copy(hang).lerp(bob.p, fly); bob.o.position.y += Math.sin(fly * Math.PI) * .9; } else bob.o.position.set(bob.p.x, bob.p.y + dip + (calm ? 0 : .008 * Math.sin(t * 1.7)), bob.p.z);
    if (c0 < 1.15 && c >= 1.15) { sound("splash"); this.ripple(bob.p.x, bob.p.z); this.air.splash(v(bob.p.x, .02, bob.p.z), 9); }
    const pos = this.string.geometry.attributes.position as THREE.BufferAttribute, e = bob.o.position, sag = c > .1 && c < 1.15 ? .1 : .34; for (let i = 0; i <= 16; i++) { const u = i / 16; pos.setXYZ(i, a.x + (e.x - a.x) * u, a.y + (e.y + .06 - a.y) * u - sag * 4 * u * (1 - u) * .5, a.z + (e.z - a.z) * u); } pos.needsUpdate = true;
  }

  /** What the draught, the water and the visitor stir up. */
  private stir(dt: number, t: number) {
    const calm = this.opt.reduced, outside = this.cam.position.z > .1, q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const r of this.rings) { r.t += dt / 1.6; const m = r.m.material as THREE.MeshBasicMaterial, w = r.t; m.opacity = w < 1 ? .3 * (1 - w) ** 2 * Math.min(1, r.size) : 0; r.m.visible = m.opacity > 0; r.m.scale.setScalar((.06 + w * .62) * r.size); }
    this.wind += ((this.door > .3 ? 1 : 0) - this.wind) * (1 - Math.exp(-dt * 1.2)); if (!calm) for (const h of this.hung) { const a = (.012 + .022 * this.wind) * h.k; q.setFromEuler(e.set(a * Math.sin(t * 1.3 + h.k * 5), 0, a * .8 * Math.sin(t * 1.07 + h.k * 9))); h.o.forEach((o, i) => { o.position.copy(h.from[i]).sub(h.hook).applyQuaternion(q).add(h.hook); o.quaternion.copy(q); }); this.lamps[h.lamp]?.light.position.copy(h.o[1].position); }
    // two dice across the table: up, over, a small second bounce, and down on the same face
    if (this.view === "dnd" && !this.rolled && (!this.glide || this.glide.t > .72)) { this.rolled = true; this.throwDice(); } else if (this.view !== "dnd") this.rolled = false;
    this.roll += dt; ["D20", "D20b"].forEach((n, i) => { const p = this.parts.get(n); if (!p) return; const s = THREE.MathUtils.clamp((this.roll - i * .13) / 1.05, 0, 1), hop = s < .62 ? .15 * 4 * (s / .62) * (1 - s / .62) : .03 * 4 * ((s - .62) / .38) * (1 - (s - .62) / .38), left = (1 - s) ** 1.7 * Math.PI * (i ? 6 : 8) * (this.roll < 9 ? 1 : 0), on = s > 0 && s < 1; p.o.position.y = p.p.y + (on ? hop + .012 * Math.min(1, left * 1.4) * Math.min(1, s * 14) : 0); p.o.quaternion.copy(p.q); if (on) p.o.quaternion.premultiply(q.setFromAxisAngle(v(.8, .25, i ? -.55 : .55).normalize(), left)); });
    if (!calm && outside) {
      this.drops -= dt; if (this.drops < 0) { this.drops = 1.2 + Math.random() * 2.6; const side = Math.random() < .5 ? -1 : 1; this.ripple(side * (1.5 + Math.random() * 3.4), 5.4 + Math.random() * 3.4, .3 + Math.random() * .3); }
      // now and then a fish clears the water off the end of the jetty
      const was = this.leap; this.next -= dt; if (this.next < 0 && !was) { this.leap = .0001; this.next = 9 + Math.random() * 9; } if (this.leap) this.leap += dt / .92;
      const u = this.leap, x = (k: number) => -.15 + k; if (was && was < .13 && u >= .13) { this.ripple(x(.13), 5.7, .9); this.air.splash(v(x(.13), .02, 5.7), 8); } if (was < .87 && u >= .87) { this.ripple(x(.87), 5.7, 1.2); this.air.splash(v(x(.87), .02, 5.7), 13); sound("plop"); }
      if (u >= 1) this.leap = 0; this.fish.visible = this.leap > 0; if (this.leap) { this.fish.position.set(x(u), -.2 + 4 * .62 * u * (1 - u), 5.7); this.fish.rotation.set(.35, 0, Math.atan2(4 * .62 * (1 - 2 * u), 1) + .12 * Math.sin(t * 34)); }
    } else { this.leap = 0; this.fish.visible = false; }
    const orbs = [[.075, .013], [.115, .017], [.15, .015]].map(([r], i) => { const p = this.parts.get(`Orb${i}`); return p ? p.o.localToWorld(v(r * Math.cos(i * 2.2), .262, -r * Math.sin(i * 2.2))) : v(0, -9, 0); });
    this.air.step(dt, t, { outside, view: this.view, stove: this.stove, lid: this.lid, playing: this.beat > 0, orbs, lamp: this.lamps[1]?.light.position ?? v(0, 9, 0), cam: this.cam });
  }

  /** Labels follow their objects. On a big screen, ones out of sight wait at the edge, pointing the way; a small one has no room for that, so there they leave with their object. */
  private tagsMove() {
    const { x: W, y: H } = this.size, little = W < 1000 || H < 600, p = v(0, 0, 0), stacked: [string, number][] = [], placed: [number, number, number][] = [];
    for (const h of HOTSPOTS) {
      const el = this.tags.get(h.id); if (!el) continue; const lit = (on: boolean) => { if (el.dataset.on !== String(on)) el.dataset.on = String(on); }; if (this.glide || !h.from.includes(this.view)) { lit(false); continue; }
      if (h.minor) { p.copy(h.at).project(this.cam); const seen = p.z < 1 && Math.abs(p.x) < Math.min(.97, 1 - 52 / W) && Math.abs(p.y) < .92; lit(seen); if (seen) { const hw = (el.firstElementChild as HTMLElement).offsetWidth / 2 + 10, x = (p.x * .5 + .5) * W; el.style.setProperty("--shift", `${(Math.max(0, hw - x) - Math.max(0, x + hw - W)).toFixed(0)}px`); el.style.transform = `translate(${x.toFixed(1)}px, ${((-p.y * .5 + .5) * H).toFixed(1)}px) translate(-50%, -50%)`; } continue; }
      p.copy(h.at); p.y += h.id === "inside" ? .1 : h.size.y / 2 + .06; p.applyMatrix4(this.cam.matrixWorldInverse); const behind = p.z > -.05, sx = behind ? Math.sign(p.x || 1) * 9 : 0; p.applyMatrix4(this.cam.projectionMatrix);
      const half = el.offsetWidth / 2 + 14, X = behind ? (sx > 0 ? W : 0) : (p.x * .5 + .5) * W, Y = behind ? H * .5 : (-p.y * .5 + .5) * H, x = Math.min(W - half, Math.max(half, X)), edge = X < half || X > W - half; let y = Math.min(H - 96, Math.max(edge && !little ? 128 : 84, Y));
      if (little) { const seen = !behind && Math.abs(X - x) < 24 && Math.abs(Y - y) < 24; lit(seen); if (!seen) { if (!behind) el.style.transform = `translate(${X.toFixed(1)}px, ${Y.toFixed(1)}px) translate(-50%, -100%)`; continue; } } else lit(true);
      const side = X < half - 30 ? "left" : X > W - half + 30 ? "right" : "none"; if (el.dataset.side !== side) el.dataset.side = side; if (side !== "none") { for (const [x0, y0, w0] of placed) if (Math.abs(x0 - x) < (w0 + half * 2) / 2 - 16 && Math.abs(y0 - 20 - y) < 40) y = y0 + 24; for (const [s, Y0] of stacked) if (s === side && Math.abs(Y0 - y) < 46) y = Y0 + 46; stacked.push([side, y]); } else { for (const [x0, y0, w0] of placed) if (Math.abs(x0 - x) < (w0 + half * 2) / 2 - 16 && Math.abs(y0 - y) < 40) y = y0 + (y < y0 ? -40 : 40); } placed.push([x, y, half * 2]); el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  dispose() { this.gone = true; cancelAnimationFrame(this.raf); this.off.forEach((f) => f()); this.post?.dispose(); this.air?.dispose(); this.water?.dispose(); this.scene.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); }); this.r.dispose(); }
}
