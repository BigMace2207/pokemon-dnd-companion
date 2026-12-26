import { useEffect, useReducer, useRef } from "react";
import { SPREADS } from "./pages";
import type { Studio } from "./scene/studio";

const Arrow = ({ on }: { on: boolean }) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={on ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} /></svg>;
/** The buttons round the workbook, and its words for anyone who can't see the pages. */
export default function Workbook({ studio: s }: { studio: Studio }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0), home = useRef<HTMLButtonElement>(null);
  useEffect(() => { s.onChange = redraw; redraw(); return () => { s.onChange = () => {}; }; }, [s]);
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === "ArrowRight" || e.key === "PageDown") s.turn(1); else if (e.key === "ArrowLeft" || e.key === "PageUp") s.turn(-1); else if (e.key === "Escape") { if (s.phase === "going") s.skip(); else if (s.reading) s.read(false); else s.leave(); } else return; e.preventDefault(); }; addEventListener("keydown", on); return () => removeEventListener("keydown", on); }, [s]);
  const here = s.phase === "here", [first, last] = s.ends, p = SPREADS[s.spread]; useEffect(() => { if (here) home.current?.focus({ preventScroll: true }); }, [here]);
  if (s.phase === "loading") return <div className="book-bar"><p role="status">Finding the plans</p></div>;
  if (s.phase === "leaving") return null;
  if (!here) return <div className="book-bar end"><button type="button" className="btn plain" onClick={() => s.skip()}>Skip</button></div>;
  return (
    <>
      <button ref={home} type="button" className="btn plain book-home" onClick={() => s.leave()}><Arrow on={false} />Back to the hut</button>
      <nav className="book-bar" aria-label="Workbook">
        <button type="button" className="btn plain square" aria-label="Previous page" disabled={first} onClick={() => s.turn(-1)}><Arrow on={false} /></button><p>{s.spread + 1} of {SPREADS.length}</p><button type="button" className="btn plain square" aria-label="Next page" disabled={last} onClick={() => s.turn(1)}><Arrow on /></button>
        <button type="button" className="btn plain" onClick={() => s.read(!s.reading)}>{s.reading ? "Look up" : "Read the workbook"}</button>
      </nav>
      <section className="sr" aria-live="polite" aria-label="This page of the workbook"><h2>{p.title}</h2>{p.body.map((t) => <p key={t}>{t}</p>)}<dl>{[...(p.rows ?? []), ...(p.right?.rows ?? [])].map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>{p.pics && <p>Pictures: {p.pics.map((x) => x.label).join(", ")}</p>}{p.right?.end && <p>{p.right.end}</p>}</section>
    </>
  );
}
