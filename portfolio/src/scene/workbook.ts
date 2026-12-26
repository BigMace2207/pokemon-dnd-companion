import * as THREE from "three";
import { SPREADS, type Pic, type Spread } from "../pages";
import { sound } from "../sound";

/* The workbook on the studio's desk. Own axes: x to the right, y up out of the desk, z towards the reader, the spine at x = 0. Pages are strips bent
   along x; a turning page swings each stretch of itself from how it lies on the right to how it will lie on the left (as Quire's spellbook does). */
export const PAGE_W = .236, PAGE_H = .3, PAPER = "#f3ecdc";
const PX = [1024, 1302], X0 = 96, Y0 = 110; export const PANEL: [number, number, number, number] = [X0 / PX[0], Y0 / PX[1], 832 / PX[0], 1082 / PX[1]];   // where the blueprint is on its page, in parts of the page
const M = 28, BOARD = .005, THICK = .013, BEND = .55, INK = "#2a241c", SOFT = "#6a5d4c", LINE = "rgb(39 33 25 / .18)";
const { clamp, lerp, smoothstep: ss } = THREE.MathUtils, smooth = (t: number) => t * t * (3 - 2 * t);
export type Paint = { map?: THREE.Texture | null; back?: boolean; tint?: THREE.Vector3 };
type Curve = { x: Float32Array; y: Float32Array }; type Flip = { from: number; q: number; to: 0 | 1; dir: number; held: boolean };

export class Workbook {
  group = new THREE.Group(); want = 0; private at = 0; private flip: Flip | null = null; private flat = -1; private drawn = "";
  private R: Curve = { x: new Float32Array(M + 1), y: new Float32Array(M + 1) }; private L: Curve = { x: new Float32Array(M + 1), y: new Float32Array(M + 1) };
  private sheets: { g: THREE.BufferGeometry; m: THREE.ShaderMaterial; o: THREE.Mesh }[] = []; private leaf: THREE.BufferGeometry; private edges: { g: THREE.BufferGeometry; left: boolean }[] = []; private pages = new Map<number, THREE.CanvasTexture>(); private stuff: { dispose(): void }[] = [];

  constructor(private blueprint: THREE.Texture, paint: (p: Paint) => THREE.ShaderMaterial, private aniso: number) {
    const add = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 9; this.group.add(o); this.stuff.push(g, m); return o; }, tint = (h: string, k = 1) => new THREE.Vector3(...[1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) * k));
    const box = new THREE.BoxGeometry(.52, BOARD, .33), n = box.attributes.normal, sh = new Float32Array(24); for (let i = 0; i < 24; i++) { sh[i] = n.getY(i) > .5 ? 1 : .72; box.attributes.uv.setXY(i, 0, 0); } box.setAttribute("shade", new THREE.BufferAttribute(sh, 1)); box.translate(0, BOARD / 2, 0); add(box, paint({ tint: tint("#335a8c", 1.05) }));
    const strip = () => { const g = new THREE.BufferGeometry(), ix: number[] = []; for (let i = 0; i < M; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((M + 1) * 6), 3)); g.setAttribute("shade", new THREE.BufferAttribute(new Float32Array((M + 1) * 2), 1)); return g; };
    const uv = (g: THREE.BufferGeometry, back: boolean) => { const a = new Float32Array((M + 1) * 4); for (let i = 0; i <= M; i++) for (let k = 0; k < 2; k++) a.set([back ? 1 - i / M : i / M, 1 - k], (i * 2 + k) * 2); g.setAttribute("uv", new THREE.BufferAttribute(a, 2)); return g; };
    const page = (g: THREE.BufferGeometry, back: boolean) => { const m = paint({ map: null, back }); this.sheets.push({ g, m, o: add(uv(g, back), m) }); return g; };
    page(strip(), true); page(strip(), false); const a = strip(), b = new THREE.BufferGeometry(); this.leaf = a; b.setIndex(a.index); b.setAttribute("position", a.attributes.position); b.setAttribute("shade", a.attributes.shade); page(a, false); page(b, true);   // left page, right page, and the two sides of the one being turned
    for (const left of [true, false]) {   // the edges of the paper: along the outside, and along the foot of the page
      const g = new THREE.BufferGeometry(), c = (M + 1) * 2 + 4, s = new Float32Array(c).fill(.9), u = new Float32Array(c * 2), ix: number[] = []; for (let i = 0; i < c; i++) { u[i * 2 + 1] = i % 2; if (i >= c - 4) s[i] = .8; } for (let i = 0; i < M; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); ix.push(c - 4, c - 3, c - 2, c - 3, c - 1, c - 2);
      g.setIndex(ix); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(c * 3), 3)); g.setAttribute("shade", new THREE.BufferAttribute(s, 1)); g.setAttribute("uv", new THREE.BufferAttribute(u, 2)); const m = paint({ tint: tint(PAPER, .97) }); m.side = THREE.DoubleSide; add(g, m); this.edges.push({ g, left });
    }
    this.pose(0, 1);
  }
  get settled() { return !this.flip && this.at === this.want; }
  /** How high the right-hand page lies when it is pressed flat. */
  get level() { return BOARD + this.pile(0, false); }
  private pile(at: number, left: boolean) { const k = at / (SPREADS.length - 1); return THICK * (left ? .12 + .76 * k : .88 - .76 * k); }

  grab(dir: number) { const to = this.at + dir; if (this.flip || to < 0 || to >= SPREADS.length) return false; this.flip = { from: dir > 0 ? this.at : to, q: dir > 0 ? 0 : 1, to: dir > 0 ? 1 : 0, dir, held: true }; sound("flick"); return true; }
  drag(k: number) { const f = this.flip; if (f?.held) f.q = f.dir > 0 ? k : 1 - k; }
  drop(go: boolean) { const f = this.flip; if (!f?.held) return; f.held = false; if (go) this.want = this.at + f.dir; else { this.want = this.at; f.to = f.to ? 0 : 1; } }

  update(dt: number, flat: number, calm: boolean) {
    if (calm && !this.flip) this.at = this.want;
    if (!this.flip && this.want !== this.at) { const on = this.want > this.at; this.flip = { from: on ? this.at : this.at - 1, q: on ? 0 : 1, to: on ? 1 : 0, dir: on ? 1 : -1, held: false }; sound("flick"); }
    const f = this.flip; if (f && !f.held) { f.q = clamp(f.q + ((f.to ? 1 : -1) * dt) / (calm ? .001 : Math.abs(this.want - this.at) > 1 ? .15 : .66), 0, 1); if (f.q === f.to) { this.at = f.from + f.to; this.flip = null; } }
    const g = this.flip, v = g ? smooth(g.q) : 0, near = g ? g.from : this.at, right = g ? g.from + 1 : this.at, key = `${near} ${right} ${v.toFixed(4)}`;
    this.show([near * 2, right * 2 + 1, near * 2 + 1, near * 2 + 2], !!g); if (key !== this.drawn || flat !== this.flat) { this.drawn = key; this.flat = flat; this.pose(v, flat); }
  }
  /** Puts the right pages on the paper. The ones either side are drawn ahead, one a frame, so turning never waits. */
  private show(p: number[], turning: boolean) {
    this.sheets.forEach(({ m, o }, i) => { o.visible = i < 2 || turning; if (o.visible) m.uniforms.map.value = this.page(p[i]); });
    if (!turning) { const last = SPREADS.length * 2 - 1; for (const n of [2, 3, -1, -2].map((d) => this.at * 2 + d)) if (n >= 0 && n <= last && n !== 1 && !this.pages.has(n)) { this.page(n); break; } if (this.at === this.want) for (const [n, t] of this.pages) if (Math.abs(n - this.at * 2) > 5) { t.dispose(); this.pages.delete(n); } }
  }
  private page(n: number): THREE.Texture {
    if (n === 1) return this.blueprint; const has = this.pages.get(n); if (has) return has;
    const c = Object.assign(document.createElement("canvas"), { width: PX[0], height: PX[1] }), g = c.getContext("2d")!, s = SPREADS[n >> 1], t = new THREE.CanvasTexture(c); t.anisotropy = this.aniso; const paint = () => { sheet(g, n); if (n & 1) pictures(g, s, paint2); else words(g, s.title, s.body, s.rows ?? []); if (n & 1 && s.right) words(g, s.right.title, [], s.right.rows, s.right.end); t.needsUpdate = true; }, paint2 = () => { if (this.pages.get(n) === t) paint(); };
    this.pages.set(n, t); paint(); return t;
  }

  private rest(c: Curve, thick: number, left: boolean, flat: number) { for (let i = 0; i <= M; i++) { const u = i / M; c.x[i] = (left ? -1 : 1) * u * PAGE_W; c.y[i] = BOARD + lerp(lerp(.0035, thick, ss(u, 0, .24)) + .0052 * u * (1 - u) ** 2 * 6.75, thick, flat); } }
  private lay(g: THREE.BufferGeometry, X: ArrayLike<number>, Y: ArrayLike<number>, shade: (i: number) => number) { const P = g.attributes.position as THREE.BufferAttribute, S = g.attributes.shade as THREE.BufferAttribute; for (let i = 0; i <= M; i++) for (let k = 0; k < 2; k++) { P.setXYZ(i * 2 + k, X[i], Y[i], (k - .5) * PAGE_H); S.setX(i * 2 + k, shade(i)); } P.needsUpdate = S.needsUpdate = true; }
  private pose(v: number, flat: number) {
    const { R, L } = this, at = this.flip ? this.flip.from + v : this.at; this.rest(L, this.pile(at, true), true, flat); this.rest(R, this.pile(at, false), false, flat);
    const swing = Math.sin(v * Math.PI), gutter = (i: number) => 1 - .34 * (1 - flat) * Math.exp(-(((i / M) * 9) ** 2)), under = (side: number) => 1 - .3 * swing * ss(side ? 1 - v : v, .15, .8);
    this.lay(this.sheets[0].g, L.x, L.y, (i) => gutter(i) * .985 * under(0)); this.lay(this.sheets[1].g, R.x, R.y, (i) => gutter(i) * under(1));
    for (const { g, left } of this.edges) { const c = left ? L : R, P = g.attributes.position as THREE.BufferAttribute, z = PAGE_H / 2; for (let i = 0; i <= M; i++) { P.setXYZ(i * 2, c.x[i], BOARD, z); P.setXYZ(i * 2 + 1, c.x[i], c.y[i], z); } for (let j = 0; j < 4; j++) P.setXYZ((M + 1) * 2 + j, c.x[M], j & 1 ? c.y[M] : BOARD, j > 1 ? z : -z); P.needsUpdate = true; }
    if (!this.flip) return; let x = 0, y = lerp(R.y[0], L.y[0], v) + .0004; const X = [x], Y = [y], A: number[] = [];
    for (let i = 0; i < M; i++) { const rx = R.x[i + 1] - R.x[i], ry = R.y[i + 1] - R.y[i], lx = L.x[i + 1] - L.x[i], ly = L.y[i + 1] - L.y[i], from = Math.atan2(ry, rx); let to = Math.atan2(ly, lx); if (to < 0) to += 2 * Math.PI; const w = lerp(from, to, v) + BEND * swing * ((i + 1) / M) * (this.flip.dir > 0 ? 1 : -1), len = lerp(Math.hypot(rx, ry), Math.hypot(lx, ly), v); A.push(w); x += Math.cos(w) * len; y += Math.sin(w) * len; X.push(x); Y.push(Math.max(y, BOARD + .0006)); }
    this.lay(this.leaf, X, Y, (i) => gutter(i) * lerp(1, .5 + .5 * Math.abs(Math.cos(A[Math.min(i, M - 1)])) ** .7, swing));
  }
  dispose() { this.stuff.forEach((s) => s.dispose()); this.pages.forEach((t) => t.dispose()); this.pages.clear(); }
}

// ------------------------------------------------------------ drawing the pages
const pics = new Map<string, HTMLImageElement>();
const picture = (src: string, ready: () => void) => { let i = pics.get(src); if (!i) { i = new Image(); i.src = `${import.meta.env.BASE_URL}book/${src}.webp`; pics.set(src, i); } if (!i.complete) i.addEventListener("load", ready, { once: true }); return i; };
const font = (g: CanvasRenderingContext2D, px: number, title = false) => { g.font = title ? `500 ${px}px Newsreader, Georgia, serif` : `400 ${px}px "Instrument Sans", "Segoe UI", sans-serif`; };
function sheet(g: CanvasRenderingContext2D, n: number) {
  g.fillStyle = PAPER; g.fillRect(0, 0, PX[0], PX[1]); g.fillStyle = "rgb(120 100 70 / .035)"; for (let i = 0; i < 900; i++) g.fillRect((Math.sin(i * 91.7 + n) * .5 + .5) * PX[0], (Math.sin(i * 47.3 + n * 3) * .5 + .5) * PX[1], 2 + (i % 5) * 3, 1 + (i % 2));
  font(g, 28); g.fillStyle = SOFT; g.textBaseline = "alphabetic"; g.textAlign = n & 1 ? "right" : "left"; g.fillText(String(n + 1), n & 1 ? PX[0] - X0 : X0, PX[1] - 48); g.textAlign = "left";
}
/** Breaks a line of text where it no longer fits. */
const wrap = (g: CanvasRenderingContext2D, t: string, w: number) => { const out = [""]; for (const word of t.split(" ")) { const next = out[out.length - 1] ? `${out[out.length - 1]} ${word}` : word; if (g.measureText(next).width > w && out[out.length - 1]) out.push(word); else out[out.length - 1] = next; } return out; };
function words(g: CanvasRenderingContext2D, title: string, body: string[], rows: [string, string][], end = "") {
  const w = PX[0] - X0 * 2; let y = Y0 + 56; g.fillStyle = INK; font(g, 76, true); g.fillText(title, X0, y); y += 76; font(g, 37);
  for (const p of body) { for (const l of wrap(g, p, w)) { g.fillText(l, X0, y); y += 52; } y += 26; }
  y += body.length ? 2 : -18; font(g, 33); for (const [a, b] of rows) { g.fillStyle = LINE; g.fillRect(X0, y - 24, w, 2); g.fillStyle = SOFT; g.fillText(a, X0, y + 25); g.fillStyle = INK; g.textAlign = "right"; const lines = wrap(g, b, w * .62); lines.forEach((l, i) => g.fillText(l, X0 + w, y + 25 + i * 42)); g.textAlign = "left"; y += 68 + (lines.length - 1) * 42; }
  if (rows.length) { g.fillStyle = LINE; g.fillRect(X0, y - 24, w, 2); } if (end) { g.fillStyle = INK; font(g, 46, true); y += 66; for (const l of wrap(g, end, w)) { g.fillText(l, X0, y); y += 56; } }
}
function pictures(g: CanvasRenderingContext2D, s: Spread, ready: () => void) {
  if (!s.pics) return; const cols = s.cols ?? 1, n = Math.ceil(s.pics.length / cols), gap = 26, cap = 52, W = 832, H = 1096, cw = (W - gap * (cols - 1)) / cols, ch = (H - gap * (n - 1)) / n - cap, tall = s.pics.some((p) => p.fit) ? s.pics.map((p) => (p.fit && p.src === "ref" ? 426 : H - 426 - gap - cap * 2)) : null; let y = Y0 - 18;
  s.pics.forEach((p: Pic, i) => {
    const x = X0 + (i % cols) * (cw + gap), h = tall ? tall[i] : ch, im = picture(p.src, ready); g.fillStyle = "#1c2624"; g.fillRect(x, y, cw, h);
    if (im.complete && im.naturalWidth) { const k = Math.max(cw / im.naturalWidth, h / im.naturalHeight), sw = cw / k, sh = h / k; g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, x, y, cw, h); }
    font(g, 30); g.fillStyle = SOFT; g.fillText(p.label, x, y + h + 37); if (i % cols === cols - 1) y += h + cap + gap;
  });
}
