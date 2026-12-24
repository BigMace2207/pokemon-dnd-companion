import * as THREE from "three";
import { sound, type Sound } from "../sound";

/* Quire's spellbook on the lectern. It opens the way the game does: the closed book slides over, its cover turns like a page, the pages flick
   past, and the cards are dealt out of the middle, turning face up on the way. Every pose is worked out from one clock (`at`), so it can
   stop, go back and start again anywhere. Pages and cards are bent onto whatever lies under them, so nothing passes through anything.
   Own axes: x to the right along the lectern, y out of it, z down the page towards the reader; x = 0 is the spine edge of the back board. */
const W = .264, BH = .292, C = .004, HC = .024, TH = HC + 2 * C;   // boards: width, height, thickness; the paper between them; all of it
const X0 = -TH / 2, OW = .26, PW = .25, PD = .28;                   // open: the middle of the spread, a page's width, its width shut, its height
const N = 4, GAP = .0004, HS = HC - (N + 1) * GAP, ROOT = .009, BULGE = .013, M = 26, BEND = .5;
const CW = .066, CH = .0924, CM = 8, SLOTS: [number, number][] = [[.062, -.056], [.136, -.056], [.210, -.056], [.062, .046], [.136, .046], [.210, .046]];   // as drawn by pages() in models/textures.py
const COVER = [.35, .8], LEAF = [.92, .1, .62], DEAL = [1.7, .095, .46], ORDER = [2, 1, 0, 5, 4, 3], END = DEAL[0] + DEAL[1] * 5 + DEAL[2];
type Rect = [x: number, y: number, w: number, h: number];
// where each picture sits, in pixels
const PAGES = [1816, 2056], page = (i: number): Rect => (i < 2 ? [i * 908, 0, 908, 1028] : [((i - 2) % 4) * 454, 1028 + Math.floor((i - 2) / 4) * 514, 454, 514]);
const DECK = 0, SPREAD = 1, INSIDE = 9, FLICK: [front: number, back: number][] = [[2, 3], [4, 5], [6, 7], [8, DECK]];
const BIND = [1440, 1056], FACE: Rect = [0, 0, 960, 1056], SPINE: Rect = [960, 0, 224, 1056], HIDE: Rect = [1186, 2, 250, 250], EDGE: Rect = [1186, 260, 252, 790], CARDS = [1760, 1232], card = (i: number): Rect => [(i % 4) * 440, Math.floor(i / 4) * 616, 440, 616];

const { clamp, lerp, smoothstep: ss } = THREE.MathUtils, smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
const attr = (n: number, size: number) => new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
/** A strip of n+1 pairs of points; `flip` turns its face over. */
const strip = (n: number, flip = false) => { const ix: number[] = []; for (let i = 0; i < n; i++) { const a = i * 2; ix.push(...(flip ? [a, a + 2, a + 1, a + 1, a + 2, a + 3] : [a, a + 1, a + 2, a + 1, a + 3, a + 2])); } return ix; };
const uvs = (n: number, [x, y, w, h]: Rect, [aw, ah]: number[], back = false) => { const a = new Float32Array((n + 1) * 4); for (let i = 0; i <= n; i++) for (let k = 0; k < 2; k++) { const u = back ? 1 - i / n : i / n; a.set([(x + u * w) / aw, (y + k * h) / ah], (i * 2 + k) * 2); } return new THREE.BufferAttribute(a, 2); };

export class QuireBook {
  group = new THREE.Group(); cards: THREE.Mesh[] = []; spark: (at: THREE.Vector3, n: number, wide: number) => void = () => {};
  private at = 0; private peek = 0; private cover = new THREE.Group(); private spine: THREE.Mesh; private lift = SLOTS.map(() => 0); private over = -1; private tilt = new THREE.Vector2(); private done = "";
  private R = { x: new Float32Array(M + 1), y: new Float32Array(M + 1) }; private L = { x: new Float32Array(M + 1), y: new Float32Array(M + 1) };
  private leaves: THREE.BufferGeometry[] = []; private deck: { front: THREE.Mesh; back: THREE.Mesh; shade: THREE.Mesh }[] = []; private top: THREE.BufferGeometry; private sides: { g: THREE.BufferGeometry; mesh: THREE.Mesh; left: boolean }[] = [];

  constructor(mats: Record<string, THREE.Material>) {
    const g = this.group; g.name = "QuireBook"; g.position.set(-1.2, 1.6040, -3.3760); g.rotation.x = (32 * Math.PI) / 180;
    const put = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], soft = true, to: THREE.Object3D = g) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.receiveShadow = true; m.frustumCulled = false; m.userData.soft = soft; to.add(m); return m; };
    // boards: a box whose faces are cut from the binding's picture. Order of faces: +x -x +y -y +z -z
    const board = (w: number, h: number, faces: (((u: number, v: number) => [number, number]) | null)[]) => { const b = new THREE.BoxGeometry(w, h, BH), uv = b.attributes.uv; for (let i = 0; i < uv.count; i++) { const f = faces[i >> 2], [x, y] = f ? f(uv.getX(i), uv.getY(i)) : [(HIDE[0] + uv.getX(i) * HIDE[2]) / BIND[0], (HIDE[1] + uv.getY(i) * HIDE[3]) / BIND[1]]; uv.setXY(i, x, y); } return b; };
    const cut = ([x, y, w, h]: Rect, [aw, ah]: number[]) => (u: number, v: number): [number, number] => [(x + u * w) / aw, (y + v * h) / ah], face = cut(FACE, BIND), back = cut(SPINE, BIND), inside = cut(page(INSIDE), PAGES), hide = mats.BookCover;
    const front = board(W - .001, C, [null, null, (u, v) => face(u, 1 - v), (u, v) => inside(1 - u, v), null, null]); front.translate(W / 2 + .0005, -C / 2, 0); front.setAttribute("color", new THREE.BufferAttribute(new Float32Array(72).fill(1), 3));
    put("Board", front, [hide, hide, hide, mats.BookPage, hide, hide], false, this.cover); this.cover.name = "Cover"; g.add(this.cover);
    const sp = board(C * .85, TH - .001, [null, (u, v) => back(v, u), null, null, null, null]); sp.translate(C * .425, TH / 2, 0); this.spine = put("Spine", sp, hide, false);
    const under = board(W - .001, C, [null, null, null, null, null, null]); under.translate(W / 2 + .0005, C / 2, 0); put("BackBoard", under, hide, false);
    // the paper: the right-hand block with the cards' page on top, and what has been turned over on the left
    const sheet = (n: number) => { const b = new THREE.BufferGeometry(); for (const k of ["position", "normal", "color"]) b.setAttribute(k, attr((n + 1) * 2, 3)); return b; };
    this.top = sheet(M); this.top.setAttribute("uv", uvs(M, page(SPREAD), PAGES)); this.top.setIndex(strip(M)); put("PaperTop", this.top, mats.BookPage);
    for (const left of [false, true]) {
      const b = new THREE.BufferGeometry(), n = (M + 1) * 2, uv = attr(n * 2 + 4, 2), no = attr(n * 2 + 4, 3), ix: number[] = []; b.setAttribute("position", attr(n * 2 + 4, 3)); b.setAttribute("uv", uv); b.setAttribute("normal", no);
      for (let i = 0; i <= M; i++) for (let k = 0; k < 2; k++) for (const s of [0, 1]) { const j = s * n + i * 2 + k; uv.setXY(j, (EDGE[0] + k * EDGE[2]) / BIND[0], (EDGE[1] + (i / M) * EDGE[3]) / BIND[1]); no.setXYZ(j, 0, 0, s ? -1 : 1); }
      for (let j = 0; j < 4; j++) { uv.setXY(n * 2 + j, (EDGE[0] + (j & 1) * EDGE[2]) / BIND[0], (EDGE[1] + (j >> 1) * EDGE[3]) / BIND[1]); no.setXYZ(n * 2 + j, left ? -1 : 1, 0, 0); }
      ix.push(...strip(M, !left), ...strip(M, left).map((j) => j + n), ...strip(1, !left).map((j) => j + n * 2)); b.setIndex(ix); this.sides.push({ g: b, left, mesh: put(left ? "PaperL" : "PaperR", b, mats.BookEdge) });
    }
    FLICK.forEach(([f, k], j) => { const b = sheet(M), o = new THREE.BufferGeometry(); b.setIndex(strip(M)); o.setIndex(strip(M)); for (const a of ["position", "normal", "color"]) o.setAttribute(a, b.attributes[a]); b.setAttribute("uv", uvs(M, page(f), PAGES)); o.setAttribute("uv", uvs(M, page(k), PAGES, true)); this.leaves.push(b); put(`Leaf${j}`, b, mats.BookPage); put(`Leaf${j}`, o, mats.BookPageBack).userData.nocollide = true; });
    SLOTS.forEach((_, i) => {
      const b = sheet(CM), o = new THREE.BufferGeometry(), s = sheet(CM); for (const q of [b, o, s]) q.setIndex(strip(CM)); for (const a of ["position", "normal"]) o.setAttribute(a, b.attributes[a]); b.deleteAttribute("color"); s.deleteAttribute("color"); b.setAttribute("uv", uvs(CM, card(i), CARDS)); o.setAttribute("uv", uvs(CM, card(6), CARDS, true)); s.setAttribute("uv", uvs(CM, [0, 0, 1, 1], [1, 1]));
      const shade = put("Shade", s, (mats.CardShade as THREE.Material).clone()); shade.userData.nocollide = true; const m = put(`Card${i}`, b, mats.BookCard), r = put(`Card${i}`, o, mats.BookCardBack); r.userData.nocollide = true; m.userData.card = i; m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); this.cards.push(m); this.deck.push({ front: m, back: r, shade });
    });
    this.pose();
  }

  /** Which card the pointer is on (or -1), and where on it: -1..1 across and down. */
  point(i: number, uv?: THREE.Vector2) { this.over = i; if (i >= 0 && uv) { const [x, y, w, h] = card(i); this.tilt.set(((uv.x * CARDS[0] - x) / w) * 2 - 1, ((uv.y * CARDS[1] - y) / h) * 2 - 1); } }
  get open() { return this.at >= END; }

  update(dt: number, open: boolean, ajar: boolean, calm: boolean) {
    const was = this.at; this.at = calm ? (open ? END : 0) : clamp(this.at + dt * (open ? 1 : -2.1), 0, END); if (open && !calm && was === 0 && this.at > 0) this.at = Math.max(this.at, .001);
    this.peek += ((ajar && !this.at ? .16 : 0) - this.peek) * (calm ? 1 : 1 - Math.exp(-dt * 9)); if (this.peek < .0005) this.peek = 0;
    let still = true; this.lift.forEach((l, i) => { const to = i === this.over && this.at >= END ? 1 : 0, v = Math.abs(to - l) < .002 ? to : l + (to - l) * (calm ? 1 : 1 - Math.exp(-dt * 13)); if (v !== l) still = false; this.lift[i] = v; });
    const key = `${this.at.toFixed(4)} ${this.peek.toFixed(4)} ${this.over >= 0 && this.open ? this.tilt.x.toFixed(2) + this.tilt.y.toFixed(2) : ""}`; if (still && key === this.done) return; this.done = key;
    if (!calm) { const passed = (t: number) => was < t && this.at >= t, say = (s: Sound) => sound(s);
      if (passed(COVER[0])) say("cover"); for (let j = 0; j < N; j++) if (passed(LEAF[0] + LEAF[1] * j + .1)) say("flick"); if (passed(COVER[0] + COVER[1] * .55)) this.spark(this.world(X0, .03, 0), 26, .1);
      SLOTS.forEach(([x, z], i) => { const t = DEAL[0] + DEAL[1] * ORDER.indexOf(i); if (passed(t)) say("deal"); if (passed(t + DEAL[2] * .8)) this.spark(this.world(X0 + x, .03, z), 5, .03); }); if (was > COVER[0] + .06 && this.at <= COVER[0] + .06) say("clap"); }
    this.pose();
  }
  private world(x: number, y: number, z: number) { this.group.updateWorldMatrix(true, false); return this.group.localToWorld(new THREE.Vector3(x, y, z)); }

  /** The line a page lies along on top of a block of paper: flat while the book is shut (g = 0), falling into the gutter once it is open (g = 1). */
  private rest(to: { x: Float32Array; y: Float32Array }, f: number, g: number, left: boolean) {
    for (let i = 0; i <= M; i++) { const u = i / M, y = lerp(ROOT, C + .0004 + HS * f, ss(u, 0, .3)) + BULGE * Math.min(1, f * 3) * u * (1 - u) ** 2 * 6.75, x = lerp(C + PW * u, X0 + OW * u, g); to.x[i] = left ? 2 * X0 - x : x; to.y[i] = lerp(C + HS * f, y, g); }
  }
  /** Height of the open pages at x, wherever a card is over them. */
  private under(x: number) { const l = x < X0, c = l ? this.L : this.R, t = clamp(Math.abs(x - X0) / OW, 0, 1) * M, i = Math.min(M - 1, Math.floor(t)); return lerp(c.y[i], c.y[i + 1], t - i) + (l ? GAP * N : 0); }

  private pose() {
    const T = this.at, slide = 1 - (1 - clamp(T / .4, 0, 1)) ** 3, turn = Math.max(Math.PI * smooth((T - COVER[0]) / COVER[1]), this.peek), k = clamp(turn / (Math.PI / 2) - 1, 0, 1), a = (k * Math.PI) / 2, g = ss(k, 0, 1);
    this.group.position.x = -1.2 + lerp(-W / 2, TH / 2, slide); this.spine.rotation.z = a; this.cover.position.set(-TH * Math.sin(a), TH * Math.cos(a), 0); this.cover.rotation.z = turn;
    const p = this.leaves.map((_, j) => smooth((T - LEAF[0] - LEAF[1] * j) / LEAF[2])), left = p.reduce((s, v) => s + ss(v, .8, 1), 0) / N / 2; this.rest(this.R, 1 - left, g, false); this.rest(this.L, left, 1, true);
    const { R, L } = this, gutter = (u: number) => 1 - .55 * g * Math.exp(-((u * 14) ** 2));

    // the page the cards land on, out of the last leaf's shadow
    const wake = .5 + .5 * ss(p[N - 1], .15, .8); this.sheet(this.top, M, PD, (i) => [R.x[i], R.y[i]], (i) => gutter(i / M) * wake);
    for (const { g: b, left: l, mesh } of this.sides) {
      mesh.visible = !l || left > .004; if (!mesh.visible) continue; const c = l ? L : R, P = b.attributes.position as THREE.BufferAttribute, n = (M + 1) * 2, floor = (C * (1 - Math.sin(a))) / Math.max(.02, Math.cos(a));
      for (let i = 0; i <= M; i++) for (const s of [0, 1]) { const z = (s ? -1 : 1) * PD / 2, x = c.x[i]; P.setXYZ(s * n + i * 2, k < 1 && !l ? Math.max(x, floor + .0002) : x, C + .0002, z); P.setXYZ(s * n + i * 2 + 1, x, c.y[i], z); }
      for (let j = 0; j < 4; j++) P.setXYZ(n * 2 + j, c.x[M], j & 1 ? c.y[M] : C + .0002, (j >> 1 ? 1 : -1) * PD / 2); P.needsUpdate = true;
    }
    // leaves: each stretch of paper swings from the way it lies on the right to the way it will lie on the left, its outer edge running ahead
    p.forEach((v, j) => {
      const swing = Math.sin(v * Math.PI); let x = lerp(R.x[0], L.x[0], v) - GAP * (N / 2 - j) * swing, y = lerp(R.y[0] + GAP * (N - j), L.y[0] + GAP * (j + 1), v); const X = [x], Y = [y], A: number[] = [];
      for (let i = 0; i < M; i++) { const rx = R.x[i + 1] - R.x[i], ry = R.y[i + 1] - R.y[i], lx = L.x[i + 1] - L.x[i], ly = L.y[i + 1] - L.y[i], from = Math.atan2(ry, rx); let to = Math.atan2(ly, lx); if (to < 0) to += 2 * Math.PI; const w = lerp(from, to, v) + BEND * swing * ((i + 1) / M), len = lerp(Math.hypot(rx, ry), Math.hypot(lx, ly), v); A.push(w); x += Math.cos(w) * len; y += Math.sin(w) * len; X.push(x); Y.push(y); }
      this.sheet(this.leaves[j], M, PD, (i) => [X[i], Y[i]], (i) => gutter(i / M) * lerp(1, .42 + .58 * Math.abs(Math.cos(A[Math.min(i, M - 1)])) ** .7, swing));
    });
    // cards: out of the gutter in an arc, turning over as they come, the far ones first so none has to pass another
    this.deck.forEach(({ front, back, shade }, i) => {
      const q = clamp((T - DEAL[0] - DEAL[1] * ORDER.indexOf(i)) / DEAL[2], 0, 1); front.visible = back.visible = shade.visible = q > 0; if (!q) return;
      const e = 1 - (1 - q) ** 2.2, up = this.lift[i], size = lerp(.35, 1, e) * (1 + .06 * up), over = (1 - Math.min(1, q * 1.25)) * Math.PI, yaw = .5 * (1 - e), cx = X0 + SLOTS[i][0] * e, cz = lerp(.01, SLOTS[i][1], e), air = .0014 + .012 * (1 - e) + .062 * Math.sin(q * Math.PI) + .013 * up, cos = Math.cos(yaw), sin = Math.sin(yaw), tx = this.tilt.x * .05 * up, tz = this.tilt.y * .05 * up;
      const P = front.geometry.attributes.position as THREE.BufferAttribute, S = shade.geometry.attributes.position as THREE.BufferAttribute, flat = Math.cos(over), rise = Math.sin(over);
      for (let c = 0; c <= CM; c++) for (let r = 0; r < 2; r++) { const u = (c / CM - .5) * CW * size, w = (r - .5) * CH * size, du = u * flat, x = cx + du * cos + w * sin, z = cz - du * sin + w * cos; P.setXYZ(c * 2 + r, x, this.under(x) + air + u * rise - (i === this.over ? u * tx + w * tz : 0), z);
        const m = 1.06 + air * 5, sx = cx + (du * cos + w * sin) * m + air * .25, sz = cz + (w * cos - du * sin) * m + air * .3; S.setXYZ(c * 2 + r, sx, this.under(sx) + .0007, sz); }
      P.needsUpdate = S.needsUpdate = true; front.geometry.computeVertexNormals(); (shade.material as THREE.ShaderMaterial).uniforms.opacity.value = .75 / (1 + air * 38) * Math.min(1, q * 4);
    });
  }
  /** Lays a sheet along a line, with its normals and its shading. */
  private sheet(b: THREE.BufferGeometry, n: number, depth: number, at: (i: number) => [number, number], shade: (i: number) => number) {
    const P = b.attributes.position as THREE.BufferAttribute, O = b.attributes.normal as THREE.BufferAttribute, K = b.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i <= n; i++) { const [x, y] = at(i), [x0, y0] = at(Math.max(0, i - 1)), [x1, y1] = at(Math.min(n, i + 1)), l = Math.hypot(x1 - x0, y1 - y0) || 1, s = shade(i); for (let k = 0; k < 2; k++) { const j = i * 2 + k; P.setXYZ(j, x, y, (k - .5) * depth); O.setXYZ(j, -(y1 - y0) / l, (x1 - x0) / l, 0); K.setXYZ(j, s, s, s); } }
    P.needsUpdate = O.needsUpdate = K.needsUpdate = true;
  }
}
