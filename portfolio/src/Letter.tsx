import { useState, type FormEvent } from "react";
import { CONTACT } from "./data";
import { MAILTO, Panel } from "./Panels";

type State = "writing" | "posting" | "posted" | "failed";
const LIMIT = 4000;
/** A letter to me, posted through the box by the door. It only says it was posted once the server has handed it over (server.py, /api/portfolio/letter). */
export default function Letter({ onPosted }: { onPosted: () => void }) {
  const [state, setState] = useState<State>("writing"), [why, setWhy] = useState("");
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); if (state === "posting") return; const f = new FormData(e.currentTarget), body = Object.fromEntries(["name", "email", "message", "website"].map((k) => [k, String(f.get(k) ?? "").trim()])); setState("posting");
    try {
      const r = await fetch("/api/portfolio/letter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), said = await r.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (r.ok && said.ok) { setState("posted"); onPosted(); } else { setWhy(r.status === 503 ? "" : said.error ?? ""); setState("failed"); }
    } catch { setWhy(""); setState("failed"); }
  };
  if (state === "posted") return <Panel label="Letter posted" className="card letter"><div className="card-body"><h2>Your letter is on its way</h2><p>It goes straight to my inbox, and I'll answer at the address you gave.</p></div></Panel>;
  return (
    <Panel label="Write me a letter" className="card letter" data-state={state}>
      <form className="card-body" onSubmit={send}><h2>Write me a letter</h2>
        <label>Your name<input name="name" required maxLength={80} autoComplete="name" /></label>
        <label>Your email, for the reply<input name="email" type="email" required maxLength={160} autoComplete="email" /></label>
        <label>Your letter<textarea name="message" required minLength={10} maxLength={LIMIT} rows={6} placeholder="What you need, by when, and links to anything useful" /></label>
        <label className="trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
        {state === "failed" && <p className="wrong" role="alert">{why || "The post isn't running right now, so your letter wasn't sent."} You can <a href={MAILTO}>email me</a> at {CONTACT.email} instead.</p>}
        <button type="submit" className="btn" disabled={state === "posting"}>{state === "posting" ? "Posting" : "Post it"}</button><p className="fine address">Your name and email are used only to answer you</p>
      </form>
    </Panel>
  );
}
