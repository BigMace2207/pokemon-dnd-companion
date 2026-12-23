import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { fetchSong, isOwner, openUrl, parseSpotify, saveSong, type Song } from "./spotify";
import { embedSrc, useDeck } from "./deck";
import { Show } from "./Panels";

const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
export type SongControls = { toggle(): void };

/** The boombox: one song from Spotify, set by the site's owner. Spotify's own player does the playing, out of sight (see deck.ts), so
 *  this stays mounted while the panel is closed and the music carries on. */
export default function BoomboxPanel({ open, controls, onPlaying }: { open: boolean; controls: { current: SongControls | null }; onPlaying: (on: boolean) => void }) {
  const [song, setSong] = useState<Song | null>(null), [owner, setOwner] = useState(false), [editing, setEditing] = useState(false), [text, setText] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null), scrub = useRef<HTMLInputElement>(null), times = useRef<HTMLSpanElement>(null), dragging = useRef(false), draw = useRef(() => {});
  const { deck, position, toggle, seek } = useDeck(song?.spotify || null, frame, () => draw.current());
  controls.current = song?.spotify && !deck.failed ? { toggle } : null;
  useEffect(() => { onPlaying(deck.playing); }, [deck.playing, onPlaying]);
  useEffect(() => { let live = true; void fetchSong().then((s) => live && setSong(s)); void isOwner().then((o) => live && setOwner(o)); return () => { live = false; }; }, []);
  // the bar and clock move every frame, so they are written straight to the page
  draw.current = () => {
    const p = position(), d = deck.duration, bar = scrub.current; if (dragging.current) return;
    if (bar) { bar.value = String(p); bar.style.setProperty("--p", d ? `${Math.min(100, (p / d) * 100)}%` : "0%"); }
    if (times.current) times.current.textContent = d ? `${clock(p)} / ${clock(d)}` : "0:00";
  };
  useLayoutEffect(() => { draw.current(); });
  useEffect(() => { if (!deck.playing || !open) return; let raf = requestAnimationFrame(function f() { draw.current(); raf = requestAnimationFrame(f); }); return () => cancelAnimationFrame(raf); }, [deck.playing, open]);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (parseSpotify(text) === null) { setNote("That isn't a Spotify track, album, playlist, artist, episode or show link."); return; }
    setBusy(true); setNote("");
    try { const s = await saveSong(text); setSong(s); setText(""); setNote(s.spotify ? "Saved. It's live." : "Cleared."); if (s.spotify) setEditing(false); } catch (err) { setNote(err instanceof Error ? err.message : "Couldn't save that."); }
    setBusy(false);
  };
  const title = song?.title || "A song I like", preview = deck.duration > 0 && deck.duration <= 32_000, has = !!song?.spotify;
  const status = deck.failed ? "The player didn't load. Use the link below." : !deck.ready ? "Tuning in…" : deck.buffering ? "Loading…" : preview ? `${Math.round(deck.duration / 1000)}s preview` : "";
  return (
    <>
      {has && <iframe ref={frame} className="engine" title="Spotify player (controlled by the boombox)" src={embedSrc(song!.spotify)} width="300" height="80" allow="autoplay; encrypted-media" tabIndex={-1} aria-hidden="true" />}
      <Show when={open}>
        <section className="card song" aria-label="A song I like">
          {song && !has ? <p>No song in the boombox yet.</p> : (
            <>
              <div className="song-row">
                <button type="button" className="play" onClick={toggle} disabled={!deck.ready} aria-label={deck.playing ? `Pause ${title}` : `Play ${title}`}>
                  <svg viewBox="0 0 16 16" width="22" height="22" fill="currentColor" aria-hidden="true">{deck.playing ? <><rect x="3.5" y="2.5" width="3" height="11" rx="1" /><rect x="9.5" y="2.5" width="3" height="11" rx="1" /></> : <path d="M4.6 2.9v10.2a.6.6 0 0 0 .92.5l8.1-5.1a.6.6 0 0 0 0-1L5.52 2.4a.6.6 0 0 0-.92.5z" />}</svg>
                </button>
                <div className="song-main"><h2>{title}</h2>
                  <input ref={scrub} type="range" min={0} max={deck.duration || 1} step={250} defaultValue={0} disabled={!deck.ready || !deck.duration} aria-label="Song position" onPointerDown={() => { dragging.current = true; }} onPointerUp={() => { dragging.current = false; }} onBlur={() => { dragging.current = false; }}
                    onChange={(e) => { const n = Number(e.currentTarget.value); e.currentTarget.style.setProperty("--p", `${(n / (deck.duration || 1)) * 100}%`); seek(n); }} />
                  <p className="fine"><span ref={times}>0:00</span><span role="status">{status}</span></p></div>
              </div>
              {song && <a className="quiet" href={openUrl(song.spotify)} target="_blank" rel="noopener noreferrer">{preview ? "Hear the full song on Spotify" : "Open in Spotify"}</a>}
            </>
          )}
          {owner && <button type="button" className="quiet" aria-expanded={editing} onClick={() => setEditing((x) => !x)}>Change the song</button>}
          {owner && editing && (
            <form onSubmit={submit}><label htmlFor="song">Paste a Spotify link (only you see this)</label>
              <div className="song-form"><input id="song" type="url" inputMode="url" autoComplete="off" placeholder="https://open.spotify.com/…" value={text} onChange={(e) => { setText(e.target.value); setNote(""); }} /><button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div></form>
          )}
          {note && <p role="status">{note}</p>}
        </section>
      </Show>
    </>
  );
}
