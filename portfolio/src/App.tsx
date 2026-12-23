import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { HOTSPOTS, isToy, World, type Quality, type Spot, type View } from "./scene/world";
import type { TVAction, TVMenu } from "./scene/tvmenu";
import { CVSheet, ContactCard, DndCard, PlainList, ProjectCard, Show } from "./Panels";
import { Hand, TVScreen } from "./Television";
import { setSound, soundOn } from "./sound";
import BoomboxPanel, { type SongControls } from "./Song";
import { DND, PROJECTS } from "./data";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A first guess from the device; the scene drops a level by itself if frames are slow. ?q=high|medium|low overrides it. */
function quality(): Quality {
  const q = new URLSearchParams(location.search).get("q"); if (q === "high" || q === "medium" || q === "low") return q;
  const small = Math.min(screen.width, screen.height) < 600, touch = matchMedia("(pointer: coarse)").matches; return small ? "low" : touch || navigator.hardwareConcurrency <= 4 ? "medium" : "high";
}
const PLACE: Record<View, string> = { outside: "Outside the hut", inside: "Inside the hut", tv: "The television: my projects", dnd: "The D&D table", boombox: "The boombox", phone: "The phone", cv: "My CV", quire: "The spellbook: Quire", wandering: "The painting: Wandering", brain: "The chest: Second Brain", nova: "The orrery: Fluxdev Nova", xr: "The medicine cabinet: Medical Assets", donuts: "The doughnuts: Donuts", canal: "The town in a bottle: Canal Town" };
const small = () => Math.min(innerWidth, innerHeight) < 600;
const Tack = () => <i className="tack" aria-hidden="true" />;

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null), world = useRef<World | null>(null), song = useRef<SongControls | null>(null);
  const [view, setView] = useState<View>("outside"), [load, setLoad] = useState(0), [ready, setReady] = useState(false), [lost, setLost] = useState(false), [list, setList] = useState(false), [hover, setHover] = useState<Spot | null>(null), [moved, setMoved] = useState(false), [channel, setChannel] = useState(false), [arrived, setArrived] = useState<View | null>(null), [covered, setCovered] = useState(false), [noise, setNoise] = useState(soundOn);
  const phoneTV = useRef<TVMenu | null>(null), onTV = view === "tv", full = onTV && covered;
  const viewNow = useRef(view); viewNow.current = view;

  const pick = useCallback((id: Spot) => {
    const w = world.current; if (!w) return;
    if (isToy(id)) { w.play(id); return; }
    if (id === "boombox") song.current?.toggle();                                   // one click plays or pauses, wherever you stand
    if (id === "dnd" && viewNow.current === "dnd") { window.open(DND, "_blank", "noopener"); return; }   // the table itself is a button once you're at it
    w.goto(id);
  }, []);
  const menuDoes = useCallback((a: TVAction) => { if (a.type === "link") window.open(a.href, "_blank", "noopener"); else world.current?.goto(a.type === "cv" ? "cv" : "phone"); }, []);
  const back = useCallback(() => { if (phoneTV.current && viewNow.current === "tv") { if (phoneTV.current.key("Escape")) return; } world.current?.back(); }, []);

  useEffect(() => {
    let w: World;
    try {
      w = new World(canvas.current!, {
        onProgress: setLoad, onReady: () => setReady(true), onView: (x) => { setView(x); setMoved(true); setArrived(null); setCovered(false); setChannel(false); }, onArrive: setArrived, onHover: setHover, onPick: pick, onLost: () => setLost(true), onChannel: setChannel,
        onMenu: menuDoes,
      }, { quality: quality(), reduced: calm(), fx: new URLSearchParams(location.search).get("fx") ?? "" });
    } catch (e) { console.error(e); setLost(true); return; }
    world.current = w; if (import.meta.env.DEV || new URLSearchParams(location.search).has("debug")) (window as unknown as { world: World }).world = w;
    return () => { w.dispose(); world.current = null; };
  }, [pick, menuDoes]);
  // a phone gets the television full screen once the camera has reached it, and the scene behind it rests
  const tvFull = onTV && arrived === "tv" && small();
  useEffect(() => { if (world.current) world.current.paused = covered; }, [covered]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const w = world.current; if (!w || e.ctrlKey || e.metaKey || e.altKey) return;
      if (list) { if (e.key === "Escape") setList(false); return; }
      const on = e.target as HTMLElement, control = !!on.closest?.("a, button, input, form"), v = viewNow.current;
      if (v === "tv" && !control && (phoneTV.current ?? w.menu).key(e.key)) { e.preventDefault(); return; }
      if (e.key === "Escape") { if (v !== "outside") back(); return; }
      if (control || on.closest?.(".sheet")) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (d) { w.turnHead(d[0], d[1]); e.preventDefault(); }
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, [list, back]);

  const playing = useCallback((on: boolean) => world.current?.setPlaying(on), []);
  if (lost) return <main className="flat"><h1 className="sr">Mason Allen, portfolio</h1><PlainList note="The 3D hut couldn't start on this device, so here is everything in it." /></main>;
  const project = PROJECTS[view], tags = HOTSPOTS.map((h) => (
    <button key={h.id} ref={(el) => { world.current?.setTag(h.id, el); }} type="button" className={h.minor ? "tag minor" : "tag"} data-hover={hover === h.id} data-id={h.id} aria-label={h.label} tabIndex={h.from.includes(view) ? 0 : -1} onClick={() => pick(h.id)}><span>{h.label}</span>{h.minor && <Tack />}</button>
  ));
  return (
    <main className="stage" data-view={view} data-hand={onTV && !list} data-full={full} data-channel={full && channel}>
      <h1 className="sr">Mason Allen, portfolio</h1>
      <canvas ref={canvas} aria-label="A small hut in a swamp. Use the buttons to move around it." />
      <p className="sr" aria-live="polite">{ready ? PLACE[view] : ""}</p>
      {ready && <nav aria-label="Things in the hut" className="tags">{tags}</nav>}
      {tvFull && <TVScreen menu={phoneTV} reduced={calm()} onAction={menuDoes} onChannel={setChannel} onReady={() => setCovered(true)} />}
      <header className="top"><p className="name">Mason Allen</p><div className="top-right">
        <button type="button" className="btn plain square" aria-pressed={noise} aria-label="Sound" title={noise ? "Turn sound off" : "Turn sound on"} onClick={() => { setSound(!noise); setNoise(!noise); }}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6.5 9H3v6h3.500L11 19z" />{noise ? <path d="M15 9.500a4 4 0 0 1 0 5M17.5 7a7.5 7.5 0 0 1 0 10" /> : <path d="m15.5 9.5 5 5M20.5 9.500l-5 5" />}</svg></button>
        <button type="button" className="btn plain" onClick={() => setList(true)}>All links</button></div></header>
      {view !== "outside" && <button type="button" className="btn plain back" onClick={back}>{onTV && channel ? "Back to channels" : view === "inside" ? "Go outside" : "Step back"}</button>}
      {ready && !moved && <p className="hint">Drag to look around. {matchMedia("(pointer: coarse)").matches ? "Tap" : "Click"} the hut to go in.</p>}
      <Show when={view === "phone"}><ContactCard /></Show><Show when={view === "dnd"}><DndCard /></Show><Show when={view === "cv"} ms={420}><CVSheet onClose={back} /></Show><Show when={!!project}>{project && <ProjectCard key={project.id} of={project} />}</Show>
      <BoomboxPanel open={view === "boombox"} controls={song} onPlaying={playing} />
      <Show when={!ready} ms={900}><Lantern load={load} onSkip={() => setList(true)} /></Show>
      <Show when={list} ms={320}><PlainList onClose={() => setList(false)} /></Show>
      {onTV && !list && matchMedia("(hover: hover) and (pointer: fine)").matches && <Hand />}
    </main>
  );
}

/** The loader: a lantern whose flame grows as the hut arrives. */
function Lantern({ load, onSkip }: { load: number; onSkip: () => void }) {
  return (
    <div className="loading" style={{ "--load": load } as CSSProperties}>
      <div role="status"><span className="sr">Loading the hut</span>
        <svg className="lantern" viewBox="0 0 120 190" width="120" height="190" aria-hidden="true">
          <circle className="glow" cx="60" cy="112" r="58" /><path className="iron" d="M60 6v22M42 48c0-13 8-20 18-20s18 7 18 20M34 60l10-12h32l10 12zM36 60v92M84 60v92M60 60v18M28 152h64l6 14H22z" />
          <path className="flame" d="M60 142c-13 0-19-9-19-19 0-14 14-22 19-41 5 19 19 27 19 41 0 10-6 19-19 19z" /><path className="heart" d="M60 141c-6 0-9-4-9-9 0-7 6-11 9-20 3 9 9 13 9 20 0 5-3 9-9 9z" /></svg></div>
      <p>Mason Allen</p><button type="button" className="quiet" onClick={onSkip}>Skip to the plain list</button>
    </div>
  );
}
