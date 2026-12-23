import * as THREE from "three";
import { CHANNELS, type Project } from "../data";
import { logoOf, logoSrc } from "../logos";
import { sound } from "../sound";

/* The project browser on the television: a console-style home screen drawn on a canvas. Drawn from scratch: no console maker's logo, icons,
   font or sounds. It comes in two forms: "set" is the picture on the television in the hut (1280 x 960, mapped onto the glass), and "screen"
   fills a phone at the phone's own resolution (TVScreen.tsx). Positions are in drawing units; `scale` turns them into pixels. */
const BLUE = "#35b3e3", INK = "#43515a", SOFT = "#7c8a93";
const FONT = `"M PLUS Rounded 1c", "Segoe UI", system-ui, sans-serif`;
export type TVAction = { type: "link"; href: string } | { type: "cv" } | { type: "mail" };
type Rect = { x: number; y: number; w: number; h: number };
type Shape = { cols: number; rows: number; x0: number; y0: number; gap: number; cap: number; label: number; bar: number; tall: boolean };

export class TVMenu {
  readonly canvas = Object.assign(document.createElement("canvas"), { width: 1280, height: 960 });
  readonly texture = new THREE.CanvasTexture(this.canvas);
  private W = 1280; private H = 960; private scale = 1; private s: Shape = { cols: 4, rows: 3, x0: 92, y0: 54, gap: 24, cap: 40, label: 23, bar: 200, tall: false };
  private g = this.canvas.getContext("2d")!; private pics = new Map<string, HTMLImageElement>(); private logos = new Map<string, HTMLImageElement>();
  private page = 0; private at = 0; private drag = 0; private hover = ""; private open: Project | null = null; private last: Project | null = null; private hits: (Rect & { id: string })[] = [];
  private t = 1; private start: Rect = { x: 0, y: 0, w: 1280, h: 960 }; private lift = new Map<string, number>(); private minute = -1; private dirty = true; active = false;
  onAction: (a: TVAction) => void = () => {}; onChange: (open: Project | null) => void = () => {};

  constructor(private reduced: boolean, private form: "set" | "screen" = "set", aniso = 1) {
    this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.flipY = false; this.texture.anisotropy = aniso;
    const get = (src: string) => { const i = new Image(); let tries = 0; i.onload = () => { this.dirty = true; }; i.onerror = () => { if (++tries < 4) setTimeout(() => { i.src = src; }, 500 * tries); }; i.src = src; return i; };   // a dropped request is asked for again
    for (const p of CHANNELS) { if (p.img) this.pics.set(p.id, get(p.img)); const l = logoSrc(p.id); if (l) this.logos.set(p.id, get(l)); }
    void Promise.all(["500", "800"].map((w) => document.fonts.load(`${w} 24px "M PLUS Rounded 1c"`))).then(() => { this.dirty = true; });
  }
  /** Fits the "screen" form to the phone: two columns upright, four across on its side. */
  fit(w: number, h: number, ratio: number) {
    const tall = h > w; this.W = tall ? 900 : (720 * w) / h; this.H = tall ? (900 * h) / w : 720; this.scale = (w * ratio) / this.W; this.canvas.width = Math.round(w * ratio); this.canvas.height = Math.round(h * ratio);
    const bar = tall ? 250 : 168, area = this.H - bar - 62, tile = (900 - 88 - 28) / 2;
    this.s = tall ? { cols: 2, rows: Math.max(2, Math.min(5, Math.round((area - 50) / (tile * .74 + 28)))), x0: 44, y0: 50, gap: 28, cap: 62, label: 34, bar, tall } : { cols: 4, rows: 2, x0: 96, y0: 34, gap: 24, cap: 46, label: 28, bar, tall };
    this.page = Math.min(this.page, this.pages - 1); this.at = this.page; this.dirty = true;
  }
  private get per() { return this.s.cols * this.s.rows; }
  private get pages() { return Math.ceil(CHANNELS.length / this.per); }
  private shown() { return CHANNELS.slice(this.page * this.per, (this.page + 1) * this.per); }
  private point_(id: string) { if (id === this.hover) return; this.hover = id; this.dirty = true; if (id && this.form === "set") sound("hover"); }

  /** Where the pointer is, 0..1 from the top left. True if something clickable is under it. */
  point(u: number, v: number): boolean {
    const x = u * this.W, y = v * this.H, h = this.hits.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h); this.point_(h?.id ?? ""); return !!h;
  }
  leave() { this.point_(""); }
  press() { if (this.hover) this.run(this.hover); }
  /** A finger dragging the pages sideways, as a part of the screen's width; let go to settle. */
  pull(d: number, done = false) { if (this.open) return; this.drag = d; this.dirty = true; if (done) { this.at = this.page - d; this.drag = 0; if (Math.abs(d) > .14) this.turn(d < 0 ? 1 : -1); } }
  close() { if (this.open) this.show(null); }
  private run(id: string) {
    if (id === "next" || id === "prev") this.turn(id === "next" ? 1 : -1);
    else if (id === "back") this.show(null);
    else if (id === "start" && this.open?.link) { sound("start"); this.onAction({ type: "link", href: this.open.link }); }
    else if (id === "cv" || id === "mail") { sound("select"); this.onAction({ type: id }); }
    else { const p = CHANNELS.find((c) => c.id === id); if (p) this.show(p); }
  }
  private show(p: Project | null) {
    if (p) { const h = this.hits.find((b) => b.id === p.id); if (h) this.start = { x: h.x, y: h.y, w: h.w, h: h.h }; }
    sound(p ? "select" : "back"); this.open = p; this.hover = p && this.form === "set" ? (p.link ? "start" : "back") : ""; this.t = this.reduced ? 1 : 0; this.dirty = true; this.onChange(p);
  }
  private turn(d: number) { const n = Math.max(0, Math.min(this.pages - 1, this.page + d)); if (n === this.page) return; this.page = n; if (this.reduced) this.at = n; this.hover = ""; this.dirty = true; sound("page"); }

  /** Keyboard: arrows, Enter, Backspace. Returns true if it used the key. Escape is left to the page unless a channel is open. */
  key(k: string): boolean {
    const { cols, rows } = this.s;
    if (this.open) {
      if (k === "Escape" || k === "Backspace") { this.show(null); return true; }
      if (k === "ArrowLeft" || k === "ArrowRight") { this.point_(this.hover === "start" || !this.open.link ? "back" : "start"); return true; }
      if (k === "Enter" || k === " ") { this.run(this.hover || "back"); return true; }
      return false;
    }
    if (k === "Enter" || k === " ") { if (this.hover) this.run(this.hover); return true; }
    const dx = k === "ArrowRight" ? 1 : k === "ArrowLeft" ? -1 : 0, dy = k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0;
    if (!dx && !dy) return false;
    const list = this.shown(); let i = list.findIndex((p) => p.id === this.hover);
    if (i < 0) { this.point_(this.hover === "cv" && dx > 0 ? "mail" : this.hover === "mail" && dx < 0 ? "cv" : list[dy < 0 ? Math.min(list.length - 1, (rows - 1) * cols) : 0].id); return true; }
    const c = i % cols;
    if (dx && (c + dx < 0 || c + dx >= cols || i + dx >= list.length)) { const row = Math.floor(i / cols), was = this.page; this.turn(dx); if (this.page !== was) { const l = this.shown(); this.hover = l[Math.min(l.length - 1, row * cols + (dx > 0 ? 0 : cols - 1))].id; } return true; }
    i += dx + dy * cols; if (i >= list.length) this.point_(c < cols / 2 ? "cv" : "mail"); else if (i >= 0) this.point_(list[i].id); return true;
  }

  /** Draws if anything changed. Returns true if the picture was refreshed. */
  update(dt: number): boolean {
    const now = new Date(), m = now.getMinutes(), ease = (v: number, to: number, k: number, end: number) => (this.reduced || Math.abs(to - v) < end ? to : v + (to - v) * (1 - Math.exp(-dt * k))); if (m !== this.minute) { this.minute = m; this.dirty = true; }
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / .42); this.dirty = true; }
    if (this.at !== this.page && !this.drag) { this.at = ease(this.at, this.page, 13, .003); this.dirty = true; }
    for (const p of CHANNELS) { const to = this.hover === p.id ? 1 : 0, v = this.lift.get(p.id) ?? 0; if (v !== to) { this.lift.set(p.id, ease(v, to, 16, .01)); this.dirty = true; } }
    if (!this.dirty) return false;
    this.dirty = false; this.hits = []; this.g.setTransform(this.scale, 0, 0, this.scale, 0, 0); this.g.imageSmoothingQuality = "high"; this.draw(now); if (this.form === "set") this.texture.needsUpdate = true; return true;
  }

  private rr(x: number, y: number, w: number, h: number, r: number) { this.g.beginPath(); this.g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); }
  private text(s: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = "left", max?: number) {
    const g = this.g; g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle";
    if (max && g.measureText(s).width > max) g.font = `${weight} ${Math.max(size * .8, size * max / g.measureText(s).width)}px ${FONT}`;   // shrink a little before cutting
    if (max) while (g.measureText(s).width > max && s.length > 4) s = s.replace(/.…?$/, "…");
    g.fillText(s, x, y);
  }
  private lines(s: string, w: number, size: number, weight: number) { const g = this.g, out: string[] = []; g.font = `${weight} ${size}px ${FONT}`; let l = ""; for (const word of s.split(" ")) { if (l && g.measureText(`${l} ${word}`).width > w) { out.push(l); l = word; } else l = l ? `${l} ${word}` : word; } out.push(l); return out; }
  /** Wrapped text, made smaller only if it wouldn't fit the height it has. Returns where it ends. */
  private block(s: string, x: number, y: number, w: number, size: number, weight: number, color: string, room = 1e4, lead = 1.42, min = .7) {
    let k = size, l = this.lines(s, w, k, weight); while (l.length * k * lead > room && k > size * min) { k -= 1; l = this.lines(s, w, k, weight); }
    for (const t of l) { this.text(t, x, y + (k * lead) / 2, k, weight, color); y += k * lead; } return y;
  }
  private cover(i: HTMLImageElement, x: number, y: number, w: number, h: number) { const k = Math.max(w / i.naturalWidth, h / i.naturalHeight), sw = w / k, sh = h / k; this.g.drawImage(i, (i.naturalWidth - sw) / 2, (i.naturalHeight - sh) * .35, sw, sh, x, y, w, h); }
  /** A project's logo on its own colour. */
  private logo(p: Project, x: number, y: number, w: number, h: number, fill = .74) {
    const g = this.g, l = logoOf(p.id), i = this.logos.get(p.id), bg = l?.bg ?? ["#7f98a5", "#4d626d"], c = g.createRadialGradient(x + w / 2, y + h * .42, 0, x + w / 2, y + h * .42, Math.max(w, h) * .72); c.addColorStop(0, bg[0]); c.addColorStop(1, bg[1]); g.fillStyle = c; g.fillRect(x, y, w, h);
    if (!i?.complete || !i.naturalWidth) return; const r = i.naturalWidth / i.naturalHeight, k = Math.min((h * fill) / i.naturalHeight, (w * Math.min(.86, fill * (r > 1.4 ? 1.2 : 1))) / i.naturalWidth), W = i.naturalWidth * k, H = i.naturalHeight * k;
    if (/\.png$/.test(l?.src ?? "")) g.imageSmoothingEnabled = k * this.scale < 1; g.drawImage(i, x + (w - W) / 2, y + (h - H) / 2, W, H); g.imageSmoothingEnabled = true;
  }

  private draw(now: Date) {
    const g = this.g, { W, H } = this; g.fillStyle = "#e9edf0"; g.fillRect(0, 0, W, H); g.fillStyle = "#e3e8eb"; for (let y = 0; y < H; y += 8) g.fillRect(0, y, W, 3);
    this.grid(); this.bar(now); if (this.open || this.t < 1) this.channel(this.open);
  }

  private grid() {
    const g = this.g, { W, H } = this, { cols, rows, x0, y0, gap, cap, label, bar } = this.s, per = this.per, area = H - bar - 62;
    const w = (W - x0 * 2 - gap * (cols - 1)) / cols, h = (area - y0 - gap * (rows - 1)) / rows, r = Math.min(34, h * .16), pos = this.at - this.drag;
    for (let pg = Math.floor(pos); pg <= Math.ceil(pos); pg++) {
      if (pg < 0 || pg >= this.pages || Math.abs(pg - pos) >= 1) continue; const off = (pg - pos) * W, up_ = (i: number) => this.lift.get(CHANNELS[pg * per + i]?.id) ?? 0;
      for (const i of Array.from({ length: per }, (_, n) => n).sort((a, b) => up_(a) - up_(b))) {
        const p = CHANNELS[pg * per + i], up = up_(i), k = 1 + up * .055, cx = x0 + (i % cols) * (w + gap) + w / 2 + off, cy = y0 + Math.floor(i / cols) * (h + gap) + h / 2, ww = w * k, hh = h * k, x = cx - ww / 2, y = cy - hh / 2;
        if (!p) { this.rr(x, y, ww, hh, r); g.fillStyle = "#dde3e6"; g.fill(); g.strokeStyle = "#cbd3d8"; g.lineWidth = 4; g.stroke(); continue; }
        g.save(); g.shadowColor = `rgb(30 60 80 / ${.16 + up * .22})`; g.shadowBlur = (12 + up * 22) * this.scale; g.shadowOffsetY = (4 + up * 7) * this.scale; this.rr(x, y, ww, hh, r); g.fillStyle = "#fff"; g.fill(); g.restore();
        g.save(); this.rr(x, y, ww, hh, r); g.clip(); this.logo(p, x, y, ww, hh - cap); g.fillStyle = "#fff"; g.fillRect(x, y + hh - cap, ww, cap); this.name(p.title.replace(/ \(.*\)$/, ""), cx, y + hh - cap / 2 + 1, label, ww - 26); g.restore();
        this.rr(x, y, ww, hh, r); g.strokeStyle = up > .02 ? BLUE : "#b4c0c7"; g.lineWidth = 4 + up * 5; g.stroke();
        if (pg === this.page && !this.open) this.hits.push({ x: cx - w / 2, y: cy - h / 2, w, h, id: p.id });
      }
    }
    const tall = this.s.tall, dots = area + (tall ? 24 : 14);
    for (const [id, d] of [["prev", -1], ["next", 1]] as const) {
      if (this.page + d < 0 || this.page + d >= this.pages) continue; const on = this.hover === id, x = tall ? W / 2 + d * 150 : d < 0 ? 44 : W - 44, y = tall ? dots : (area + 34) / 2, s = (on ? 27 : 22) * (tall ? .8 : 1);
      g.beginPath(); g.moveTo(x + d * s * .8, y); g.lineTo(x - d * s * .6, y - s); g.lineTo(x - d * s * .6, y + s); g.closePath(); g.lineJoin = "round"; g.lineWidth = 9; g.fillStyle = g.strokeStyle = on ? "#1590c4" : BLUE; g.fill(); g.stroke();
      if (!this.open) this.hits.push(tall ? { x: x - 70, y: y - 50, w: 140, h: 100, id } : { x: x - 44, y: y - 130, w: 88, h: 260, id });
    }
    for (let i = 0; i < this.pages; i++) { g.beginPath(); g.arc(W / 2 + (i - (this.pages - 1) / 2) * 26, dots, i === this.page ? 8 : 6, 0, 7); g.fillStyle = i === this.page ? BLUE : "#b4c0c7"; g.fill(); }
  }
  /** A channel's name: one line, or two smaller ones when it is long. */
  private name(s: string, x: number, y: number, size: number, max: number) {
    this.g.font = `800 ${size * .8}px ${FONT}`; if (this.g.measureText(s).width <= max) return this.text(s, x, y, size, 800, INK, "center", max);
    const words = s.split(" "); let i = 1; while (i < words.length - 1 && words.slice(0, i).join(" ").length < s.length / 2 - 2) i++;
    this.text(words.slice(0, i).join(" "), x, y - size * .4, size * .72, 800, INK, "center", max); this.text(words.slice(i).join(" "), x, y + size * .4, size * .72, 800, INK, "center", max);
  }

  private bar(now: Date) {
    const g = this.g, { W, H } = this, b = this.s.bar, y = H - b, k = b / 200, screen = this.form === "screen", side = Math.min(230, W * .24), dip = Math.min(400, W * .37), low = 84 * Math.min(k, 1);
    const path = () => { g.beginPath(); g.moveTo(0, y); g.lineTo(side, y); g.bezierCurveTo(side + 80, y, dip - 90, y + low, dip, y + low); g.lineTo(W - dip, y + low); g.bezierCurveTo(W - dip + 90, y + low, W - side - 80, y, W - side, y); g.lineTo(W, y); };
    path(); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); const l = g.createLinearGradient(0, y, 0, H); l.addColorStop(0, "#d3dade"); l.addColorStop(1, "#bcc6cc"); g.fillStyle = l; g.fill(); path(); g.strokeStyle = BLUE; g.lineWidth = 6; g.stroke();
    this.text(now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), W / 2, y + low * .5, 56 * Math.min(1, k), 500, SOFT, "center"); if (!screen) this.text(now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }), W / 2, y + 138, 38, 500, "#6b7981", "center");
    for (const [id, x] of [["cv", 124], ["mail", W - 124]] as const) {
      const on = this.hover === id, cy = y + b * .49, r = (on ? 76 : 71) * Math.min(1.1, k), z = r / 71; g.save(); g.shadowColor = "rgb(30 60 80 / .3)"; g.shadowBlur = 14 * this.scale; g.shadowOffsetY = 4 * this.scale; g.beginPath(); g.arc(x, cy, r, 0, 7); g.fillStyle = "#f7f9fa"; g.fill(); g.restore(); g.beginPath(); g.arc(x, cy, r, 0, 7); g.strokeStyle = BLUE; g.lineWidth = on ? 9 : 6; g.stroke();
      if (id === "cv") this.text("CV", x, cy + 2, 46 * z, 800, "#5d6c75", "center"); else { g.save(); g.translate(x, cy); g.scale(z, z); g.strokeStyle = "#5d6c75"; g.lineWidth = 6; g.lineJoin = "round"; this.rr(-34, -23, 68, 46, 7); g.stroke(); g.beginPath(); g.moveTo(-31, -18); g.lineTo(0, 7); g.lineTo(31, -18); g.stroke(); g.restore(); }
      if (!this.open) this.hits.push({ x: x - 84, y: cy - 84, w: 168, h: 168, id });
    }
  }

  /** A channel grows out of its tile to fill the screen, and shrinks back into it. */
  private channel(p: Project | null) {
    const g = this.g, { W, H } = this, e = 1 - (1 - this.t) ** 4, a = p ? e : 1 - e, q = p ?? this.last; if (!q) return; this.last = q;
    const s = this.start, x = s.x * (1 - a), y = s.y * (1 - a), w = s.w + (W - s.w) * a, h = s.h + (H - s.h) * a; g.fillStyle = `rgb(233 237 240 / ${a * .9})`; g.fillRect(0, 0, W, H);
    g.save(); g.globalAlpha = Math.min(1, a * 3); this.rr(x, y, w, h, 34 * (1 - a)); g.clip(); g.translate(x, y); g.scale(w / W, h / H); g.fillStyle = "#f3f6f7"; g.fillRect(0, 0, W, H); if (this.s.tall) this.tall(q); else this.wide(q); this.buttons(q, !!p && this.t > .4); g.restore();
  }
  private frame(q: Project, x: number, y: number, w: number, h: number) {
    const g = this.g, i = this.pics.get(q.id), has = !!i?.complete && i.naturalWidth > 0; g.save(); this.rr(x, y, w, h, 22); g.clip(); if (has) this.cover(i!, x, y, w, h); else this.logo(q, x, y, w, h, .7); g.restore(); this.rr(x, y, w, h, 22); g.strokeStyle = "#b4c0c7"; g.lineWidth = 4; g.stroke();
    if (has) { const s = Math.min(116, h * .4), X = x + 18, Y = y + h - s - 18; g.save(); g.shadowColor = "rgb(20 40 50 / .45)"; g.shadowBlur = 16 * this.scale; this.rr(X, Y, s, s, 20); g.fillStyle = "#fff"; g.fill(); g.restore(); g.save(); this.rr(X, Y, s, s, 20); g.clip(); this.logo(q, X, Y, s, s, .78); g.restore(); this.rr(X, Y, s, s, 20); g.strokeStyle = "#fff"; g.lineWidth = 6; g.stroke(); }
  }
  private chips(q: Project, x: number, y: number, right: number, size: number) { const g = this.g; let X = x; for (const t of q.tags) { g.font = `500 ${size}px ${FONT}`; const w = g.measureText(t).width + size * 1.5; if (X + w > right) { X = x; y += size * 2.3; } this.rr(X, y, w, size * 1.85, 9); g.fillStyle = "#dfe7eb"; g.fill(); this.text(t, X + w / 2, y + size * .97, size, 500, INK, "center"); X += w + 12; } return y + size * 1.85; }
  private get foot() { return this.H - (this.s.tall ? 188 : this.s.bar * .88); }
  private wide(q: Project) {
    const { W } = this, m = W * .066, set = this.form === "set", iw = set ? 540 : Math.min(470, W * .34), ih = set ? 304 : 264, top = set ? 66 : 40, tx = m + iw + 44, tw = W - tx - m;
    this.frame(q, m, top, iw, ih); let y = this.block(q.title, tx, top - 4, tw, 52, 800, "#36434b", 130, 1.16); y = this.block(q.kicker, tx, y + 8, tw, 29, 500, "#11789f", 90, 1.3); this.text(q.year, tx, y + 22, 26, 500, SOFT); if (set) { this.chips(q, tx, y + 54, W - m, 22); this.block(q.desc, m, top + ih + 40, W - m * 2, 32, 500, INK, this.foot - top - ih - 70); } else this.block(q.desc, tx, y + 48, tw, 29, 500, INK, this.foot - y - 70);
  }
  private tall(q: Project) {
    const { W } = this, m = 44, w = W - m * 2, ih = Math.min(w * .5625, this.H * .27); this.frame(q, m, 44, w, ih); let y = this.block(q.title, m, ih + 76, w, 62, 800, "#36434b", 150, 1.16); y = this.block(q.kicker, m, y + 6, w, 36, 500, "#11789f", 100, 1.3); this.text(q.year, m, y + 24, 32, 500, SOFT); y += 62;
    const end = this.block(q.desc, m, y, w, 38, 500, INK, this.foot - y - 24); if (end + 90 < this.foot) this.chips(q, m, end + 24, W - m, 28);
  }
  private buttons(q: Project, live: boolean) {
    const g = this.g, { W, H } = this, y = this.foot, tall = this.s.tall, bw = tall ? 380 : 360, bh = tall ? 112 : Math.min(98, (H - y) * .62), gap = tall ? 52 : 50, by = tall ? y + 38 : y + (H - y - bh) / 2 + 4; g.fillStyle = "#d3dade"; g.fillRect(0, y, W, H - y); g.fillStyle = BLUE; g.fillRect(0, y - 3, W, 6);
    const list: [string, string][] = q.link ? [["back", "Back"], ["start", "Start"]] : [["back", "Back"]];
    list.forEach(([id, label], i) => { const x = W / 2 - (list.length * bw + (list.length - 1) * gap) / 2 + i * (bw + gap), on = this.hover === id; this.rr(x, by, bw, bh, 49); g.fillStyle = on ? "#e3f6fd" : "#fff"; g.fill(); g.strokeStyle = BLUE; g.lineWidth = on ? 9 : 5; g.stroke(); this.text(label, x + bw / 2, by + bh / 2 + 2, 42, 800, INK, "center"); if (live) this.hits.push({ x, y: by - 10, w: bw, h: bh + 20, id }); });
  }
  dispose() { this.texture.dispose(); }
}
