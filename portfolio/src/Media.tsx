import { useEffect, useRef, useState } from "react";
import { SPINS, type Project } from "./data";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A short silent film of a project. It plays by itself unless the visitor asked for less motion, and can always be stopped. */
export function Clip({ of: p }: { of: Project }) {
  const el = useRef<HTMLVideoElement>(null), [on, setOn] = useState(false);
  useEffect(() => { if (!calm()) void el.current?.play().catch(() => {}); }, []);
  return (
    <div className="shot clip"><video ref={el} src={p.clip} poster={p.img} width="960" height="540" muted loop playsInline preload="metadata" aria-label={`${p.title}, a short silent clip`} onPlay={() => setOn(true)} onPause={() => setOn(false)} />
      <button type="button" className="clip-key" aria-label={on ? "Pause the clip" : "Play the clip"} onClick={() => { const v = el.current; if (v) { if (v.paused) void v.play(); else v.pause(); } }}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">{on ? <path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" /> : <path d="M8 5v14l11-7z" />}</svg></button></div>
  );
}

const STEPS = 36, ACROSS = 6;
/** The medical models, turned by dragging: 36 rendered pictures of each, 10 degrees apart. */
export function Spin() {
  const [at, setAt] = useState(0), [turn, setTurn] = useState(3), [up, setUp] = useState<string | null>(null), [touched, setTouched] = useState(false), grab = useRef<{ x: number; from: number } | null>(null), [id, label] = SPINS[at], src = `/assets/portfolio/spin/${id}.webp`, frame = ((Math.round(turn) % STEPS) + STEPS) % STEPS;
  useEffect(() => { let off = false; const i = new Image(); i.onload = () => { if (!off) setUp(id); }; i.src = src; return () => { off = true; }; }, [id, src]);
  useEffect(() => { if (touched || up !== id || calm()) return; let raf = 0, last = performance.now(); raf = requestAnimationFrame(function f(t) { setTurn((v) => v + Math.min(.05, (t - last) / 1000) * 5); last = t; raf = requestAnimationFrame(f); }); return () => cancelAnimationFrame(raf); }, [touched, up, id]);
  return (
    <div className="spin">
      <div className="spin-view" role="slider" tabIndex={0} aria-label={`Turn the ${label.toLowerCase()}`} aria-valuemin={0} aria-valuemax={350} aria-valuenow={frame * 10} aria-valuetext={`${frame * 10} degrees`} data-up={up === id}
        style={up === id ? { backgroundImage: `url(${src})`, backgroundPosition: `${((frame % ACROSS) / (ACROSS - 1)) * 100}% ${(Math.floor(frame / ACROSS) / (ACROSS - 1)) * 100}%` } : undefined}
        onKeyDown={(e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { setTouched(true); setTurn((v) => Math.round(v) + d); e.preventDefault(); e.stopPropagation(); } }}
        onPointerDown={(e) => { setTouched(true); grab.current = { x: e.clientX, from: turn }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const g = grab.current; if (g) setTurn(g.from + ((e.clientX - g.x) / e.currentTarget.clientWidth) * STEPS); }} onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }} />
      <div className="chips" role="group" aria-label="Which model">{SPINS.map(([k, name], i) => <button key={k} type="button" className="chip" aria-pressed={i === at} onClick={() => { setAt(i); setTurn(3); setTouched(false); }}>{name}</button>)}</div>
    </div>
  );
}
