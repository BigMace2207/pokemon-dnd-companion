/* Every sound in the hut and on the television, made on the spot from tones and filtered noise: nothing is a recording, and nothing is taken
   from a console. Browsers only allow sound after a first click or key press, so nothing plays before then. */
const KEY = "hut-sound";
let ctx: AudioContext | null = null, out: GainNode, room: GainNode, hiss: AudioBuffer, on = true;
try { on = localStorage.getItem(KEY) !== "off"; } catch { /* storage blocked */ }
export const soundOn = () => on;
export function setSound(v: boolean) { on = v; try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* storage blocked */ } if (ctx) out.gain.setTargetAtTime(v ? .5 : 0, ctx.currentTime, .02); }

function wake() {
  if (!ctx) {
    ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = on ? .5 : 0; const soft = ctx.createDynamicsCompressor(); out.connect(soft).connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // a small bright room for the menu's bells
    room = ctx.createGain(); room.gain.value = .22; const conv = ctx.createConvolver(), tail = ctx.createBuffer(2, ctx.sampleRate * .9, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const t = tail.getChannelData(c); for (let i = 0; i < t.length; i++) t[i] = (Math.random() * 2 - 1) * (1 - i / t.length) ** 4 * .5; } conv.buffer = tail; room.connect(conv).connect(out);
  }
  if (ctx.state === "suspended") void ctx.resume();
}
for (const e of ["pointerdown", "keydown"]) addEventListener(e, wake, { capture: true, passive: true });

const ready = () => on && ctx?.state === "running";
type Note = { f: number; to?: number; at?: number; len: number; vol: number; type?: OscillatorType; attack?: number; wet?: boolean };
function tone({ f, to, at = 0, len, vol, type = "sine", attack = .004, wet }: Note) {
  const c = ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g); g.connect(out); if (wet) g.connect(room); o.start(t); o.stop(t + len + .02);
}
function noise({ at = 0, len, vol, f, to, q = 1, type = "bandpass", attack = .01 }: { at?: number; len: number; vol: number; f: number; to?: number; q?: number; type?: BiquadFilterType; attack?: number }) {
  const c = ctx!, t = c.currentTime + at, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = hiss; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + len + .02);
}
const bell = (f: number, at: number, vol: number, len = .5) => { tone({ f, at, len, vol, wet: true }); tone({ f: f * 3.01, at, len: len * .35, vol: vol * .22, wet: true }); };
/** Old wood on an old hinge: a run of tiny sticks and slips. */
const creak = (len: number, vol: number, base = 210) => { let t = 0; while (t < len) { const k = t / len, f = base * (1 + .5 * Math.sin(k * 3.1) + Math.random() * .12); tone({ f, to: f * .8, at: t, len: .045, vol: vol * (.4 + .6 * Math.sin(k * Math.PI)), type: "sawtooth" }); noise({ at: t, len: .03, vol: vol * .7, f: f * 5, q: 6 }); t += .018 + Math.random() * .03 * (1.4 - k); } };

const SOUNDS = {
  // the television's menu
  hover: () => { tone({ f: 1480, len: .07, vol: .10, attack: .002, wet: true }); tone({ f: 2960, len: .03, vol: .03 }); },
  select: () => { bell(880, 0, .20, .35); bell(1318.5, .07, .22, .6); },
  back: () => { bell(1046.5, 0, .16, .25); bell(698.5, .08, .18, .45); },
  page: () => { noise({ len: .20, vol: .10, f: 700, to: 3200, q: 1.4 }); tone({ f: 620, to: 930, len: .12, vol: .08 }); },
  start: () => { [659.3, 830.6, 987.8, 1318.5].forEach((f, i) => bell(f, i * .075, .18, .9)); },
  // the hut
  open: () => { creak(.75, .10); noise({ at: .02, len: .05, vol: .2, f: 1800, q: 3 }); },
  shut: () => { creak(.22, .06, 260); noise({ at: .24, len: .13, vol: .5, f: 170, q: 1 }); noise({ at: .28, len: .03, vol: .22, f: 2400, q: 4 }); },
  lid: () => creak(.42, .07, 330),
  paper: () => { noise({ len: .16, vol: .09, f: 2600, to: 5200, q: .7, attack: .05 }); noise({ at: .13, len: .22, vol: .06, f: 4200, to: 1900, q: .7, attack: .05 }); },
  // Quire's spellbook
  letter: () => { noise({ len: .2, vol: .08, f: 2600, to: 4800, q: .7, attack: .05 }); noise({ at: .62, len: .16, vol: .12, f: 1900, to: 700, q: 1 }); noise({ at: 1.28, len: .05, vol: .28, f: 1500, q: 4 }); tone({ f: 210, at: 1.3, len: .12, vol: .09 }); },
  cover: () => { creak(.3, .03, 190); noise({ at: .05, len: .5, vol: .07, f: 420, to: 1500, q: .8, attack: .2 }); noise({ at: .72, len: .12, vol: .3, f: 150, q: 1 }); },
  flick: () => noise({ len: .17, vol: .08, f: 1700, to: 4600, q: .8, attack: .07 }),
  deal: () => { noise({ len: .07, vol: .10, f: 3200, to: 1800, q: 1.2, attack: .004 }); noise({ at: .3, len: .035, vol: .09, f: 900, q: 1.4, attack: .002 }); },
  clap: () => { noise({ len: .13, vol: .38, f: 190, q: 1 }); noise({ len: .05, vol: .10, f: 1500, q: 1 }); },
  // Two dice on a table
  dice: () => { for (const [at, vol] of [[.62, .22], [.75, .18], [1.02, .10], [1.15, .08]]) { noise({ at, len: .03, vol, f: 2600, q: 3, attack: .001 }); tone({ f: 420, to: 300, at, len: .04, vol: vol * .5, type: "triangle", attack: .001 }); } },
  plop: () => { noise({ len: .22, vol: .10, f: 1100, to: 340, q: .8 }); tone({ f: 230, to: 520, at: .04, len: .09, vol: .06 }); },
  shipbell: () => { for (const [k, v, l] of [[1, .30, 2.6], [2.02, .16, 1.9], [2.76, .13, 1.3], [5.4, .06, .6]]) { tone({ f: 620 * k, len: l, vol: v, attack: .002, wet: true }); tone({ f: 620 * k, at: .32, len: l, vol: v * .7, attack: .002, wet: true }); } },
  cast: () => { noise({ len: .32, vol: .16, f: 500, to: 2600, q: 2, attack: .12 }); for (let i = 0; i < 12; i++) noise({ at: .28 + i * .035, len: .014, vol: .07, f: 3400, q: 8 }); },
  splash: () => { noise({ len: .35, vol: .22, f: 1400, to: 380, q: .8 }); tone({ f: 260, to: 640, at: .06, len: .11, vol: .12 }); tone({ f: 340, to: 820, at: .19, len: .08, vol: .06 }); },
  rock: () => { creak(.22, .045, 170); setTimeout(() => ready() && creak(.2, .035, 150), 620); },
  stove: () => { creak(.18, .05, 420); noise({ at: .16, len: .06, vol: .25, f: 900, q: 3 }); for (let i = 0; i < 34; i++) noise({ at: .3 + Math.random() * 3.4, len: .012 + Math.random() * .03, vol: .05 + Math.random() * .16, f: 1200 + Math.random() * 3800, q: 3 }); noise({ at: .2, len: 3.6, vol: .05, f: 240, q: .6, attack: .6 }); },
};
export type Sound = keyof typeof SOUNDS;
export function sound(s: Sound) { if (ready()) SOUNDS[s](); }
