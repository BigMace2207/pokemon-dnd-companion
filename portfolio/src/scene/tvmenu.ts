import * as THREE from "three";
import { CHANNELS, type Project } from "../data";

/* The project browser on the television: a console-style home screen drawn on a canvas. Drawn from scratch: no console maker's logo, icons,
   font or sounds. The scene passes in where the pointer is on the glass (0..1 from the top left); everything else is handled here. */
const W = 1280, H = 960, BLUE = "#35b3e3", INK = "#4d5b64", SOFT = "#8a979f";
const FONT = `"M PLUS Rounded 1c", "Segoe UI", system-ui, sans-serif`;
export type TVAction = { type: "link"; href: string } | { type: "cv" } | { type: "mail" };
type Hit = { x: number; y: number; w: number; h: number; id: string };

export class TVMenu {
  readonly canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  readonly texture = new THREE.CanvasTexture(this.canvas);
  private g = this.canvas.getContext("2d")!; private pics = new Map<string, HTMLImageElement>();
  private page = 0; private hover = ""; private open: Project | null = null; private hits: Hit[] = [];
  private t = 1; private slide = 0; private lift = new Map<string, number>(); private minute = -1; private dirty = true; private compact = false; active = false;
  onAction: (a: TVAction) => void = () => {}; onChange: (open: Project | null) => void = () => {};

  constructor(aniso: number, private reduced: boolean) {
    this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.flipY = false; this.texture.anisotropy = aniso;
    for (const p of CHANNELS) if (p.img) { const i = new Image(); i.onload = () => { this.dirty = true; }; i.src = p.img; this.pics.set(p.id, i); }
    void Promise.all(["500", "800"].map((w) => document.fonts.load(`${w} 24px "M PLUS Rounded 1c"`))).then(() => { this.dirty = true; });
  }
  setCompact(on: boolean) { if (on !== this.compact) { this.compact = on; this.page = 0; this.dirty = true; } }
  private get cols() { return this.compact ? 2 : 4; }
  private get rows() { return this.compact ? 2 : 3; }
  private get per() { return this.cols * this.rows; }
  private get pages() { return Math.ceil(CHANNELS.length / this.per); }

  /** True if something clickable is under the pointer. */
  point(u: number, v: number): boolean {
    const x = u * W, y = v * H, h = this.hits.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h), id = h?.id ?? "";
    if (id !== this.hover) { this.hover = id; this.dirty = true; }
    return !!id;
  }
  leave() { if (this.hover) { this.hover = ""; this.dirty = true; } }
  press() { if (this.hover) this.run(this.hover); }
  private run(id: string) {
    if (id === "next" || id === "prev") this.turn(id === "next" ? 1 : -1);
    else if (id === "back") this.show(null);
    else if (id === "start" && this.open?.link) this.onAction({ type: "link", href: this.open.link });
    else if (id === "cv" || id === "mail") this.onAction({ type: id });
    else { const p = CHANNELS.find((c) => c.id === id); if (p) this.show(p); }
  }
  private show(p: Project | null) { this.open = p; this.hover = p ? (p.link ? "start" : "back") : this.active ? this.hover : ""; if (!p) this.hover = ""; this.t = this.reduced ? 1 : 0; this.dirty = true; this.onChange(p); }
  private turn(d: number) { const n = Math.max(0, Math.min(this.pages - 1, this.page + d)); if (n !== this.page) { this.page = n; this.slide = this.reduced ? 0 : d; this.hover = ""; this.dirty = true; } }

  /** Keyboard: arrows, Enter, Backspace. Returns true if it used the key. Escape is left to the page unless a channel is open. */
  key(k: string): boolean {
    if (this.open) {
      if (k === "Escape" || k === "Backspace") { this.show(null); return true; }
      if (k === "ArrowLeft" || k === "ArrowRight") { this.hover = this.hover === "start" || !this.open.link ? "back" : "start"; this.dirty = true; return true; }
      if (k === "Enter" || k === " ") { this.run(this.hover || "back"); return true; }
      return false;
    }
    if (k === "Enter" || k === " ") { if (this.hover) this.run(this.hover); return true; }
    const dx = k === "ArrowRight" ? 1 : k === "ArrowLeft" ? -1 : 0, dy = k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0;
    if (!dx && !dy) return false;
    const list = CHANNELS.slice(this.page * this.per, (this.page + 1) * this.per); let i = list.findIndex((p) => p.id === this.hover);
    if (i < 0) { this.hover = this.hover === "cv" && dx > 0 ? "mail" : this.hover === "mail" && dx < 0 ? "cv" : list[dy < 0 ? Math.min(list.length - 1, (this.rows - 1) * this.cols) : 0].id; this.dirty = true; return true; }
    const c = i % this.cols;
    if (dx && (c + dx < 0 || c + dx >= this.cols || i + dx >= list.length)) { const row = Math.floor(i / this.cols), was = this.page; this.turn(dx); if (this.page !== was) { const l = CHANNELS.slice(this.page * this.per, (this.page + 1) * this.per); this.hover = l[Math.min(l.length - 1, row * this.cols + (dx > 0 ? 0 : this.cols - 1))].id; } return true; }
    i += dx + dy * this.cols; this.hover = i >= list.length ? (c < this.cols / 2 ? "cv" : "mail") : i < 0 ? this.hover : list[i].id; this.dirty = true; return true;
  }

  /** Draws if anything changed. Returns true if the texture was refreshed. */
  update(dt: number): boolean {
    const now = new Date(), m = now.getMinutes(); if (m !== this.minute) { this.minute = m; this.dirty = true; }
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / .32); this.dirty = true; }
    if (this.slide) { this.slide *= Math.exp(-dt * 13); if (Math.abs(this.slide) < .004) this.slide = 0; this.dirty = true; }
    for (const p of CHANNELS) { const to = this.hover === p.id ? 1 : 0, v = this.lift.get(p.id) ?? 0; if (v !== to) { const n = this.reduced || Math.abs(to - v) < .01 ? to : v + (to - v) * (1 - Math.exp(-dt * 16)); this.lift.set(p.id, n); this.dirty = true; } }
    if (!this.dirty) return false;
    this.dirty = false; this.hits = []; this.draw(now); this.texture.needsUpdate = true; return true;
  }

  private rr(x: number, y: number, w: number, h: number, r: number) { this.g.beginPath(); this.g.roundRect(x, y, w, h, r); }
  private text(s: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = "left", max?: number) {
    const g = this.g; g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle";
    if (max && g.measureText(s).width > max) g.font = `${weight} ${Math.max(size * .8, size * max / g.measureText(s).width)}px ${FONT}`;   // shrink a little before cutting
    if (max) while (g.measureText(s).width > max && s.length > 4) s = s.replace(/.…?$/, "…");
    g.fillText(s, x, y);
  }
  private wrap(s: string, x: number, y: number, w: number, size: number, lh: number, color: string) {
    const g = this.g; g.font = `500 ${size}px ${FONT}`; let line = "";
    for (const word of s.split(" ")) { if (g.measureText(line + word).width > w) { this.text(line.trimEnd(), x, y, size, 500, color); y += lh; line = ""; } line += word + " "; }
    this.text(line.trimEnd(), x, y, size, 500, color); return y + lh;
  }
  /** The project's picture, or drawn artwork from its id. */
  private art(p: Project, x: number, y: number, w: number, h: number) {
    const g = this.g, i = this.pics.get(p.id);
    if (i?.complete && i.naturalWidth) { const k = Math.max(w / i.naturalWidth, h / i.naturalHeight), sw = w / k, sh = h / k; g.drawImage(i, (i.naturalWidth - sw) / 2, (i.naturalHeight - sh) * .35, sw, sh, x, y, w, h); return; }
    let n = 0; for (const c of p.id) n = (n * 31 + c.charCodeAt(0)) >>> 0; const hue = n % 360, l = g.createLinearGradient(x, y, x + w * .4, y + h);
    l.addColorStop(0, `hsl(${hue} 46% 52%)`); l.addColorStop(1, `hsl(${(hue + 38) % 360} 52% 27%)`); g.fillStyle = l; g.fillRect(x, y, w, h);
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.lineWidth = Math.max(2, w / 110);
    for (let k = 0; k < 9; k++) { g.strokeStyle = `hsl(${(hue + 20) % 360} 80% 88% / ${.09 + .035 * k})`; g.beginPath(); for (let s = 0; s <= 40; s++) { const X = x + (w * s) / 40, Y = y + h * (.28 + k * .075) + Math.sin(s * (.13 + (n % 7) * .02) + k * .55 + n) * h * (.05 + .013 * k); s ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.stroke(); }
    g.restore();
  }

  private draw(now: Date) {
    const g = this.g; g.fillStyle = "#e9edf0"; g.fillRect(0, 0, W, H); g.fillStyle = "#e2e7ea"; for (let y = 0; y < H; y += 8) g.fillRect(0, y, W, 3);
    this.grid(); this.bar(now);
    if (this.open || this.t < 1) this.channel(this.open);
  }

  /** A channel's name: one line, or two smaller ones when it is long. */
  private name(s: string, x: number, y: number, size: number, max: number) {
    this.g.font = `800 ${size * .8}px ${FONT}`; if (this.g.measureText(s).width <= max) return this.text(s, x, y, size, 800, INK, "center", max);
    const words = s.split(" "); let i = 1; while (i < words.length - 1 && words.slice(0, i).join(" ").length < s.length / 2 - 2) i++;
    this.text(words.slice(0, i).join(" "), x, y - size * .4, size * .72, 800, INK, "center", max); this.text(words.slice(i).join(" "), x, y + size * .4, size * .72, 800, INK, "center", max);
  }

  private grid() {
    const g = this.g, { cols, rows, per } = this, gap = this.compact ? 34 : 24, x0 = this.compact ? 120 : 92, y0 = 54, area = H - 262;
    const w = (W - x0 * 2 - gap * (cols - 1)) / cols, h = (area - y0 - gap * (rows - 1)) / rows, cap = this.compact ? 62 : 40;
    for (const pg of [this.page - Math.sign(this.slide), this.page]) {
      if (pg < 0 || (pg !== this.page && !this.slide)) continue;
      const off = (pg === this.page ? this.slide : this.slide - Math.sign(this.slide)) * W;
      const cells = Array.from({ length: per }, (_, i) => i).sort((a, b) => (this.lift.get(CHANNELS[pg * per + a]?.id) ?? 0) - (this.lift.get(CHANNELS[pg * per + b]?.id) ?? 0));
      for (const i of cells) {
        const p = CHANNELS[pg * per + i], up = p ? this.lift.get(p.id) ?? 0 : 0, k = 1 + up * .055, cx = x0 + (i % cols) * (w + gap) + w / 2 + off, cy = y0 + Math.floor(i / cols) * (h + gap) + h / 2, x = cx - (w * k) / 2, y = cy - (h * k) / 2, ww = w * k, hh = h * k, r = 34;
        if (!p) { this.rr(x, y, ww, hh, r); g.fillStyle = "#dde3e6"; g.fill(); g.strokeStyle = "#c9d1d6"; g.lineWidth = 4; g.stroke(); continue; }
        g.save(); g.shadowColor = `rgb(30 60 80 / ${.16 + up * .22})`; g.shadowBlur = 12 + up * 22; g.shadowOffsetY = 4 + up * 7; this.rr(x, y, ww, hh, r); g.fillStyle = "#fff"; g.fill(); g.restore();
        g.save(); this.rr(x, y, ww, hh, r); g.clip(); this.art(p, x, y, ww, hh - cap); g.fillStyle = "#fff"; g.fillRect(x, y + hh - cap, ww, cap); this.name(p.title.replace(/ \(.*\)$/, ""), cx, y + hh - cap / 2 + 1, this.compact ? 34 : 22, ww - 26); g.restore();
        this.rr(x, y, ww, hh, r); g.strokeStyle = up > .02 ? BLUE : "#b4c0c7"; g.lineWidth = 4 + up * 5; g.stroke();
        if (pg === this.page && !this.open) this.hits.push({ x: cx - w / 2, y: cy - h / 2, w, h, id: p.id });
      }
    }
    for (const [id, x, d] of [["prev", 44, -1], ["next", W - 44, 1]] as const) {
      if (this.page + d < 0 || this.page + d >= this.pages) continue; const on = this.hover === id, y = (area + 34) / 2, s = on ? 27 : 22;
      g.beginPath(); g.moveTo(x + d * s * .8, y); g.lineTo(x - d * s * .6, y - s); g.lineTo(x - d * s * .6, y + s); g.closePath(); g.lineJoin = "round"; g.lineWidth = 9; g.fillStyle = g.strokeStyle = on ? "#1590c4" : BLUE; g.fill(); g.stroke();
      if (!this.open) this.hits.push({ x: x - 44, y: y - 130, w: 88, h: 260, id });
    }
    for (let i = 0; i < this.pages; i++) { g.beginPath(); g.arc(W / 2 + (i - (this.pages - 1) / 2) * 24, area + 8, i === this.page ? 7 : 5, 0, 7); g.fillStyle = i === this.page ? BLUE : "#b4c0c7"; g.fill(); }
  }

  private bar(now: Date) {
    const g = this.g, y = H - 200, path = () => { g.beginPath(); g.moveTo(0, y); g.lineTo(230, y); g.bezierCurveTo(320, y, 300, y + 84, 400, y + 84); g.lineTo(W - 400, y + 84); g.bezierCurveTo(W - 300, y + 84, W - 320, y, W - 230, y); g.lineTo(W, y); };
    path(); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); const l = g.createLinearGradient(0, y, 0, H); l.addColorStop(0, "#d3dade"); l.addColorStop(1, "#bcc6cc"); g.fillStyle = l; g.fill(); path(); g.strokeStyle = BLUE; g.lineWidth = 6; g.stroke();
    this.text(now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), W / 2, y + 42, 56, 500, SOFT, "center"); this.text(now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }), W / 2, y + 138, 38, 500, "#73818a", "center");
    for (const [id, x] of [["cv", 124], ["mail", W - 124]] as const) {
      const on = this.hover === id, cy = y + 98, r = on ? 76 : 71; g.save(); g.shadowColor = "rgb(30 60 80 / .3)"; g.shadowBlur = 14; g.shadowOffsetY = 4; g.beginPath(); g.arc(x, cy, r, 0, 7); g.fillStyle = "#f7f9fa"; g.fill(); g.restore(); g.strokeStyle = BLUE; g.lineWidth = on ? 9 : 6; g.stroke();
      if (id === "cv") this.text("CV", x, cy + 2, 46, 800, "#5d6c75", "center"); else { g.strokeStyle = "#5d6c75"; g.lineWidth = 6; g.lineJoin = "round"; this.rr(x - 34, cy - 23, 68, 46, 7); g.stroke(); g.beginPath(); g.moveTo(x - 31, cy - 18); g.lineTo(x, cy + 7); g.lineTo(x + 31, cy - 18); g.stroke(); }
      if (!this.open) this.hits.push({ x: x - 80, y: cy - 80, w: 160, h: 160, id });
    }
  }

  private last: Project | null = null;
  private channel(p: Project | null) {
    const g = this.g, e = 1 - (1 - this.t) ** 3, a = p ? e : 1 - e, q = p ?? this.last; if (!q) return; this.last = q;
    g.save(); g.globalAlpha = a; g.translate(W / 2, H / 2); g.scale(.95 + .05 * a, .95 + .05 * a); g.translate(-W / 2, -H / 2);
    g.fillStyle = "#f3f6f7"; g.fillRect(-60, -60, W + 120, H + 120);
    const c = this.compact, m = 84, by = H - 176, iw = c ? 460 : 540, ih = c ? 259 : 304;
    g.save(); this.rr(m, 66, iw, ih, 26); g.clip(); this.art(q, m, 66, iw, ih); g.restore(); this.rr(m, 66, iw, ih, 26); g.strokeStyle = "#b4c0c7"; g.lineWidth = 5; g.stroke();
    const tx = m + iw + 44, tw = W - tx - m; let y = c ? 100 : 104; g.font = `800 ${c ? 50 : 52}px ${FONT}`;
    let line = ""; for (const word of q.title.split(" ")) { if (line && g.measureText(line + word).width > tw) { this.text(line.trim(), tx, y, c ? 50 : 52, 800, "#3f4d56"); y += 58; line = ""; } line += word + " "; } this.text(line.trim(), tx, y, c ? 50 : 52, 800, "#3f4d56", "left", tw); y += 56;
    y = this.wrap(q.kicker, tx, y, tw, c ? 32 : 29, 38, "#1688b8"); this.text(q.year, tx, y + 2, c ? 30 : 26, 500, SOFT); y += 52;
    if (!c) { let x = tx; for (const t of q.tags) { g.font = `500 22px ${FONT}`; const w = g.measureText(t).width + 34; if (x + w > W - m) { x = tx; y += 50; } this.rr(x, y - 19, w, 40, 20); g.fillStyle = "#dfe7eb"; g.fill(); this.text(t, x + w / 2, y + 2, 22, 500, INK, "center"); x += w + 12; } }
    const size = c ? (q.desc.length > 400 ? 29 : 33) : q.desc.length > 430 ? 28 : 31; this.wrap(q.desc, m, 66 + ih + 62, W - m * 2, size, size * 1.42, INK);
    g.fillStyle = "#d3dade"; g.fillRect(-60, by - 14, W + 120, 260); g.fillStyle = BLUE; g.fillRect(-60, by - 17, W + 120, 6);
    const buttons: [string, string][] = q.link ? [["back", "Back"], ["start", "Start"]] : [["back", "Back"]], bw = 360;
    buttons.forEach(([id, label], i) => { const x = W / 2 - (buttons.length * bw + (buttons.length - 1) * 50) / 2 + i * (bw + 50), on = this.hover === id; this.rr(x, by + 30, bw, 98, 49); g.fillStyle = on ? "#e3f6fd" : "#fff"; g.fill(); g.strokeStyle = BLUE; g.lineWidth = on ? 9 : 5; g.stroke(); this.text(label, x + bw / 2, by + 81, 42, 800, INK, "center"); if (p) this.hits.push({ x, y: by + 20, w: bw, h: 118, id }); });
    g.restore();
  }
}
