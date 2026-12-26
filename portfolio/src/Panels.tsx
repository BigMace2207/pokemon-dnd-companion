import { useEffect, useRef, useState, type ReactNode } from "react";
import { ABOUT, BEST, CONTACT, DND, PROJECTS, QUOTES, SKILLS, WORK, type Project, type Skill } from "./data";
import { CV, CV_PDF, type Entry } from "./cv";
import { CASES, DEVLOG, SAMPLES, type Sample } from "./story";
import { Clip, Spin } from "./Media";
import type { Over } from "./routes";

export const MAILTO = `mailto:${CONTACT.email}?subject=${encodeURIComponent(CONTACT.subject)}&body=${encodeURIComponent(CONTACT.body)}`;
const pdf = import.meta.env.BASE_URL + CV_PDF, ext = { target: "_blank", rel: "noopener noreferrer" };

/** Keeps something on the page for a moment after it is dismissed, so it can leave the way it came. */
export function Show({ when, ms = 260, children }: { when: boolean; ms?: number; children: ReactNode }) {
  const [up, setUp] = useState(when), last = useRef(children); if (when) last.current = children;
  useEffect(() => { if (when) { setUp(true); return; } const t = setTimeout(() => setUp(false), ms); return () => clearTimeout(t); }, [when, ms]);
  return when || up ? <div className="show" data-leaving={!when} inert={!when}>{when ? children : last.current}</div> : null;
}
/** Moves keyboard focus into a panel when it opens. */
export function Panel({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  const el = useRef<HTMLElement>(null); useEffect(() => { el.current?.focus({ preventScroll: true }); }, []);
  return <section ref={el} tabIndex={-1} className={className} aria-label={label}>{children}</section>;
}

export function ContactCard({ onLetter }: { onLetter: () => void }) {
  return (
    <Panel label="Contact me" className="card">
      <div className="card-body"><h2>Contact me</h2><p>Open for remote coding commissions. Tell me what you need and I'll reply with a scope, a fixed price and a delivery date.</p>
      <ul className="services">{CONTACT.services.map((s) => <li key={s}>{s}</li>)}</ul>
      <p className="pair"><a className="quiet" href={CONTACT.linkedin} {...ext}>LinkedIn</a><a className="quiet" href={CONTACT.github} {...ext}>GitHub</a></p></div>
      <div className="card-row"><button type="button" className="btn" onClick={onLetter}>Write me a letter</button><a className="btn plain" href={MAILTO}>Email me</a></div><p className="fine address">{CONTACT.email}</p>
    </Panel>
  );
}
/** The card for a project that has an object of its own in the hut. */
export function ProjectCard({ of: p, onOver }: { of: Project; onOver: (o: Over) => void }) {
  return (
    <Panel label={p.title} className={p.spin ? "card with-spin" : "card"}>
      <div className="card-body">{p.spin ? <Spin /> : p.clip ? <Clip of={p} /> : p.img && <img className="shot" src={p.img} width="1280" height="720" alt={`${p.title}, a screenshot`} />}
        <h2>{p.title}</h2><p className="fine">{p.kicker}, {p.year}</p><p className="about">{p.desc}</p></div>
      {(p.link || p.story) && <div className="card-row">{p.link && <a className="btn" href={p.link} {...ext}>Open {p.title}</a>}{p.story && <button type="button" className="btn plain" onClick={() => onOver(`case/${p.id}`)}>Case study</button>}</div>}
    </Panel>
  );
}
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
/** The notebook on the porch table. */
export function Devlog() {
  return <Panel label="Devlog" className="card log"><div className="card-body"><h2>Devlog</h2><p className="fine">What I've been making, newest first</p><ol className="days">{DEVLOG.map((e) => <li key={e.date + e.title}><p className="fine"><time dateTime={e.date}>{day(e.date)}</time>, {e.project}</p><h3>{e.title}</h3><p>{e.text}</p></li>)}</ol></div></Panel>;
}
/** The pinboard by the door. */
export function QuotesCard() {
  return <Panel label="What people have said" className="card"><div className="card-body"><h2>What people have said</h2>{QUOTES.map((q) => <figure key={q.who} className="quote"><blockquote>{q.words}</blockquote><figcaption className="fine">{q.who}, {q.role}</figcaption></figure>)}</div></Panel>;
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

/** A page over the hut, with the same way out in the same place. */
function Page({ label, onClose, children }: { label: string; onClose?: () => void; children: ReactNode }) {
  return <Panel label={label} className="list"><div className="list-in">{onClose && <button type="button" className="btn plain list-close" onClick={onClose}>Back to the hut</button>}{children}</div></Panel>;
}
type PageProps = { onClose?: () => void; onOver: (o: Over) => void };
const Thumb = ({ of: p }: { of: Project }) => (p.tile ? <img className="thumb" src={p.tile} width="640" height="496" loading="lazy" alt="" /> : <i className="thumb" />);
const Story = ({ id, onOver }: { id: string; onOver: (o: Over) => void }) => <button type="button" className="quiet" onClick={() => onOver(`case/${id}`)}>Case study</button>;

/** For anyone hiring: the best three, the CV and how to reach me, on one screen. */
export function HirePage({ onClose, onOver, onLetter }: PageProps & { onLetter?: () => void }) {
  return (
    <Page label="Hire me" onClose={onClose}>
      <h2>Mason Allen</h2><p className="lead">{CV.role}</p>
      <p className="pair">{onLetter ? <button type="button" className="btn" onClick={onLetter}>Write me a letter</button> : <a className="btn" href={MAILTO}>Email me</a>}<a className="btn plain" href={pdf} download>CV (PDF)</a></p>
      <p className="fine address">{CONTACT.email}</p>
      <div className="best">{BEST.map((p) => <article key={p.id}><img src={p.img} width="1280" height="720" alt={`${p.title}, a screenshot`} /><h4>{p.title}</h4><p className="fine">{p.kicker}</p><p className="pair">{p.link && <a className="quiet" href={p.link} {...ext}>Open it</a>}{p.story && <Story id={p.id} onOver={onOver} />}</p></article>)}</div>
      <p>{CV.profile}</p>
    </Page>
  );
}
const Code = ({ of: s }: { of: Sample }) => <section className="sample"><h4>{s.title}</h4><p className="fine">{s.from}, {s.lang}</p><p>{s.note}</p><pre tabIndex={0} aria-label={`${s.title}, code`}><code>{s.code}</code></pre></section>;
export function CodePage({ onClose, onOver }: PageProps) {
  return <Page label="Code samples" onClose={onClose}><h2>Code samples</h2><p>Short pieces from my own projects, copied as they are, with a note on what each one is for.</p>{SAMPLES.map((s) => <Code key={s.id} of={s} />)}<p className="pair"><button type="button" className="btn plain" onClick={() => onOver("list")}>All links</button><a className="btn plain" href={CONTACT.github} {...ext}>GitHub</a></p></Page>;
}
export function CasePage({ id, onClose, onOver }: PageProps & { id: string }) {
  const c = CASES[id], p = PROJECTS[id];
  return (
    <Page label={`Case study: ${c.title}`} onClose={onClose}>
      <h2>{c.title}</h2><p className="lead">{c.lead}</p><Clip of={p} />
      <dl className="facts">{c.facts.map(([n, what]) => <div key={what}><dt>{n}</dt><dd>{what}</dd></div>)}</dl>
      <h3>The problem</h3>{c.problem.map((t) => <p key={t}>{t}</p>)}
      <h3>The choices</h3><ul className="choices">{c.choices.map((x) => <li key={x.name}><h4>{x.name}</h4><p>{x.why}</p></li>)}</ul>
      <h3>The result</h3>{c.result.map((t) => <p key={t}>{t}</p>)}
      <h3>From the code</h3>{c.code.map((k) => <Code key={k} of={SAMPLES.find((s) => s.id === k)!} />)}
      <p className="pair">{p.link && <a className="btn" href={p.link} {...ext}>Open {p.title}</a>}<button type="button" className="btn plain" onClick={() => onOver("code")}>More code</button></p>
    </Page>
  );
}

/** Everything in the hut as an ordinary page: for keyboards, screen readers, slow machines and anyone in a hurry. */
export function PlainList({ note, onClose, onOver }: PageProps & { note?: string }) {
  const [skill, setSkill] = useState<Skill | null>(null), groups = WORK.map((g) => ({ ...g, projects: g.projects.filter((p) => !skill || p.skills?.includes(skill)) })).filter((g) => g.projects.length), n = groups.reduce((a, g) => a + g.projects.length, 0);
  return (
    <Page label="Everything as a list" onClose={onClose}>
      <h2>Mason Allen</h2>{note && <p>{note}</p>}<p>{ABOUT.projects[0].desc}</p>
      <p className="pair"><a className="btn" href={MAILTO}>Email me</a><a className="btn plain" href={pdf} download>CV (PDF)</a><button type="button" className="btn plain" onClick={() => onOver("code")}>Code samples</button><a className="btn plain" href={DND} {...ext}>FluxDev D&D</a></p>
      <p className="pair"><a className="quiet" href={CONTACT.linkedin} {...ext}>LinkedIn</a><a className="quiet" href={CONTACT.github} {...ext}>GitHub</a></p>
      <div className="filter"><p id="by-skill">Show work in</p><div className="chips" role="group" aria-labelledby="by-skill"><button type="button" className="chip" aria-pressed={!skill} onClick={() => setSkill(null)}>Everything</button>{SKILLS.map((k) => <button key={k} type="button" className="chip" aria-pressed={skill === k} onClick={() => setSkill(skill === k ? null : k)}>{k}</button>)}</div><p className="sr" aria-live="polite">{n} projects shown</p></div>
      {groups.map((g) => <section key={g.id}><h3>{g.name}</h3>{g.projects.map((p) => <div key={p.id} className="item with-shot"><Thumb of={p} /><div><h4>{p.link ? <a href={p.link} {...ext}>{p.title}</a> : p.title}</h4><p className="fine">{p.kicker}, {p.year}</p><p>{p.desc}</p>{p.story && <Story id={p.id} onOver={onOver} />}</div></div>)}</section>)}
      {!skill && <section><h3>About me</h3>{ABOUT.projects.slice(1).map((p) => <div key={p.id} className="item"><h4>{p.title}</h4><p>{p.desc}</p></div>)}</section>}
    </Page>
  );
}
