import { useEffect, useRef, useState } from "react";
import type { View } from "./scene/world";

/** Half a minute round the hut. Each stop: where the camera goes, how long it stays there (seconds, the glide included), and what is said. */
export const TOUR: { view: View; stay: number; say: string }[] = [
  { view: "outside", stay: 3.6, say: "This is my hut. Everything in and around it is something I made" },
  { view: "inside", stay: 5, say: "Each object in the room opens a project" },
  { view: "quire", stay: 5.4, say: "The spellbook is Quire, my pixel-art card battler" },
  { view: "dnd", stay: 4.8, say: "The table is FluxDev D&D, the campaign app I built and run" },
  { view: "xr", stay: 4.4, say: "The cabinet holds the medical models I made for a client" },
  { view: "tv", stay: 4.4, say: "And the television has all ten projects" },
];
export default function Tour({ go, onEnd, onHire, onCV }: { go: (v: View) => void; onEnd: () => void; onHire: () => void; onCV: () => void }) {
  const [at, setAt] = useState(0), end = at >= TOUR.length, first = useRef(true), move = useRef(go); move.current = go;
  useEffect(() => {
    if (end) { move.current("inside"); return; } if (!first.current || TOUR[at].view !== "outside") move.current(TOUR[at].view); first.current = false;
    const t = setTimeout(() => setAt(at + 1), TOUR[at].stay * 1000); return () => clearTimeout(t);
  }, [at, end]);
  // the visitor taking over ends it
  const stop = useRef(onEnd); stop.current = onEnd;
  useEffect(() => { const on = (e: Event) => { if (!(e.target as HTMLElement).closest?.(".tour")) stop.current(); }, key = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key.startsWith("Arrow")) stop.current(); }; addEventListener("pointerdown", on, true); addEventListener("keydown", key, true); return () => { removeEventListener("pointerdown", on, true); removeEventListener("keydown", key, true); }; }, []);
  return (
    <aside className="tour" aria-label="Guided tour">
      <p key={at} aria-live="polite">{end ? "That's the hut. The rest is yours to look round" : TOUR[at].say}</p>
      <div className="tour-row"><span className="dots" aria-hidden="true">{TOUR.map((_, i) => <i key={i} data-on={i <= at} />)}</span>
        {end ? <><button type="button" className="btn plain" onClick={onCV}>Read my CV</button><button type="button" className="btn" onClick={onHire}>Hire me</button></> : <button type="button" className="btn plain" onClick={onEnd}>Stop the tour</button>}</div>
    </aside>
  );
}
