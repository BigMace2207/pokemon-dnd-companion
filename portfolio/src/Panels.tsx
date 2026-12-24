import { useEffect, useRef, useState, type ReactNode } from "react";
import { ABOUT, CONTACT, DND, WORK, type Project } from "./data";
import { CV, CV_PDF, type Entry } from "./cv";

export const MAILTO = `mailto:${CONTACT.email}?subject=${encodeURIComponent(CONTACT.subject)}&body=${encodeURIComponent(CONTACT.body)}`;
const pdf = import.meta.env.BASE_URL + CV_PDF, ext = { target: "_blank", rel: "noopener noreferrer" };

/** Keeps something on the page for a moment after it is dismissed, so it can leave the way it came. */
export function Show({ when, ms = 260, children }: { when: boolean; ms?: number; children: ReactNode }) {
  const [up, setUp] = useState(when), last = useRef(children); if (when) last.current = children;
  useEffect(() => { if (when) { setUp(true); return; } const t = setTimeout(() => setUp(false), ms); return () => clearTimeout(t); }, [when, ms]);
  return when || up ? <div className="show" data-leaving={!when} inert={!when}>{when ? children : last.current}</div> : null;
}
/** Moves keyboard focus into a panel when it opens. */
function Panel({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  const el = useRef<HTMLElement>(null); useEffect(() => { el.current?.focus({ preventScroll: true }); }, []);
  return <section ref={el} tabIndex={-1} className={className} aria-label={label}>{children}</section>;
}

export function ContactCard() {
  return (
    <Panel label="Contact me" className="card">
      <div className="card-body"><h2>Contact me</h2><p>Open for remote coding commissions. Tell me what you need and I'll reply with a scope, a fixed price and a delivery date.</p>
      <ul className="services">{CONTACT.services.map((s) => <li key={s}>{s}</li>)}</ul>
      <p className="pair"><a className="quiet" href={CONTACT.linkedin} {...ext}>LinkedIn</a><a className="quiet" href={CONTACT.github} {...ext}>GitHub</a></p></div>
      <a className="btn" href={MAILTO}>Email me</a><p className="fine address">{CONTACT.email}</p>
    </Panel>
  );
}
/** The card for a project that has an object of its own in the hut. */
export function ProjectCard({ of: p }: { of: Project }) {
  return (
    <Panel label={p.title} className="card">
      <div className="card-body">{p.img && <img className="shot" src={p.img} width="1280" height="720" alt={`${p.title}, a screenshot`} />}
        <h2>{p.title}</h2><p className="fine">{p.kicker}, {p.year}</p><p className="about">{p.desc}</p></div>
      {p.link && <a className="btn" href={p.link} {...ext}>Open {p.title}</a>}
    </Panel>
  );
}
const Entries = ({ of }: { of: Entry[] }) => <>{of.map((e) => <div key={e.title} className="cv-entry"><h4>{e.title}</h4><p className="cv-when">{e.when}</p><ul>{e.lines.map((l) => <li key={l}>{l}</li>)}</ul></div>)}</>;
export function CVSheet({ onClose }: { onClose: () => void }) {
  return (
    <Panel label="My CV" className="sheet">
      <div className="sheet-bar"><a className="btn" href={pdf} download>Download PDF</a><button type="button" className="btn plain" onClick={onClose}>Put it back</button></div>
      <article className="cv"><h2>{CV.name}</h2><p className="cv-role">{CV.role}</p><p className="cv-contact">{CV.contact.map(([t, h]) => (h ? <a key={t} href={h} {...ext}>{t}</a> : <span key={t}>{t}</span>))}</p>
        <h3>Profile</h3><p>{CV.profile}</p><h3>Technical skills</h3>{CV.skills.map(([a, b]) => <p key={a}><strong>{a}:</strong> {b}</p>)}
        <h3>Highlighted projects</h3><Entries of={CV.highlights} /><h3>Other projects</h3><Entries of={CV.projects} /><h3>Experience</h3><Entries of={CV.experience} /><h3>Education and certifications</h3><Entries of={CV.education} /></article>
    </Panel>
  );
}

/** Everything in the hut as an ordinary page: for keyboards, screen readers, slow machines and anyone in a hurry. */
export function PlainList({ note, onClose }: { note?: string; onClose?: () => void }) {
  return (
    <Panel label="Everything as a list" className="list">
      <div className="list-in">
        {onClose && <button type="button" className="btn plain list-close" onClick={onClose}>Back to the hut</button>}
        <h2>Mason Allen</h2>{note && <p>{note}</p>}<p>{ABOUT.projects[0].desc}</p>
        <p className="pair"><a className="btn" href={MAILTO}>Email me</a><a className="btn plain" href={pdf} download>CV (PDF)</a><a className="btn plain" href={DND} {...ext}>FluxDev D&D</a></p>
        <p className="pair"><a className="quiet" href={CONTACT.linkedin} {...ext}>LinkedIn</a><a className="quiet" href={CONTACT.github} {...ext}>GitHub</a></p>
        {WORK.map((g) => <section key={g.id}><h3>{g.name}</h3>{g.projects.map((p) => <div key={p.id} className="item with-shot">{p.tile ? <img className="thumb" src={p.tile} width="640" height="496" loading="lazy" alt="" /> : <i className="thumb" />}<div><h4>{p.link ? <a href={p.link} {...ext}>{p.title}</a> : p.title}</h4><p className="fine">{p.kicker}, {p.year}</p><p>{p.desc}</p></div></div>)}</section>)}
        <section><h3>About me</h3>{ABOUT.projects.slice(1).map((p) => <div key={p.id} className="item"><h4>{p.title}</h4><p>{p.desc}</p></div>)}</section>
      </div>
    </Panel>
  );
}
