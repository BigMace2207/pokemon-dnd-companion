import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { HOTSPOTS, isToy, World, type Quality, type Spot, type View } from "./scene/world";
import type { TVAction, TVMenu } from "./scene/tvmenu";
import { CasePage, CodePage, CVSheet, ContactCard, Devlog, HirePage, PlainList, ProjectCard, QuotesCard, Show } from "./Panels";
import Letter from "./Letter";
import Tour from "./Tour";
import Loader from "./Loader";
import { Hand, TVScreen } from "./Television";
import { setSound, soundOn } from "./sound";
import BoomboxPanel, { type SongControls } from "./Song";
import { DND, PROJECTS } from "./data";
import { parse, show, type Over } from "./routes";
import { seen } from "./seen";
import type { Studio } from "./scene/studio";
const Workbook = lazy(() => import("./Workbook"));

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A first guess from the device; the scene drops a level by itself if frames are slow. ?q=high|medium|low overrides it. */
function quality(): Quality {
  const q = new URLSearchParams(location.search).get("q"); if (q === "high" || q === "medium" || q === "low") return q;
  const small = Math.min(screen.width, screen.height) < 600, touch = matchMedia("(pointer: coarse)").matches; return small ? "low" : touch || navigator.hardwareConcurrency <= 4 ? "medium" : "high";
}
const PLACE: Record<View, string> = { outside: "Outside the hut", inside: "Inside the hut", tv: "The television: my projects", dnd: "The D&D table", boombox: "The boombox", phone: "The phone", cv: "My CV", quire: "The spellbook: Quire", wandering: "The painting: Wandering", brain: "The chest: Second Brain", nova: "The orrery: Fluxdev Nova", xr: "The medicine cabinet: Medical Assets", letter: "The letter box", devlog: "The notebook: my devlog", quotes: "The pinboard: what people have said" };
const small = () => Math.min(innerWidth, innerHeight) < 600;
const Pin = () => <i className="pin" aria-hidden="true" />;

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null), world = useRef<World | null>(null), song = useRef<SongControls | null>(null);
  const [view, setView] = useState<View>("outside"), [load, setLoad] = useState(0), [ready, setReady] = useState(false), [lost, setLost] = useState(false), [over, setOver] = useState<Over | null>(() => parse(location.hash).over), [tour, setTour] = useState(false), [studio, setStudio] = useState<Studio | null>(null), [built, setBuilt] = useState(false), [hover, setHover] = useState<Spot | null>(null), [moved, setMoved] = useState(false), [channel, setChannel] = useState<string | null>(null), [arrived, setArrived] = useState<View | null>(null), [covered, setCovered] = useState(false), [noise, setNoise] = useState(soundOn);
  const phoneTV = useRef<TVMenu | null>(null), first = useRef(parse(location.hash)), viewNow = useRef(view), overNow = useRef(over); viewNow.current = view; overNow.current = over; const onTV = view === "tv", full = onTV && covered;

  const pick = useCallback((id: Spot) => {
    const w = world.current; if (!w) return;
    if (isToy(id)) { w.play(id); return; }
    if (id === "boombox") song.current?.toggle();                                   // one click plays or pauses, wherever you stand
    if (id === "dnd" && viewNow.current === "dnd") { window.open(DND, "_blank", "noopener"); return; }   // the table itself is a button once you're at it
    w.goto(id);
  }, []);
  /** From the hut to the studio where it was made, by way of a blueprint (scene/studio.ts). It is fetched the first time it is asked for. */
  const build = useCallback(async () => {
    const w = world.current; if (!w || w.studio) return; setTour(false); setOver(null); setBuilt(true);
    try { const { Studio } = await import("./scene/studio"); if (!world.current) return; const s = new Studio(w, calm()); setStudio(s); s.onLeft = () => { setStudio(null); setBuilt(false); }; await s.enter(); }
    catch (e) { console.error(e); setStudio(null); setBuilt(false); }
  }, []);
  const menuDoes = useCallback((a: TVAction) => { if (a.type === "link") window.open(a.href, "_blank", "noopener"); else if (a.type === "case") setOver(`case/${a.id}`); else if (a.type === "built") void build(); else world.current?.goto(a.type === "cv" ? "cv" : "phone"); }, [build]);
  const back = useCallback(() => { if (phoneTV.current && viewNow.current === "tv") { if (phoneTV.current.key("Escape")) return; } world.current?.back(); }, []);

  useEffect(() => {
    let w: World;
    try {
      w = new World(canvas.current!, {
        onProgress: setLoad, onReady: () => { setReady(true); seen("visit"); const f = first.current; if (f.channel) world.current?.menu.tune(f.channel); if (f.built) void build(); }, onView: (x) => { setView(x); setMoved(true); setArrived(null); setCovered(false); setChannel(null); }, onArrive: setArrived, onHover: setHover, onPick: pick, onLost: () => setLost(true), onChannel: setChannel,
        onMenu: menuDoes,
      }, { quality: quality(), reduced: calm(), start: first.current.view, fx: new URLSearchParams(location.search).get("fx") ?? "" });
    } catch (e) { console.error(e); setLost(true); return; }
    world.current = w; if (import.meta.env.DEV || new URLSearchParams(location.search).has("debug")) (window as unknown as { world: World }).world = w;
    return () => { w.dispose(); world.current = null; };
  }, [pick, menuDoes, build]);
  // a phone gets the television full screen once the camera has reached it, and the scene behind it rests
  const tvFull = onTV && arrived === "tv" && small();
  useEffect(() => { if (world.current) world.current.paused = covered; }, [covered]);
  // the address bar follows along, and an address typed or pasted into it is gone to
  useEffect(() => { if (ready || over) show({ view, channel, over, built }); }, [ready, view, channel, over, built]);
  useEffect(() => { const on = () => { const p = parse(location.hash); setOver(p.over); if (p.over) return; if (p.built) { void build(); return; } if (p.view !== viewNow.current) { first.current = p; world.current?.goto(p.view); } if (p.channel) (phoneTV.current ?? world.current?.menu)?.tune(p.channel); }; addEventListener("hashchange", on); return () => removeEventListener("hashchange", on); }, [build]);
  useEffect(() => { seen(channel ?? (view === "dnd" ? "hub" : view)); if (over?.startsWith("case/")) seen(over.slice(5)); }, [channel, view, over]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const w = world.current; if (!w || e.ctrlKey || e.metaKey || e.altKey) return;
      if (overNow.current) { if (e.key === "Escape") setOver(null); return; } if (w.studio) return;
      const on = e.target as HTMLElement, control = !!on.closest?.("a, button, input, textarea, form"), v = viewNow.current;
      if (v === "tv" && !control && (phoneTV.current ?? w.menu).key(e.key)) { e.preventDefault(); return; }
      if (e.key === "Escape") { if (v !== "outside") back(); return; }
      if (control || on.closest?.(".sheet")) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (d) { w.turnHead(d[0], d[1]); e.preventDefault(); }
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, [back]);

  const playing = useCallback((on: boolean) => world.current?.setPlaying(on), []);
  if (lost) return <main className="flat"><h1 className="sr">Mason Allen, portfolio</h1><Pages over={over ?? "list"} onOver={setOver} note="The 3D hut couldn't start on this device, so here is everything in it." /></main>;
  const project = PROJECTS[view === "dnd" ? "hub" : view], tags = HOTSPOTS.map((h) => (
    <button key={h.id} ref={(el) => { world.current?.setTag(h.id, el); }} type="button" className={h.minor ? "tag minor" : "tag"} data-hover={hover === h.id} data-id={h.id} aria-label={h.label} tabIndex={h.from.includes(view) ? 0 : -1} onClick={() => pick(h.id)}><span>{h.label}</span>{h.minor && <Pin />}</button>
  ));
  return (
    <main className="stage" data-view={view} data-hand={onTV && !over && !built} data-full={full} data-channel={full && !!channel} data-built={built} data-tour={tour}>
      <h1 className="sr">Mason Allen, portfolio</h1>
      <canvas ref={canvas} aria-label="A small hut in a swamp. Use the buttons to move around it." />
      <p className="sr" aria-live="polite">{built ? "The studio where the hut was made" : ready ? PLACE[view] : ""}</p>
      {ready && <nav aria-label="Things in the hut" className="tags">{tags}</nav>}
      {tvFull && <TVScreen menu={phoneTV} reduced={calm()} first={first.current.channel} onAction={menuDoes} onChannel={setChannel} onReady={() => setCovered(true)} />}
      <header className="top"><p className="name">Mason Allen</p><div className="top-right">
        <button type="button" className="btn plain square" aria-pressed={noise} aria-label="Sound" title={noise ? "Turn sound off" : "Turn sound on"} onClick={() => { setSound(!noise); setNoise(!noise); }}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6.5 9H3v6h3.500L11 19z" />{noise ? <path d="M15 9.500a4 4 0 0 1 0 5M17.5 7a7.5 7.5 0 0 1 0 10" /> : <path d="m15.5 9.5 5 5M20.5 9.500l-5 5" />}</svg></button>
        <button type="button" className="btn plain" onClick={() => world.current?.goto("phone")}>Contact<span className="wide"> me</span></button>
        <button type="button" className="btn plain" onClick={() => setOver("list")}>All links</button><button type="button" className="btn hire" onClick={() => setOver("hire")}>Hire me</button></div></header>
      {view !== "outside" && !tour && <button type="button" className="btn plain back" onClick={back}>{onTV && channel ? "Back to channels" : view === "inside" ? "Go outside" : "Step back"}</button>}
      {ready && view === "outside" && !tour && !built && <div className="hint">{!moved && <p>Drag to look around, {matchMedia("(pointer: coarse)").matches ? "tap" : "click"} the hut to go in</p>}<div><button type="button" className="btn plain" onClick={() => setTour(true)}>Take the tour</button><button type="button" className="btn plain" onClick={() => void build()}>How I built this</button></div></div>}
      <Show when={view === "phone" && !tour}><ContactCard onLetter={() => world.current?.goto("letter")} /></Show><Show when={view === "letter"}><Letter onPosted={() => world.current?.post_()} /></Show><Show when={view === "devlog"}><Devlog /></Show><Show when={view === "quotes"}><QuotesCard /></Show>
      <Show when={view === "cv"} ms={420}><CVSheet onClose={back} /></Show><Show when={!!project && !tour}>{project && <ProjectCard key={project.id} of={project} onOver={setOver} />}</Show>
      {tour && <Tour go={(v) => world.current?.goto(v)} onEnd={() => setTour(false)} onHire={() => { setTour(false); setOver("hire"); }} onCV={() => { setTour(false); world.current?.goto("cv"); }} />}
      {studio && <Suspense fallback={null}><Workbook studio={studio} /></Suspense>}
      <BoomboxPanel open={view === "boombox"} controls={song} onPlaying={playing} />
      <Show when={!ready} ms={900}><Loader load={load} onSkip={() => setOver("list")} /></Show>
      <Show when={!!over} ms={320}>{over && <Pages over={over} onOver={setOver} onClose={() => setOver(null)} onLetter={ready ? () => { setOver(null); world.current?.goto("letter"); } : undefined} />}</Show>
      {onTV && !over && !built && matchMedia("(hover: hover) and (pointer: fine)").matches && <Hand />}
    </main>
  );
}

/** The pages that open over the hut. A new one starts at its top. */
function Pages({ over, onOver, onClose, onLetter, note }: { over: Over; onOver: (o: Over) => void; onClose?: () => void; onLetter?: () => void; note?: string }) {
  if (over === "hire") return <HirePage key={over} onClose={onClose} onOver={onOver} onLetter={onLetter} />;
  if (over === "code") return <CodePage key={over} onClose={onClose} onOver={onOver} />;
  if (over.startsWith("case/")) return <CasePage key={over} id={over.slice(5)} onClose={onClose} onOver={onOver} />;
  return <PlainList note={note} onClose={onClose} onOver={onOver} />;
}
