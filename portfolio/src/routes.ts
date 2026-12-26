import type { View } from "./scene/world";
import { CHANNELS } from "./data";
import { CASES } from "./story";

/* Every object, channel and page has its own address after the #, so any of them can be linked to: #/quire (the spellbook), #/projects/quire (its
   channel on the television), #/case/quire, #/cv, #/contact, #/letter, #/devlog, #/hire, #/code, #/list and #/built. */
export type Over = "list" | "hire" | "code" | `case/${string}`;
export type Place = { view: View; channel: string | null; over: Over | null; built: boolean };
const NAMES: Partial<Record<View, string>> = { outside: "", tv: "projects", phone: "contact", dnd: "fluxdev-dnd", boombox: "song", quotes: "words" };
const VIEWS: View[] = ["outside", "inside", "tv", "dnd", "boombox", "phone", "cv", "letter", "devlog", "quotes", "quire", "wandering", "brain", "nova", "xr"];
const name = (v: View) => NAMES[v] ?? v;

export function address(p: Place): string {
  const path = p.over ?? (p.built ? "built" : p.view === "tv" && p.channel ? `projects/${p.channel}` : name(p.view)); return path ? `#/${path}` : "";
}
export function parse(hash: string): Place {
  const path = hash.replace(/^#\/?/, "").toLowerCase(), [a, b] = path.split("/"), at: Place = { view: "outside", channel: null, over: null, built: false };
  if (a === "list" || a === "hire" || a === "code") return { ...at, over: a }; if (a === "case" && CASES[b]) return { ...at, over: `case/${b}` }; if (a === "built") return { ...at, built: true };
  const view = VIEWS.find((v) => name(v) === a) ?? "outside"; return { ...at, view, channel: view === "tv" && CHANNELS.some((c) => c.id === b) ? b : null };
}
/** Puts the address in the bar without adding a step to the browser's Back button. */
export function show(p: Place) { const to = address(p); if (to !== location.hash) history.replaceState(null, "", to || location.pathname + location.search); }
