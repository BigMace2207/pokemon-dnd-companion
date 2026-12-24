import type { CSSProperties } from "react";

/* The loading screen: dusk over the swamp. As the hut arrives the lantern grows, its windows light up and the fireflies come out, so the picture is
   the progress bar. Everything that moves is a whole element moved by the browser's compositor, so it keeps moving while the scene is being built. */

/** The same shapes every visit. */
function dice(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
const n = (x: number) => x.toFixed(0);
/** A swamp cypress in outline: a trunk that spreads at the water, flat clouds of leaves, and moss hanging off them. */
function cypress(x: number, foot: number, h: number, w: number, r: () => number) {
  const top = foot - h, lean = (r() - .5) * h * .06; const parts = [`M${n(x - w * 1.9)} ${n(foot)}Q${n(x - w * .6)} ${n(foot - h * .1)} ${n(x - w * .42)} ${n(foot - h * .3)}L${n(x + lean - w * .16)} ${n(top)}h${n(w * .32)}L${n(x + w * .42)} ${n(foot - h * .3)}Q${n(x + w * .7)} ${n(foot - h * .1)} ${n(x + w * 2.1)} ${n(foot)}z`];
  for (let i = 0; i < 7; i++) {
    const t = i / 6, side = i % 2 ? 1 : -1, y = top + h * (.02 + t * .46), len = w * (1.6 + t * 3.2) * (.8 + r() * .5), cx = x + lean * (1 - t) + side * len * .62, k = w * (.5 + r() * .3);
    parts.push(`M${n(x)} ${n(y + k * 1.5)}L${n(cx)} ${n(y - 2)}l0 ${n(w * .16)}L${n(x)} ${n(y + k * 1.5 + w * .3)}z`);
    let d = `M${n(cx - len)} ${n(y)}Q${n(cx - len * .7)} ${n(y - k * 1.1)} ${n(cx - len * .3)} ${n(y - k * .8)}Q${n(cx)} ${n(y - k * 1.9)} ${n(cx + len * .35)} ${n(y - k * .85)}Q${n(cx + len * .8)} ${n(y - k)} ${n(cx + len)} ${n(y)}`;
    // moss: a ragged row of thin strands, some of them long
    const drops = 9, s = (2 * len) / drops; for (let j = 0; j < drops; j++) { const a = cx + len - j * s, fall = k * (.35 + r() ** 2 * 3.4), tip = a - s * (.4 + r() * .2); d += `Q${n(tip + s * .16)} ${n(y + fall * .25)} ${n(tip)} ${n(y + fall)}Q${n(tip - s * .16)} ${n(y + fall * .25)} ${n(a - s)} ${n(y + r() * w * .12)}`; } parts.push(d + "z");
  }
  return parts;
}
const grove = (seed: number, trees: [x: number, foot: number, h: number, w: number][]) => { const r = dice(seed); return trees.flatMap(([x, f, h, w]) => cypress(x, f, h, w, r)).map((d, i) => <path key={i} d={d} />); };
const FAR = grove(7, [[90, 640, 330, 20], [250, 636, 250, 15], [400, 640, 300, 18], [560, 634, 220, 13], [690, 636, 270, 15], [1180, 634, 235, 14], [1290, 640, 310, 18], [1440, 636, 260, 16], [1560, 640, 340, 21]]);
const LEFT = grove(19, [[60, 900, 860, 46], [262, 900, 600, 30]]), RIGHT = grove(31, [[440, 900, 880, 48], [226, 900, 560, 28]]);
const REEDS = (() => { const r = dice(5); let d = ""; for (let i = 0; i < 90; i++) { const x = r() * 1600, h = 40 + r() * 90, b = (r() - .5) * 44; d += `M${n(x)} 200Q${n(x + b * .2)} ${n(200 - h * .6)} ${n(x + b)} ${n(200 - h)}Q${n(x + b * .3 + 5)} ${n(200 - h * .5)} ${n(x + 7)} 200z`; } return d; })();
/** Where each firefly keeps to (percent of the screen), how long its round takes, and how far into it it starts. */
const FLIES = (() => { const r = dice(77); return Array.from({ length: 22 }, (_, i) => ({ left: `${(4 + ((i * 37) % 92) + r() * 4).toFixed(1)}%`, top: `${(34 + r() * 54).toFixed(1)}%`, "--round": `${(9 + r() * 8).toFixed(1)}s`, "--at": `${(-r() * 17).toFixed(1)}s`, "--size": `${(14 + r() * 20).toFixed(0)}px`, "--way": r() > .5 ? 1 : -1 })); })();
const GLINTS = (() => { const r = dice(41); return Array.from({ length: 12 }, (_, i) => ({ left: `${(r() * 92).toFixed(1)}%`, top: `${(6 + i * 7.4).toFixed(1)}%`, width: `${(5 + i * 1.3 + r() * 6).toFixed(1)}%`, "--at": `${(-r() * 6).toFixed(1)}s` })); })();

export default function Loader({ load, onSkip }: { load: number; onSkip: () => void }) {
  return (
    <div className="loading" style={{ "--load": load } as CSSProperties}>
      <div aria-hidden="true" className="dusk">
        <i className="sky" /><i className="sky warm" /><i className="moon" />
        <svg className="far" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">{FAR}</svg>
        <div className="far-hut"><svg viewBox="0 0 200 130"><path d="M22 62 100 10l78 52-6 6-8-5v44h8v8h-12v15h-6v-15H44v15h-6v-15H26v-8h10V63l-8 5zM136 34V12h12v30z" /></svg><i className="windows"><svg viewBox="0 0 200 130"><path d="M52 72h24v20H52zM126 72h24v20h-24zM92 70h18v37H92z" /></svg></i></div>
        <div className="water"><i className="shine-in"><i className="shine" /></i>{GLINTS.map((g, i) => <i key={i} className="glint" style={g as CSSProperties} />)}</div>
        <i className="mist" /><i className="mist two" />
        <svg className="near left" viewBox="0 0 500 900" preserveAspectRatio="xMinYMax meet">{LEFT}</svg><svg className="near right" viewBox="0 0 500 900" preserveAspectRatio="xMaxYMax meet">{RIGHT}</svg>
        <svg className="reeds" viewBox="0 0 1600 200" preserveAspectRatio="xMidYMax slice"><path d={REEDS} /></svg>
        {FLIES.map((f, i) => <span key={i} className="fly" style={{ ...f, opacity: load * (FLIES.length + 2) > i + 1 ? 1 : 0 } as CSSProperties}><i><b /></i></span>)}
      </div>
      <div className="hang" role="status"><span className="sr">Loading the hut</span>
        <div className="swing" aria-hidden="true"><i className="cord" />
          <div className="lantern"><i className="halo" />
            <div className="flame"><svg viewBox="0 0 38 60" width="38" height="60"><path fill="#f08a2c" d="M19 60C6 60 0 51 0 41 0 27 14 19 19 0c5 19 19 27 19 41 0 10-6 19-19 19z" /><path fill="#ffe9b4" d="M19 59c-6 0-9-4-9-9 0-7 6-11 9-20 3 9 9 13 9 20 0 5-3 9-9 9z" /></svg></div>
            <svg className="iron" viewBox="0 0 120 172" width="120" height="172"><path d="M60 0v10M42 30c0-13 8-20 18-20s18 7 18 20M34 42l10-12h32l10 12zM36 42v92M84 42v92M60 42v14M28 134h64l6 14H22z" /></svg></div>
        </div>
        <p className="board">Mason Allen</p>
      </div>
      <button type="button" className="quiet" onClick={onSkip}>Skip to the plain list</button>
    </div>
  );
}
