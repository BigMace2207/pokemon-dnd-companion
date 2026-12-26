import { useEffect, useRef, type RefObject } from "react";
import { TVMenu, type TVAction } from "./scene/tvmenu";

/** The television on a phone: the same menu, drawn at the phone's own resolution over the whole screen instead of onto a small set in the scene. */
export function TVScreen({ menu, reduced, first, onAction, onChannel, onReady }: { menu: RefObject<TVMenu | null>; reduced: boolean; first: string | null; onAction: (a: TVAction) => void; onChannel: (id: string | null) => void; onReady: () => void }) {
  const box = useRef<HTMLDivElement>(null), calls = useRef({ onAction, onChannel, onReady }); calls.current = { onAction, onChannel, onReady }; const open = useRef(first);
  useEffect(() => {
    const m = new TVMenu(reduced, "screen"), el = box.current!, c = m.canvas; menu.current = m; m.active = true; m.onAction = (a) => calls.current.onAction(a); m.onChange = (p) => calls.current.onChannel(p?.id ?? null); el.append(c); c.setAttribute("aria-hidden", "true");
    const fit = () => m.fit(el.clientWidth, el.clientHeight, Math.min(3, devicePixelRatio || 1)); fit(); const ro = new ResizeObserver(fit); ro.observe(el);
    let down: { x: number; id: number; far: boolean } | null = null; const at = (e: PointerEvent) => { const b = c.getBoundingClientRect(); return m.point((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); };
    const start = (e: PointerEvent) => { if (down) return; down = { x: e.clientX, id: e.pointerId, far: false }; c.setPointerCapture(e.pointerId); at(e); };
    const move = (e: PointerEvent) => { if (!down) { if (e.pointerType === "mouse") at(e); return; } if (down.id !== e.pointerId) return; const d = e.clientX - down.x; if (Math.abs(d) > 9) { down.far = true; m.leave(); } if (down.far) m.pull(d / c.clientWidth); };
    const end = (e: PointerEvent) => { if (!down || down.id !== e.pointerId) return; const d = down; down = null; if (d.far) m.pull((e.clientX - d.x) / c.clientWidth, true); else if (e.type === "pointerup") { at(e); m.press(); } if (e.pointerType !== "mouse") m.leave(); };
    c.addEventListener("pointerdown", start); c.addEventListener("pointermove", move); c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end);
    let last = performance.now(), raf = requestAnimationFrame(function f(t) { m.update(Math.min(.05, (t - last) / 1000)); last = t; raf = requestAnimationFrame(f); }); m.update(0); if (open.current) m.tune(open.current); calls.current.onReady();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); menu.current = null; m.dispose(); c.remove(); };
  }, [menu, reduced]);
  return <div ref={box} className="tv-screen" />;
}

/** The pointer for the television: a hand that leans the way it is moving. Drawn for this page. Only for a mouse. */
export function Hand() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const p = { x: -99, y: -99, lean: 0, vx: 0, seen: false, down: false }, still = matchMedia("(prefers-reduced-motion: reduce)").matches; let raf = 0, last = performance.now();
    const move = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; if (p.seen) p.vx += e.clientX - p.x; p.x = e.clientX; p.y = e.clientY; p.seen = true; };
    const press = (e: PointerEvent) => { p.down = e.type === "pointerdown"; }, gone = () => { p.seen = false; };
    addEventListener("pointermove", move, true); addEventListener("pointerdown", press, true); addEventListener("pointerup", press, true); document.documentElement.addEventListener("pointerleave", gone);
    raf = requestAnimationFrame(function f(t) {
      const dt = Math.min(.05, (t - last) / 1000); last = t; const to = still ? 0 : Math.max(-24, Math.min(24, p.vx * .9)); p.vx *= Math.exp(-dt * 12); p.lean += (to - p.lean) * (1 - Math.exp(-dt * 11));
      if (el.current) { el.current.style.opacity = p.seen ? "1" : "0"; el.current.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${(p.lean - 8).toFixed(1)}deg) scale(${p.down ? .9 : 1})`; } raf = requestAnimationFrame(f);
    });
    return () => { cancelAnimationFrame(raf); removeEventListener("pointermove", move, true); removeEventListener("pointerdown", press, true); removeEventListener("pointerup", press, true); document.documentElement.removeEventListener("pointerleave", gone); };
  }, []);
  return (
    <div ref={el} className="hand" aria-hidden="true">
      <svg viewBox="0 0 60 76" width="60" height="76"><path d="M23 6c3.6 0 6 2.7 6 6.500V31c1-1.7 2.8-2.6 4.9-2.6 2.7 0 4.7 1.5 5.5 3.8 1-1.2 2.5-1.9 4.3-1.9 2.9 0 5 1.9 5.6 4.7.9-.7 2-1.1 3.3-1.1 3.4 0 5.4 2.5 5.4 6.200V52c0 12.5-7.6 20-19.5 20-9.2 0-14.6-3.6-19-11.200L9.6 45.500c-1.9-3.3-1.2-6.7 1.5-8.3 2.3-1.4 4.7-.8 6.3 1.300V12.500C17.4 8.7 19.6 6 23 6z" fill="#fff" stroke="#2f9fce" strokeWidth="3" strokeLinejoin="round" /><path d="M29 31v11M39.4 33v9.500M49.3 36v7" fill="none" stroke="#b9dcec" strokeWidth="2.4" strokeLinecap="round" /></svg>
    </div>
  );
}
