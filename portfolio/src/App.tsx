import { useCallback, useEffect, useRef, useState } from "react";
import { HOTSPOTS, World, type Quality, type View } from "./scene/world";
import { CVSheet, ContactCard, DndCard, PlainList } from "./Panels";
import BoomboxPanel, { type SongControls } from "./Song";
import { DND } from "./data";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A first guess from the device; the scene drops a level by itself if frames are slow. ?q=high|medium|low overrides it. */
function quality(): Quality {
  const q = new URLSearchParams(location.search).get("q"); if (q === "high" || q === "medium" || q === "low") return q;
  const small = Math.min(screen.width, screen.height) < 600, touch = matchMedia("(pointer: coarse)").matches; return small ? "low" : touch || navigator.hardwareConcurrency <= 4 ? "medium" : "high";
}
const PLACE: Record<View, string> = { outside: "Outside the hut", inside: "Inside the hut", tv: "The television: my projects", dnd: "The D&D table", boombox: "The boombox", phone: "The phone", cv: "My CV" };

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null), world = useRef<World | null>(null), song = useRef<SongControls | null>(null);
  const [view, setView] = useState<View>("outside"), [load, setLoad] = useState(0), [ready, setReady] = useState(false), [lost, setLost] = useState(false), [list, setList] = useState(false), [hover, setHover] = useState<View | null>(null), [moved, setMoved] = useState(false), [channel, setChannel] = useState(false);
  const viewNow = useRef(view); viewNow.current = view;

  const pick = useCallback((id: View) => {
    const w = world.current; if (!w) return;
    if (id === "boombox") song.current?.toggle();                                   // one click plays or pauses, wherever you stand
    if (id === "dnd" && viewNow.current === "dnd") { window.open(DND, "_blank", "noopener"); return; }   // the table itself is a button once you're at it
    w.goto(id);
  }, []);

  useEffect(() => {
    let w: World;
    try {
      w = new World(canvas.current!, {
        onProgress: setLoad, onReady: () => setReady(true), onView: (x) => { setView(x); setMoved(true); }, onHover: setHover, onPick: pick, onLost: () => setLost(true), onChannel: setChannel,
        onMenu: (a) => { if (a.type === "link") window.open(a.href, "_blank", "noopener"); else w.goto(a.type === "cv" ? "cv" : "phone"); },
      }, { quality: quality(), reduced: calm(), fx: new URLSearchParams(location.search).get("fx") ?? "" });
    } catch (e) { console.error(e); setLost(true); return; }
    world.current = w; if (import.meta.env.DEV || new URLSearchParams(location.search).has("debug")) (window as unknown as { world: World }).world = w;
    return () => { w.dispose(); world.current = null; };
  }, [pick]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const w = world.current; if (!w || e.ctrlKey || e.metaKey || e.altKey) return;
      if (list) { if (e.key === "Escape") setList(false); return; }
      const on = e.target as HTMLElement, control = !!on.closest?.("a, button, input, form"), v = viewNow.current;
      if (v === "tv" && !control && w.menu.key(e.key)) { e.preventDefault(); return; }
      if (e.key === "Escape") { if (v !== "outside") w.back(); return; }
      if (control || on.closest?.(".sheet")) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (d) { w.turnHead(d[0], d[1]); e.preventDefault(); }
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, [list]);

  const playing = useCallback((on: boolean) => world.current?.setPlaying(on), []);
  if (lost) return <main className="flat"><h1 className="sr">Mason Allen, portfolio</h1><PlainList note="The 3D hut couldn't start on this device, so here is everything in it." /></main>;
  return (
    <main className="stage" data-view={view}>
      <h1 className="sr">Mason Allen, portfolio</h1>
      <canvas ref={canvas} aria-label="A small hut in a swamp. Use the buttons to move around it." />
      <p className="sr" aria-live="polite">{ready ? PLACE[view] : ""}</p>
      {ready && <nav aria-label="Things in the hut" className="tags">
        {HOTSPOTS.map((h) => <button key={h.id} ref={(el) => { world.current?.setTag(h.id, el); }} type="button" className="tag" data-hover={hover === h.id} data-id={h.id} tabIndex={h.from.includes(view) ? 0 : -1} onClick={() => pick(h.id)}><span>{h.label}</span></button>)}
      </nav>}
      <header className="top"><p className="name">Mason Allen</p><button type="button" className="btn plain" onClick={() => setList(true)}>All links</button></header>
      {view !== "outside" && <button type="button" className="btn back" onClick={() => world.current?.back()}>{view === "tv" && channel ? "Back to channels" : view === "inside" ? "Go outside" : "Step back"}</button>}
      {ready && !moved && <p className="hint">Drag to look around. {matchMedia("(pointer: coarse)").matches ? "Tap" : "Click"} the hut to go in.</p>}
      {view === "phone" && <ContactCard />}{view === "dnd" && <DndCard />}{view === "cv" && <CVSheet onClose={() => world.current?.back()} />}
      <BoomboxPanel open={view === "boombox"} controls={song} onPlaying={playing} />
      {!ready && <div className="loading" role="status"><p>Mason Allen</p><div className="bar"><i style={{ transform: `scaleX(${load})` }} /></div><span className="sr">Loading the hut</span></div>}
      {!ready && <button type="button" className="btn plain skip" onClick={() => setList(true)}>Skip to the plain list</button>}
      {list && <PlainList onClose={() => setList(false)} />}
    </main>
  );
}
