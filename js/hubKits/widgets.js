// Smart widgets for a D&D hub: small, clean cards the table puts on the shared board that show what's happening and keep
// themselves up to date. A widget is { id, size, title, blurb, dm?, every?, load(ctx, getItem, st), view(model, ctx, getItem, st, size) }:
// load() fetches what it shows (from a cache shared by every widget, so twelve widgets don't mean twelve requests),
// and view() draws it for the size the card is: 1x1 shows the one thing that matters, 1x2 a little more, 2x2 the detail.
// The card redraws only when the model (or its size) changes, so nothing flickers and typing isn't interrupted.
//
// Widgets show what the person looking is allowed to see: they ask the server as the viewer (the map as a player gets it,
// the combat as it's published), so a widget on the shared board never gives away something to anyone who couldn't read it
// elsewhere. The DM's own widgets (weather, combat control) are placed by the DM alone (the server checks).
//
// ctx (built by js/views/hub.js): { me: {id, name}, dm(): bool, dmToken(): string, say(text), open(view), update(item, patch),
//   mine(): the active character's summary, openPlace(pinId, mapId) }.

import { el } from "../ui/components.js";
import { SIZES } from "./paper.js";
import { getPartyMap, listTrainers, getTrainerTeam, getBattleLog, getFullTurn, sendNoteToDm, shopAction } from "../core/network.js";
import { loadSave, writeSave, addBagItem } from "../core/storage.js";
import { gridRef, areaAt } from "../hub/mapView.js";
import { fetchPublicCombat, getCombat, mutateCombat, publishCombat } from "../systems/dnd5e/combatState.js";
import { orderedCombatants, currentCombatant, nextTurn, prevTurn } from "../systems/dnd5e/engine/encounter.js";
import { roll, rollD20 } from "../systems/dnd5e/engine/dice.js";
import { diceRollSound } from "../fx/hubSound.js";
import { activeCharacter } from "../systems/dnd5e/store.js";
import { getPlan } from "../planner/store.js";
import { kindOf } from "../planner/kinds.js";
import { buildRecap } from "../hub/sessionRecap.js";

const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONS = {
  shop: "M4 9l1.5-5h13L20 9M4 9h16v11H4zM4 9c0 1.7 2.7 1.7 2.7 0 0 1.7 2.6 1.7 2.6 0 0 1.7 2.7 1.7 2.7 0 0 1.7 2.6 1.7 2.6 0 0 1.7 2.7 1.7 2.7 0M9 20v-5h6v5",
  positions: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  vitals: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10zM7 12h3l1.5-3 2 5 1.5-2H17",
  weather: "M7 18h10a4 4 0 0 0 .6-7.9A5.5 5.5 0 0 0 7 9.5 4.3 4.3 0 0 0 7 18z",
  turn: "M12 3l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z",
  order: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  mine: "M6 3h9l3 3v15H6zM9 11h6M9 15h6",
  combatdm: "M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1",
  battles: "M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 17.5L21 6V3h-3L6.5 14.5M11 19l-6-6M8 16l-4 4M5 21l-2-2",
  here: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v4l3 2",
  online: "M9 11a3 3 0 1 0 0-.01M3 20a6 6 0 0 1 12 0M17 11a2.5 2.5 0 1 0 0-.01M15.5 15.5A5 5 0 0 1 21 20",
  dice: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 3v18M4 7.5l8 4.5 8-4.5",
  purse: "M6 8h12l1 12H5zM9 8V6a3 3 0 0 1 6 0v2M9 13h6",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  team: "M5 8a3 3 0 1 0 6 0 3 3 0 0 0-6 0zM13 8a3 3 0 1 0 6 0 3 3 0 0 0-6 0zM9 16a3 3 0 1 0 6 0 3 3 0 0 0-6 0z",
  partyhp: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  money: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v10M9.5 9.5c0-1 1-1.7 2.5-1.7s2.5.7 2.5 1.7-1 1.5-2.5 1.8-2.5.8-2.5 1.8 1 1.7 2.5 1.7 2.5-.7 2.5-1.7",
  battle: "M13 2L4 14h7l-1 8 9-12h-7z",
  recap: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
};
export const widgetIcon = (id) => svg(ICONS[id] || ICONS.order);

// ---- shared data: one request per source every few seconds, however many widgets ask --------------------------------
const cache = new Map();
function cached(key, ttl, fn) {
  const hit = cache.get(key), now = Date.now();
  if (hit && now - hit.at < ttl) return hit.p;
  const p = fn().catch(() => null);
  cache.set(key, { at: now, p });
  return p;
}
/** Forget what's cached and let every widget ask again now (after something changed: a move, a turn, a rest). */
export function refreshWidgetData() { cache.clear(); window.dispatchEvent(new CustomEvent("hub-widgets-refresh")); }
const data = {
  map: (ctx) => cached(`map:${ctx.dm() ? "dm" : "player"}`, 2500, () => getPartyMap(ctx.dm() ? ctx.dmToken() : null, ctx.me.id)),
  combat: () => cached("combat", 2500, () => fetchPublicCombat()),
  battles: () => cached("battles", 5000, () => getBattleLog()),
  people: (ctx) => cached("people", 6000, async () => {
    const list = await listTrainers(ctx.me.id);
    const teams = await Promise.all(list.map((t) => getTrainerTeam(t.id).catch(() => null)));
    return list.map((t, i) => ({ id: t.id, name: teams[i]?.team?.dnd?.name || t.name, dnd: teams[i]?.team?.dnd || null, team: teams[i]?.team || null }));
  }),
  fullturn: () => cached("fullturn", 2500, () => getFullTurn()),
};

// ---- small pieces ---------------------------------------------------------------------------------------------------
const LV = { "1x1": 0, "1x2": 1, "2x2": 2 };   // how much a widget shows: the one thing, a little more, the detail
const empty = (text) => el("p", { class: "hub-widget-empty" }, text);
const big = (value, label, cls = "") => el("div", { class: `hub-big${cls ? ` ${cls}` : ""}` }, [el("strong", {}, value), label ? el("small", {}, label) : null].filter(Boolean));
const initial = (n) => (n || "?").trim()[0]?.toUpperCase() || "?";
const avatar = (name, color) => el("span", { class: "me-avatar", style: `--c:${color || "#5aa8f0"}` }, initial(name));
const hpBar = (hp, max) => {
  const pct = max ? Math.max(0, Math.min(100, (hp / max) * 100)) : 100;
  return el("span", { class: "dnd-hpbar" }, el("span", { class: pct > 50 ? "good" : pct > 20 ? "warn" : "bad", style: `width:${pct}%` }));
};
const chips = (list) => (list?.length ? el("div", { class: "hub-wchips" }, list.map((c) => el("span", { class: "dnd-cond" }, c))) : null);
const pad = (n) => String(n).padStart(2, "0");
const fmtTime = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const pill = (label, fn, cls = "") => { const b = el("button", { type: "button", class: `hub-pill${cls}` }, label); b.addEventListener("click", fn); return b; };
const joined = (parts) => parts.filter((p) => p !== "" && p != null).flatMap((p, i) => (i ? [" · ", ...[].concat(p)] : [].concat(p)));
const ago = (ts) => {
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
const myPc = (ft, ctx) => ft?.combatants?.find((c) => c.kind === "pc" && (c.owner === ctx.me.id || c.pcId === activeCharacter()?.id));
/** A place's name as a link to it on the map: players get the map centred on it, the DM gets the Map editor there. */
const placeLink = (at, mapId, ctx) => {
  const a = el("a", { class: "hub-wplace", href: "#", title: "Show it on the map" }, at.name);
  a.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); ctx.openPlace(at.id, mapId); });
  return a;
};

// weather and time
// weather and time: a line icon for each sky (no emoji)
const SKY = {
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
  moon: '<path d="M20 14.6A8.2 8.2 0 1 1 9.4 4a6.6 6.6 0 0 0 10.6 10.6z"/>',
  dawn: '<path d="M3 18h18M7.2 14a4.8 4.8 0 0 1 9.6 0M12 4.5v3M5 8l1.7 1.7M19 8l-1.7 1.7"/>',
  cloudy: '<path d="M7 18h10a4 4 0 0 0 .6-7.9A5.5 5.5 0 0 0 7 9.5 4.3 4.3 0 0 0 7 18z"/>',
  rain: '<path d="M7 14.5h10a4 4 0 0 0 .6-7.9A5.5 5.5 0 0 0 7 6 4.3 4.3 0 0 0 7 14.5zM8.5 17.5l-1 2.5M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5"/>',
  storm: '<path d="M7 14h10a4 4 0 0 0 .6-7.9A5.5 5.5 0 0 0 7 5.5 4.3 4.3 0 0 0 7 14zM12.5 14l-2.8 4.2h3.4L10.3 22"/>',
  snow: '<path d="M12 3v18M4.6 7.5l14.8 9M19.4 7.5l-14.8 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/>',
  fog: '<path d="M4 8h16M3 12h18M5 16h14M8 20h8"/>',
  wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3M3 19h7"/>',
  heat: '<path d="M10 4.5a2 2 0 0 1 4 0v8.7a4 4 0 1 1-4 0zM12 9v6"/><path d="M17.5 5l1.6-1.6M18.5 8.5H21M17.5 12l1.6 1.6"/>',
  cold: '<path d="M10 4.5a2 2 0 0 1 4 0v8.7a4 4 0 1 1-4 0zM12 14v2.5"/>',
};
const WEATHER = [["clear", "sun", "Clear"], ["cloudy", "cloudy", "Cloudy"], ["rain", "rain", "Rain"], ["storm", "storm", "Storm"], ["snow", "snow", "Snow"], ["fog", "fog", "Fog"], ["heat", "heat", "Hot"], ["cold", "cold", "Cold"]];
const wicon = (name, cls = "hub-wi") => { const n = el("span", { class: cls, "aria-hidden": "true" }); n.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${SKY[name] || SKY.sun}</svg>`; return n; };
export const WEATHER_DEFAULT = { weather: "clear", temp: "", time: 8 * 60, day: 1, note: "" };
const phaseOf = (min) => (min < 300 ? "Night" : min < 420 ? "Dawn" : min < 690 ? "Morning" : min < 810 ? "Midday" : min < 1020 ? "Afternoon" : min < 1140 ? "Dusk" : min < 1260 ? "Evening" : "Night");
// the big sky icon: a clear sky changes with the hour (night, dawn and dusk, day); anything else is its weather
const skyIcon = (w, min) => {
  const night = min < 330 || min >= 1230;
  if (w === "clear") return wicon(night ? "moon" : min < 420 || (min >= 1050 && min < 1230) ? "dawn" : "sun", "hub-wi big");
  return wicon((WEATHER.find(([k]) => k === w) || WEATHER[0])[1], "hub-wi big");
};

// The widget's list of settings: every weather on the DM's whiteboard (a Weather generator node), plus the weather-and-time
// combos the DM has made and saved here (kept in the widget's own data, so they travel with it).
const skyKey = (sky) => (/thunder|storm/i.test(sky) ? "storm" : /snow|flurr|sleet/i.test(sky) ? "snow" : /rain|drizzle/i.test(sky) ? "rain" : /fog|mist/i.test(sky) ? "fog"
  : /heat|hot|scorch/i.test(sky) ? "heat" : /cold|freez|frost|bitter/i.test(sky) ? "cold" : /wind|gale|gust|cloud|overcast/i.test(sky) ? "cloudy" : "clear");
function whiteboardWeathers() {
  const out = [];
  try {
    for (const b of getPlan().boards || []) {
      for (const n of b.nodes || []) {
        if (n.type !== "gen" || kindOf(n) !== "weather") continue;
        const lines = (n.lines || []).filter((l) => !String(l).startsWith("#"));
        const first = String(lines[0] || "");
        const sky = first.split(",")[0].trim();
        out.push({
          id: `${b.id}:${n.id}`, name: n.title && n.title !== "Weather" ? n.title : (sky ? sky[0].toUpperCase() + sky.slice(1) : "Weather"),
          weather: skyKey(sky), temp: (first.match(/-?\d+\s*°C/) || [""])[0].replace(/\s/g, ""), note: lines.join(" ").slice(0, 120), board: b.name || "",
        });
      }
    }
  } catch { /* no plan yet */ }
  return out;
}
let comboDraft = { name: "", weather: "clear", temp: "", time: 8 * 60, note: "" };

// ---- the widgets ----------------------------------------------------------------------------------------------------
// Forecasts: a pop-up beside the widget. The weathers on your whiteboard, the combos you have saved, and a form for a new
// weather-and-time combo. (Inside the widget it would never fit: the widget is only one or two cells big.)
let forecastsEl = null;
function closeForecasts() {
  forecastsEl?.remove(); forecastsEl = null;
  document.removeEventListener("pointerdown", forecastsOutside, true);
  document.removeEventListener("keydown", forecastsKey, true);
}
const forecastsOutside = (e) => { if (forecastsEl && !forecastsEl.contains(e.target) && !e.target.closest?.(".hub-forecasts-btn")) closeForecasts(); };
const forecastsKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); closeForecasts(); } };

function openForecasts(anchor, m, save) {
  closeForecasts();
  const host = anchor.closest(".hub") || document.body;
  const combos = m.combos || [];
  const body = el("div", { class: "hub-forecasts-body" });
  const pop = el("div", { class: "hub-forecasts", role: "dialog", "aria-label": "Forecasts" });
  const x = el("button", { type: "button", class: "hub-forecasts-x", "aria-label": "Close", title: "Close" }, "×");
  x.addEventListener("click", closeForecasts);
  pop.append(el("div", { class: "hub-forecasts-head" }, [el("strong", {}, "Forecasts"), x]), body);

  const use = (p) => { save({ weather: p.weather, temp: p.temp || "", note: p.note || "", ...(p.time != null ? { time: p.time } : {}) }); closeForecasts(); };
  const row = (p, sub, extra) => {
    const b = el("button", { type: "button", class: "hub-wpreset", title: `Use ${p.name}` }, [wicon((WEATHER.find(([k]) => k === p.weather) || WEATHER[0])[1], "hub-wi"), el("span", { class: "hub-wpreset-main" }, [el("strong", {}, p.name), el("small", {}, sub)])]);
    b.addEventListener("click", () => use(p));
    return extra ? el("div", { class: "hub-wpreset-row" }, [b, extra]) : b;
  };
  const showList = () => {
    body.replaceChildren(
      el("h6", {}, "From your whiteboard"),
      ...(m.boardWeathers.length ? m.boardWeathers.map((p) => row(p, [p.temp, p.board].filter(Boolean).join(" · ") || "Weather node")) : [el("p", { class: "hub-menu-note" }, "No Weather nodes on your whiteboard yet. Generate one there and it appears here.")]),
      el("h6", {}, "Your combos"),
      ...(combos.length ? combos.map((p, i) => {
        const del = el("button", { type: "button", class: "hub-wpreset-x", "aria-label": `Delete ${p.name}`, title: "Delete" }, "×");
        del.addEventListener("click", () => { save({ combos: combos.filter((_, j) => j !== i) }); closeForecasts(); });
        return row(p, [fmtTime(p.time), p.temp].filter(Boolean).join(" · "), del);
      }) : [el("p", { class: "hub-menu-note" }, "None yet.")]),
      pill("+ New weather and time", () => { comboDraft = { name: "", weather: m.weather, temp: m.temp || "", time: m.time, note: "" }; showForm(); }),
    );
  };
  const showForm = () => {
    const d = comboDraft;
    const name = el("input", { type: "text", class: "hub-input", maxlength: "40", placeholder: "Name, e.g. Stormy dusk", value: d.name, "aria-label": "Combo name" });
    name.addEventListener("input", () => { d.name = name.value; });
    const picks = el("div", { class: "hub-wpicks", role: "group", "aria-label": "Weather" }, WEATHER.map(([k, ic, label]) => {
      const b = el("button", { type: "button", class: `hub-wpick${d.weather === k ? " on" : ""}`, title: label, "aria-label": label, "aria-pressed": String(d.weather === k) }, wicon(ic));
      b.addEventListener("click", () => { d.weather = k; picks.querySelectorAll(".hub-wpick").forEach((y) => { const on = y === b; y.classList.toggle("on", on); y.setAttribute("aria-pressed", String(on)); }); });
      return b;
    }));
    const time = el("input", { type: "time", class: "hub-input", value: fmtTime(d.time), "aria-label": "Time of day" });
    time.addEventListener("input", () => { const [h, mi] = time.value.split(":").map(Number); if (Number.isFinite(h)) d.time = h * 60 + (mi || 0); });
    const temp = el("input", { type: "text", class: "hub-input", maxlength: "12", placeholder: "Temp", value: d.temp, "aria-label": "Temperature", style: "max-width:90px" });
    temp.addEventListener("input", () => { d.temp = temp.value; });
    const note = el("input", { type: "text", class: "hub-input", maxlength: "120", placeholder: "A note for the table", value: d.note, "aria-label": "Note" });
    note.addEventListener("input", () => { d.note = note.value; });
    body.replaceChildren(el("h6", {}, "New weather and time"), name, picks, el("div", { class: "hub-wacts" }, [time, temp]), note, el("div", { class: "hub-wacts" }, [
      pill("Save and use", () => {
        const label = (WEATHER.find(([k]) => k === d.weather) || WEATHER[0])[2];
        const combo = { name: (d.name || "").trim() || `${label} · ${fmtTime(d.time)}`, weather: d.weather, temp: (d.temp || "").trim(), time: d.time, note: (d.note || "").trim() };
        save({ weather: combo.weather, temp: combo.temp, time: combo.time, note: combo.note, combos: [...(m.combos || []), combo].slice(-12) });
        closeForecasts();
      }),
      pill("Back", showList),
    ]));
  };
  showList();
  host.append(pop);
  const r = anchor.getBoundingClientRect(), hr = host.getBoundingClientRect(), pw = pop.offsetWidth || 300, ph = pop.offsetHeight || 300;
  pop.style.left = `${Math.max(8, Math.min(r.left - hr.left, hr.width - pw - 8))}px`;
  pop.style.top = `${Math.max(8, Math.min(r.bottom - hr.top + 8, hr.height - ph - 8))}px`;
  document.addEventListener("pointerdown", forecastsOutside, true);
  document.addEventListener("keydown", forecastsKey, true);
}

// ---- A shop (the DM's): items with prices and stock. Players buy (the money and the item move in their own save) or haggle:
// an offer at a lower price, which the DM accepts or declines right on the card; an accepted offer is their price for one.
const SHOP_DEFAULT = { name: "Shop", note: "", items: [], offers: [] };
const money = (n) => `£${Number(n || 0).toLocaleString("en-GB")}`;
function shopView(m, ctx, getIt, size) {
  const data = () => ({ ...SHOP_DEFAULT, ...(getIt()?.data || {}) });
  const save = (patch) => ctx.update(getIt(), { data: { ...data(), ...patch } });
  const lv = LV[size];
  const head = el("div", { class: "hub-shop-head" }, [el("strong", {}, m.name || "Shop"), m.dm ? el("small", {}, `${m.items.length} item${m.items.length === 1 ? "" : "s"}`) : el("small", {}, `You have ${money(m.cash)}`)]);
  if (m.dm) {
    // the DM's side: name, note, the stock list (name, price, how many: blank is unlimited), and offers to answer
    const name = el("input", { type: "text", class: "hub-input", maxlength: "40", value: m.name, "aria-label": "Shop name", placeholder: "Shop name" });
    name.addEventListener("change", () => save({ name: name.value.trim() || "Shop" }));
    const rows = m.items.map((it) => {
      const nm = el("input", { type: "text", class: "hub-input", maxlength: "60", value: it.name, "aria-label": "Item" });
      const pr = el("input", { type: "number", class: "hub-input hub-shop-num", min: "0", value: String(it.price), "aria-label": `${it.name} price` });
      const st = el("input", { type: "number", class: "hub-input hub-shop-num", min: "0", value: it.stock < 0 ? "" : String(it.stock), placeholder: "∞", "aria-label": `${it.name} stock (blank: unlimited)` });
      const upd = () => save({ items: data().items.map((x) => (x.id === it.id ? { ...x, name: nm.value.trim() || x.name, price: Math.max(0, Math.round(Number(pr.value) || 0)), stock: st.value === "" ? -1 : Math.max(0, Math.round(Number(st.value) || 0)) } : x)) });
      for (const inp of [nm, pr, st]) inp.addEventListener("change", upd);
      const rm = pill("×", () => save({ items: data().items.filter((x) => x.id !== it.id) }), " hub-shop-x");
      rm.setAttribute("aria-label", `Remove ${it.name}`);
      return el("div", { class: "hub-shop-row dm" }, [nm, pr, st, rm]);
    });
    const add = pill("+ Item", () => save({ items: [...data().items, { id: Math.random().toString(36).slice(2, 10), name: "New item", price: 100, stock: -1 }] }), " hub-shop-add");
    const pending = m.offers.filter((o) => o.status === "pending");
    const offers = pending.map((o) => {
      const it = m.items.find((x) => x.id === o.itemId);
      const answer = (status) => save({ offers: data().offers.map((x) => (x.id === o.id ? { ...x, status } : x)) });
      return el("div", { class: "hub-shop-offer" }, [
        el("span", {}, [el("b", {}, o.who || "A trainer"), ` offers ${money(o.price)} for ${it?.name || "an item"}`, it ? el("small", {}, ` (asks ${money(it.price)})`) : null].filter(Boolean)),
        pill("Accept", () => answer("accepted"), " solid"), pill("Decline", () => answer("declined")),
      ]);
    });
    return [head, lv >= 1 ? name : null, el("div", { class: "hub-shop-list" }, rows.length ? rows : [el("p", { class: "hub-w-empty" }, "Nothing for sale yet.")]), add,
      pending.length ? el("div", { class: "hub-shop-offers" }, [el("h4", {}, "Offers"), ...offers]) : null].filter(Boolean);
  }
  // a player's side: what's for sale, a price for each (theirs, if the DM accepted an offer), Buy and Haggle
  const mine = (it) => m.offers.filter((o) => o.by === ctx.me.id && o.itemId === it.id).slice(-1)[0];
  const rows = m.items.map((it) => {
    const deal = mine(it);
    const price = deal?.status === "accepted" ? deal.price : it.price;
    const soldOut = it.stock === 0;
    const buy = pill(soldOut ? "Sold out" : `Buy ${money(price)}`, async () => {
      const cash = Number(loadSave().trainer?.cash) || 0;
      if (cash < price) { ctx.say(`You need ${money(price)} for ${it.name}; you have ${money(cash)}.`); return; }
      const res = await shopAction({ id: ctx.me.id, shopId: getIt().id, itemId: it.id, op: "buy" });
      if (!res?.ok) { ctx.say(res?.error || "Couldn't buy that. Try again."); return; }
      const sv = loadSave();
      sv.trainer.cash = (Number(sv.trainer.cash) || 0) - res.price;
      addBagItem(sv, res.name, 1);
      writeSave(sv);
      window.dispatchEvent(new CustomEvent("pokemon-dnd-save-changed"));
      ctx.say(`Bought ${res.name} for ${money(res.price)}${res.haggled ? " (your deal)" : ""}.`);
    }, " solid");
    if (soldOut) buy.disabled = true;
    // haggling: one tap offers a lower price (10%, 20% or 30% off), or type your own
    const haggle = el("div", { class: "hub-shop-haggle", hidden: "" }, [
      ...[10, 20, 30].map((pct) => pill(`−${pct}% (${money(Math.round(it.price * (1 - pct / 100)))})`, () => offer(Math.round(it.price * (1 - pct / 100))))),
      (() => { const own = el("input", { type: "number", class: "hub-input hub-shop-num", min: "0", placeholder: "£", "aria-label": `Your offer for ${it.name}` }); own.addEventListener("change", () => { if (own.value !== "") offer(Math.round(Number(own.value) || 0)); }); return own; })(),
    ]);
    async function offer(p) {
      const res = await shopAction({ id: ctx.me.id, shopId: getIt().id, itemId: it.id, op: "offer", price: p });
      ctx.say(res?.ok ? `You offered ${money(p)} for ${it.name}. The DM will answer.` : (res?.error || "Couldn't make the offer."));
      haggle.hidden = true;
    }
    const haggleBtn = pill("Haggle", () => { haggle.hidden = !haggle.hidden; });
    if (soldOut) haggleBtn.disabled = true;
    const state = deal?.status === "pending" ? `You offered ${money(deal.price)}: waiting for the DM` : deal?.status === "accepted" ? `Deal: ${money(deal.price)}` : deal?.status === "declined" ? `${money(deal.price)} was declined` : "";
    return el("div", { class: "hub-shop-item" }, [
      el("div", { class: "hub-shop-row" }, [el("span", { class: "hub-shop-name" }, [el("strong", {}, it.name), el("small", {}, `${money(it.price)}${it.stock > 0 ? ` · ${it.stock} left` : ""}`)]), buy, haggleBtn]),
      state ? el("small", { class: `hub-shop-state ${deal.status}` }, state) : null,
      haggle,
    ].filter(Boolean));
  });
  return [head, m.note ? el("p", { class: "hub-w-note" }, m.note) : null, el("div", { class: "hub-shop-list" }, rows.length ? rows : [el("p", { class: "hub-w-empty" }, "Nothing for sale yet.")])].filter(Boolean);
}

export const WIDGETS = [
  {
    id: "shop", size: "2x2", only: "pokemon", title: "Shop", dm: true, every: 4000, blurb: "Items for sale; players buy and haggle",
    load(ctx, getIt) { const d = { ...SHOP_DEFAULT, ...(getIt()?.data || {}) }; return { ...d, dm: ctx.dm(), cash: Number(loadSave().trainer?.cash) || 0 }; },
    view(m, ctx, getIt, _st, size) { return shopView(m, ctx, getIt, size); },
  },
  {
    id: "positions", size: "1x2", title: "Where everyone is", blurb: "Players on the map",
    async load(ctx) {
      const map = await data.map(ctx);
      if (!map) return { none: true };
      const atPin = (t) => (map.pins || []).find((p) => Math.hypot(t.x - p.x, t.y - p.y) < 0.012 && p.label);   // standing on a named place (only the ones this viewer can see)
      return { map: map.name || "Map", mapId: map.id || "", tokens: (map.tokens || []).map((t) => { const pin = atPin(t); return { id: t.id, name: t.name, color: t.color || "#5aa8f0", ref: gridRef(map, t.x, t.y), area: areaAt(map, t.x, t.y)?.name || "", at: pin ? { id: pin.id, name: pin.label } : null }; }) };
    },
    view(m, ctx, _g, _st, size) {
      if (m.none) return empty("No map on the hub yet.");
      if (!m.tokens.length) return empty("Nobody is on the map yet.");
      const lv = LV[size];
      const mk = (node, t) => {   // you drag yourself, the DM drags anyone, onto a place on the hub
        if (ctx.dm() || t.id === ctx.me.id) {
          node.setAttribute("draggable", "true"); node.title = `Drag ${t.name} onto a place on the hub to move them there`; node.classList.add("movable");
          node.addEventListener("dragstart", (e) => { e.dataTransfer.setData("application/x-hub-player", JSON.stringify({ id: t.id, name: t.name, color: t.color })); e.dataTransfer.effectAllowed = "move"; });
        }
        return node;
      };
      if (lv === 0) return [big(String(m.tokens.length), m.tokens.length === 1 ? "on the map" : "on the map"), el("div", { class: "hub-avatars" }, m.tokens.slice(0, 6).map((t) => mk(el("span", { class: "hub-wav", title: t.name }, avatar(t.name, t.color)), t)))];
      return m.tokens.slice(0, lv === 1 ? 3 : 12).map((t) => mk(el("div", { class: "hub-wrow" }, [
        avatar(t.name, t.color),
        el("span", { class: "hub-wrow-main" }, [el("strong", {}, t.name), el("small", {}, joined([t.at ? ["At ", placeLink(t.at, m.mapId, ctx)] : t.area, lv === 2 ? t.ref : "", lv === 2 && t.at ? t.area : ""]))]),
      ]), t));
    },
  },
  {
    id: "vitals", size: "1x2", only: "dnd", title: "Party health", blurb: "HP, AC, conditions",
    async load(ctx) {
      const mine = ctx.mine();
      const others = (await data.people(ctx)) || [];
      const rows = [...(mine ? [{ ...mine, you: true }] : []), ...others.filter((p) => p.dnd).map((p) => ({ name: p.dnd.name || p.name, label: p.dnd.classes, level: p.dnd.level, hp: p.dnd.hp, maxHp: p.dnd.maxHp, ac: p.dnd.ac, conditions: p.dnd.conditions || [] }))];
      return { rows };
    },
    view(m, _c, _g, _st, size) {
      if (!m.rows.length) return empty("No characters online yet.");
      const lv = LV[size], frac = (r) => (r.maxHp ? (r.hp ?? r.maxHp) / r.maxHp : 1);
      if (lv === 0) {   // whoever is hurt worst
        const r = [...m.rows].sort((a, b) => frac(a) - frac(b))[0];
        return [big(`${r.hp ?? r.maxHp ?? "–"}${r.maxHp ? `/${r.maxHp}` : ""}`, r.name), r.maxHp ? hpBar(r.hp ?? r.maxHp, r.maxHp) : null, chips(r.conditions.slice(0, 2))].filter(Boolean);
      }
      return m.rows.slice(0, lv === 1 ? 3 : 8).map((r) => el("div", { class: "hub-wcard" }, [
        el("div", { class: "hub-wline" }, [el("strong", {}, `${r.name}${r.you ? " (you)" : ""}`), el("small", {}, lv === 2 ? [r.label || (r.level ? `Level ${r.level}` : ""), r.ac != null ? `AC ${r.ac}` : ""].filter(Boolean).join(" · ") : "")]),
        r.maxHp ? el("div", { class: "hub-wline" }, [hpBar(r.hp ?? r.maxHp, r.maxHp), el("span", { class: "hub-whp" }, `${r.hp ?? r.maxHp}/${r.maxHp}`)]) : null,
        lv === 2 ? chips(r.conditions) : null,
      ].filter(Boolean)));
    },
  },
  {
    id: "weather", size: "1x2", title: "Weather and time", dm: true, every: 8000, blurb: "Day, hour, weather",
    load(ctx, getIt) { const d = { ...WEATHER_DEFAULT, ...(getIt()?.data || {}) }; if (!WEATHER.some(([k]) => k === d.weather)) d.weather = "cloudy"; return { ...d, dm: ctx.dm(), boardWeathers: ctx.dm() ? whiteboardWeathers() : [] }; },
    view(m, ctx, getIt, _st, size) {
      const lv = LV[size];
      const save = (patch) => ctx.update(getIt(), { data: { ...WEATHER_DEFAULT, ...(getIt().data || {}), ...patch } });
      const advance = (mins) => { const d = { ...WEATHER_DEFAULT, ...(getIt().data || {}) }; const t = d.time + mins; save({ time: ((t % 1440) + 1440) % 1440, day: Math.max(1, d.day + Math.floor(t / 1440)) }); };
      const label = WEATHER.find(([k]) => k === m.weather) || WEATHER[0];
      // 1 cell: the sky, the hour, the weather: nothing to press
      if (lv === 0) return el("div", { class: "hub-sky one" }, [el("span", { class: "hub-sky-icon", "aria-hidden": "true" }, skyIcon(m.weather, m.time)), el("strong", { class: "hub-sky-time" }, fmtTime(m.time)), el("small", {}, label[2])]);
      const header = el("div", { class: "hub-sky" }, [
        el("span", { class: "hub-sky-icon", "aria-hidden": "true" }, skyIcon(m.weather, m.time)),
        el("div", {}, [el("strong", { class: "hub-sky-time" }, fmtTime(m.time)), el("small", {}, `Day ${m.day} · ${phaseOf(m.time)}`)]),
        el("div", { class: "hub-sky-now" }, [el("strong", {}, label[2]), m.temp ? el("small", {}, m.temp) : null].filter(Boolean)),
      ]);
      const picks = m.dm ? el("div", { class: "hub-wpicks", role: "group", "aria-label": "Weather" }, WEATHER.map(([k, ic, name]) => {
        const b = el("button", { type: "button", class: `hub-wpick${m.weather === k ? " on" : ""}`, title: name, "aria-label": name, "aria-pressed": String(m.weather === k) }, wicon(ic));
        b.addEventListener("click", () => save({ weather: k }));
        return b;
      })) : null;
      const forecasts = m.dm ? pill("Forecasts", function () { openForecasts(this, m, save); }, " hub-forecasts-btn") : null;
      // 2 cells wide: the header, one row of weather buttons and the Forecasts button
      if (lv === 1) return [header, m.dm ? el("div", { class: "hub-wrow-ctl" }, [picks, forecasts]) : null].filter(Boolean);
      // 2 by 2: everything: the note, the buttons, the time controls, the temperature, a note to the table and Forecasts
      const out = [header, m.note || !m.dm ? el("p", { class: "hub-sky-note" }, m.note || "No note.") : null];
      if (m.dm) {
        const note = el("input", { type: "text", class: "hub-input", maxlength: "120", placeholder: "A note for the table", value: m.note, "aria-label": "Weather note" });
        note.addEventListener("change", () => save({ note: note.value.trim() }));
        const temp = el("input", { type: "text", class: "hub-input", maxlength: "12", placeholder: "Temp", value: m.temp, "aria-label": "Temperature", style: "max-width:80px" });
        temp.addEventListener("change", () => save({ temp: temp.value.trim() }));
        note.style.cssText = "flex:1;min-width:0";
        out.push(picks, el("div", { class: "hub-wacts" }, [pill("−1 h", () => advance(-60)), pill("+1 h", () => advance(60)), pill("+8 h", () => advance(480)), temp]), el("div", { class: "hub-wacts" }, [note, forecasts]));
      }
      return out.filter(Boolean);
    },
  },
  {
    id: "turn", size: "1x1", only: "dnd", title: "Whose turn", every: 3000, blurb: "Round and turn",
    async load(ctx) {
      const ft = await data.combat();
      if (!ft || !ft.combatants.length || ft.phase === "draft") return { live: false };
      const n = ft.combatants.length, cur = ft.combatants[ft.currentIndex];
      const upcoming = [];
      for (let k = 1; k < n && upcoming.length < 3; k++) { const c = ft.combatants[(ft.currentIndex + k) % n]; if (c && !c.dead) upcoming.push(c.name); }
      return { live: true, round: ft.round, name: cur?.name || "", upcoming, you: !!cur && cur.kind === "pc" && (cur.owner === ctx.me.id || cur.pcId === activeCharacter()?.id) };
    },
    view(m, _c, _g, _st, size) {
      if (!m.live) return empty("No fight right now.");
      const lv = LV[size];
      return [
        el("div", { class: `hub-turn${m.you ? " you" : ""}` }, [el("small", {}, `Round ${m.round}`), el("strong", {}, lv === 0 ? m.name : `${m.name}’s turn`), m.you ? el("span", { class: "hub-turn-you" }, "That’s you!") : null].filter(Boolean)),
        lv === 2 && m.upcoming.length ? el("div", { class: "hub-wchips" }, [el("small", { class: "hub-wround" }, "Up next"), ...m.upcoming.map((n) => el("span", { class: "dnd-cond" }, n))]) : null,
      ].filter(Boolean);
    },
  },
  {
    id: "order", size: "1x2", only: "dnd", title: "Initiative order", every: 3000, blurb: "Initiative",
    async load() {
      const ft = await data.combat();
      if (!ft || !ft.combatants.length || ft.phase === "draft") return { live: false };
      return { live: true, round: ft.round, cur: ft.currentIndex, list: ft.combatants.map((c) => ({ name: c.name, init: c.init, pc: c.kind === "pc", hp: c.hp, maxHp: c.maxHp, status: c.status, dead: c.dead, conditions: c.conditions || [] })) };
    },
    view(m, _c, _g, _st, size) {
      if (!m.live) return empty("No fight right now. When the DM publishes one, the order shows here.");
      const lv = LV[size], now = m.list[m.cur];
      if (lv === 0) return big(now?.name || "–", `Round ${m.round} · ${m.list.length} in the fight`);
      const start = lv === 1 ? m.cur : 0, rows = lv === 1 ? [...m.list.slice(start), ...m.list.slice(0, start)].slice(0, 3) : m.list;
      return [el("small", { class: "hub-wround" }, `Round ${m.round}`), ...rows.map((c) => {
        const i = m.list.indexOf(c);
        return el("div", { class: `hub-wcard${i === m.cur ? " acting" : ""}${c.dead ? " dead" : ""}` }, [
          el("div", { class: "hub-wline" }, [el("strong", {}, c.name), el("small", {}, [c.init != null ? `Init ${c.init}` : "", i === m.cur ? "Acting" : ""].filter(Boolean).join(" · "))]),
          lv === 2 ? (c.pc && c.maxHp != null ? el("div", { class: "hub-wline" }, [hpBar(c.hp, c.maxHp), el("span", { class: "hub-whp" }, `${c.hp}/${c.maxHp}`)]) : el("small", { class: "hub-wstatus" }, c.status || "")) : null,
          lv === 2 ? chips(c.conditions) : null,
        ].filter(Boolean));
      })];
    },
  },
  {
    id: "mine", size: "1x2", only: "dnd", title: "My character in the fight", every: 3000, blurb: "Your HP and initiative",
    async load(ctx) {
      const ft = await data.combat();
      const live = !!ft && ft.combatants.length && ft.phase !== "draft";
      const c = live ? myPc(ft, ctx) : null;
      const mine = ctx.mine();
      return { live, fighting: !!c, name: c?.name || mine?.name || "", hp: c ? c.hp : mine?.hp, maxHp: c ? c.maxHp : mine?.maxHp, ac: c ? c.ac : mine?.ac, conditions: (c ? c.conditions : mine?.conditions) || [], init: c?.init ?? null, acting: !!c?.active, saves: c?.deathSaves || null, has: !!(c || mine) };
    },
    view(m, ctx, _g, st, size) {
      if (!m.has) return empty("Make a character first.");
      const lv = LV[size];
      const state = m.fighting ? (m.acting ? "Your turn" : m.init != null ? `Init ${m.init}` : "In the fight") : m.live ? "Not in this fight" : "No fight right now";
      const hp = m.maxHp ? el("div", { class: "hub-wline" }, [hpBar(m.hp ?? m.maxHp, m.maxHp), el("span", { class: "hub-whp" }, `${m.hp ?? m.maxHp}/${m.maxHp}`)]) : null;
      if (lv === 0) return [big(m.maxHp ? `${m.hp ?? m.maxHp}` : "–", m.name), hp, el("small", { class: `hub-wstatus${m.acting ? " now" : ""}` }, state)].filter(Boolean);
      const out = [
        el("div", { class: "hub-wline" }, [el("strong", {}, m.name), el("small", {}, [state, m.ac != null ? `AC ${m.ac}` : ""].filter(Boolean).join(" · "))]),
        hp, chips(m.conditions),
      ];
      if (lv === 2) {
        if (m.saves) out.push(el("small", { class: "hub-wstatus" }, `Death saves: ${m.saves.s} success, ${m.saves.f} failure`));
        const input = el("input", { type: "number", class: "hub-input", min: "-10", max: "40", placeholder: "Init", "aria-label": "My initiative", value: st.init ?? "", style: "max-width:84px" });
        input.addEventListener("input", () => { st.init = input.value; });
        out.push(el("div", { class: "hub-wacts" }, [input, pill("Send to the DM", () => {
          if (st.init === "" || st.init == null) { ctx.say("Type your initiative first."); return; }
          sendNoteToDm(m.name || "Player", `Initiative: ${st.init}`);
          ctx.say("Sent to the DM.");
        }, " solid")]));
      }
      return out.filter(Boolean);
    },
  },
  {
    id: "combatdm", size: "1x2", only: "dnd", title: "Combat control", dm: true, every: 3000, blurb: "Round and turn controls",
    load() {
      const c = getCombat();
      const cur = currentCombatant(c);
      return { started: !!c.started, live: !!c.live, round: c.round, cur: cur?.name || "", count: orderedCombatants(c).length };
    },
    view(m, ctx, _g, _st, size) {
      const lv = LV[size];
      const step = async (fn) => {
        mutateCombat((c) => fn(c));
        if (getCombat().live) { try { await publishCombat(ctx.dmToken()); } catch { ctx.say("Couldn't publish the turn."); } }
        refreshWidgetData();
      };
      if (!m.count) return [empty("No fight is set up."), lv ? el("div", { class: "hub-wacts" }, [pill("Open the tracker", () => ctx.open("dndCombat"))]) : null].filter(Boolean);
      if (lv === 0) return [big(m.started ? m.cur : "Not started", `Round ${m.round}`), el("div", { class: "hub-wacts" }, [pill("Next ▶", () => step(nextTurn), " solid")])];
      return [
        el("div", { class: "hub-turn" }, [el("small", {}, `Round ${m.round}${m.live ? " · live" : " · not published"}`), el("strong", {}, m.started ? `${m.cur}’s turn` : "Not started")]),
        el("div", { class: "hub-wacts" }, [pill("◀ Back", () => step(prevTurn)), pill("Next turn ▶", () => step(nextTurn), " solid"), lv === 2 ? pill("Open the tracker", () => ctx.open("dndCombat")) : null].filter(Boolean)),
        lv === 2 ? el("small", { class: "hub-wstatus" }, `${m.count} in the fight`) : null,
      ].filter(Boolean);
    },
  },
  {
    id: "battles", size: "1x2", title: "Recent battles", every: 6000, blurb: "Battle log",
    async load() {
      const list = (await data.battles()) || [];
      return { rows: list.slice(-6).reverse().map((e) => ({ who: e.fromName, text: e.text, ts: Math.floor(e.ts / 60) * 60 })) };
    },
    view(m, _c, _g, _st, size) {
      if (!m.rows.length) return empty("Nothing in the battle log yet.");
      const lv = LV[size];
      return m.rows.slice(0, lv === 0 ? 1 : lv === 1 ? 3 : 6).map((r) => el("div", { class: `hub-wcard${lv === 1 ? " tight" : ""}` }, [el("div", { class: "hub-wline" }, [el("strong", {}, r.who || "Someone"), el("small", {}, ago(r.ts))]), el("p", { class: `hub-wtext${lv < 2 ? " clamp" : ""}` }, r.text)]));
    },
  },
  {
    id: "recap", size: "1x2", title: "Session recap", every: 15000, blurb: "This session, to copy",
    async load() {
      const r = buildRecap((await data.battles()) || []);
      if (!r) return { none: true };
      return { recent: r.recent, start: Math.floor(r.start / 60) * 60, count: r.count, players: r.players, shown: r.shown.map((h) => ({ who: h.who, text: h.text })), big: r.highlights.length, text: r.text };
    },
    view(m, ctx, _g, st, size) {
      if (m.none) return empty("Nothing in the battle log yet. The recap fills in as the table plays.");
      const lv = LV[size];
      const copy = pill(st.copied ? "Copied" : "Copy recap", async () => {
        try { await navigator.clipboard.writeText(m.text); st.copied = true; ctx.say("Recap copied: paste it wherever your group chats."); }
        catch { ctx.say("Couldn't copy here: select the recap and copy it by hand."); }
      });
      const head = el("div", { class: "hub-recap-head" }, [
        el("strong", {}, m.recent ? "This session" : "Last session"),
        el("small", {}, `${ago(m.start)} · ${m.count} entr${m.count === 1 ? "y" : "ies"}${m.big ? ` · ${m.big} big moment${m.big === 1 ? "" : "s"}` : ""}`),
      ]);
      if (lv === 0) return [head, el("div", { class: "hub-wacts" }, [copy])];
      const rows = m.shown.slice(-(lv === 1 ? 3 : 8)).map((h) => el("li", {}, [h.who ? el("strong", {}, `${h.who}: `) : null, h.text].filter(Boolean)));
      return [
        head,
        el("ul", { class: `hub-recap-list${lv === 1 ? " tight" : ""}` }, rows),
        lv === 2 && m.players.length ? el("div", { class: "hub-wchips" }, [el("small", { class: "hub-wround" }, "At the table"), ...m.players.map((n) => el("span", { class: "dnd-cond" }, n))]) : null,
        el("div", { class: "hub-wacts" }, [copy]),
      ].filter(Boolean);
    },
  },
  {
    id: "here", size: "1x1", title: "Where I am", blurb: "Your square and area",
    async load(ctx) {
      const map = await data.map(ctx);
      if (!map) return { none: true };
      const me = (map.tokens || []).find((t) => t.id === ctx.me.id);
      if (!me) return { off: true, map: map.name || "Map" };
      return { map: map.name || "Map", ref: gridRef(map, me.x, me.y), area: areaAt(map, me.x, me.y)?.name || "" };
    },
    view(m, ctx, _g, _st, size) {
      if (m.none) return empty("No map on the hub yet.");
      const lv = LV[size];
      if (m.off) return [empty("You're not on the map yet."), lv ? el("div", { class: "hub-wacts" }, [pill("Open the map", () => ctx.open("map"))]) : null].filter(Boolean);
      return [
        el("div", { class: "hub-turn" }, [lv ? el("small", {}, m.map) : null, el("strong", {}, m.area || "Open country"), el("span", { class: "hub-turn-you" }, m.ref)].filter(Boolean)),
        lv === 2 ? el("div", { class: "hub-wacts" }, [pill("Open the map", () => ctx.open("map"))]) : null,
      ].filter(Boolean);
    },
  },
  {
    id: "online", size: "1x1", title: "Who's here", every: 6000, blurb: "Who's online",
    async load(ctx) { const list = (await data.people(ctx)) || []; return { names: [ctx.mine?.()?.name || ctx.me.name, ...list.map((p) => p.name)].filter(Boolean) }; },
    view(m, _c, _g, _st, size) {
      const lv = LV[size];
      if (lv === 0) return [big(String(m.names.length), m.names.length === 1 ? "at the table" : "at the table"), el("div", { class: "hub-avatars" }, m.names.slice(0, 6).map((n) => el("span", { class: "hub-wav", title: n }, avatar(n))))];
      return el("div", { class: "hub-wchips big" }, m.names.slice(0, lv === 1 ? 6 : 16).map((n) => el("span", { class: "hub-wname" }, [el("i", { class: "me-avatar" }, initial(n)), n])));
    },
  },
  {
    id: "dice", size: "1x2", only: "dnd", title: "Dice", quiet: true, every: 60000, blurb: "d20 and other dice",
    load() { return {}; },
    view(_m, _ctx, _g, st, size) {
      const lv = LV[size];
      st.mode = st.mode || "normal"; st.log = st.log || [];
      const out = el("div", { class: "hub-dice-out", "aria-live": "polite" });
      const showLog = () => out.replaceChildren(...(st.log.length ? st.log.slice(0, lv === 2 ? 4 : 1).map((l, i) => el("div", { class: `hub-dice-row${i ? "" : " now"}` }, [el("strong", {}, l.total), el("small", {}, l.text)])) : [el("small", {}, "Roll something.")]));
      const rollIt = (sides) => {
        let entry;
        if (sides === 20) { const r = rollD20({ mode: st.mode }); entry = { total: r.total, text: `d20${st.mode === "normal" ? "" : st.mode === "adv" ? " advantage" : " disadvantage"}: ${r.rolls.join(", ")}${r.crit ? " (natural 20!)" : r.fumble ? " (natural 1)" : ""}` }; }
        else { const r = roll(`1d${sides}`); entry = { total: r.total, text: `d${sides}` }; }
        diceRollSound(sides, entry.total, 450);
        st.log.unshift(entry); st.log.length = Math.min(st.log.length, 4); showLog();
      };
      const dieBtn = (n, cls = "") => { const b = el("button", { type: "button", class: `hub-die${cls}` }, `d${n}`); b.addEventListener("click", () => rollIt(n)); return b; };
      showLog();
      if (lv === 0) return [dieBtn(20, " one"), out];
      const out2 = [el("div", { class: "hub-dice-btns" }, (lv === 1 ? [4, 6, 8, 10, 12, 20] : [4, 6, 8, 10, 12, 20, 100]).map((n) => dieBtn(n)))];
      if (lv === 2) {
        const modes = el("div", { class: "me-seg" }, [["normal", "Normal"], ["adv", "Adv"], ["dis", "Dis"]].map(([k, label]) => {
          const b = el("button", { type: "button", class: st.mode === k ? "on" : "", "aria-pressed": String(st.mode === k) }, label);
          b.addEventListener("click", () => { st.mode = k; modes.querySelectorAll("button").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); }); });
          return b;
        }));
        out2.push(modes);
      }
      out2.push(out);
      return out2;
    },
  },
  {
    id: "purse", size: "1x1", only: "dnd", title: "My purse", every: 4000, blurb: "Coins and load",
    load() {
      const c = activeCharacter();
      if (!c) return { none: true };
      return { name: c.name, coins: c.currency || {}, items: (c.inventory || []).filter((i) => i?.name).length, names: (c.inventory || []).filter((i) => i?.name).slice(0, 5).map((i) => i.name) };
    },
    view(m, _c, _g, _st, size) {
      if (m.none) return empty("Make a character first.");
      const lv = LV[size];
      const coins = ["pp", "gp", "ep", "sp", "cp"].filter((k) => Number(m.coins[k]) > 0);
      if (lv === 0) { const k = coins.includes("gp") ? "gp" : coins[0]; return k ? big(String(m.coins[k]), k) : empty("No coins."); }
      return [
        coins.length ? el("div", { class: "dnd-coins" }, coins.map((k) => el("span", { class: `dnd-coin ${k}` }, [el("strong", {}, String(m.coins[k])), ` ${k}`]))) : empty("No coins."),
        el("small", { class: "hub-wstatus" }, `${m.items} item${m.items === 1 ? "" : "s"} carried`),
        lv === 2 && m.names.length ? el("div", { class: "hub-wchips" }, m.names.map((n) => el("span", { class: "dnd-cond" }, n))) : null,
      ].filter(Boolean);
    },
  },
  {
    id: "clock", size: "1x1", title: "Table clock", quiet: true, every: 1000, blurb: "Real time",
    load() { const d = new Date(); return { time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, date: d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }), min: Math.floor(Date.now() / 60000) }; },
    view(m, _c, _g, st, size) {
      const lv = LV[size];
      st.start = st.start || m.min;
      const at = m.min - st.start;
      return el("div", { class: "hub-turn" }, [lv ? el("small", {}, m.date) : null, el("strong", { class: "hub-sky-time" }, m.time), lv === 2 ? el("small", {}, `At the table ${Math.floor(at / 60)}h ${pad(at % 60)}m`) : null].filter(Boolean));
    },
  },
  // ---- a Pokemon campaign's own (ctx.pokemon is built by hub.js from this device's save and the species data) ----
  {
    id: "team", size: "1x2", only: "pokemon", title: "My team", every: 4000, blurb: "Your Pokémon's HP",
    load(ctx) { return { rows: ctx.pokemon.team() }; },
    view(m, ctx, _g, _st, size) {
      if (!m.rows.length) return empty("No Pokémon on your team yet.");
      const lv = LV[size];
      const sprite = (r) => el("img", { class: "hub-wmon", src: ctx.pokemon.sprite(r.dex), alt: r.name, title: `${r.name} · Lv ${r.level}`, draggable: "false" });
      if (lv === 0) { const r = m.rows[0]; return [sprite(r), el("strong", { class: "hub-wmon-name" }, r.name), r.max ? hpBar(r.hp, r.max) : null].filter(Boolean); }
      if (lv === 1) return [el("div", { class: "hub-wmons" }, m.rows.slice(0, 6).map((r) => el("div", { class: "hub-wmonc" }, [sprite(r), r.max ? hpBar(r.hp, r.max) : null].filter(Boolean)))), el("small", { class: "hub-wstatus" }, `${m.rows.length} on your team`)];
      return m.rows.slice(0, 6).map((r) => el("div", { class: "hub-wmonrow" }, [sprite(r), el("div", { class: "hub-wcard" }, [
        el("div", { class: "hub-wline" }, [el("strong", {}, r.name), el("small", {}, joined([`Lv ${r.level}`, r.status]))]),
        r.max ? el("div", { class: "hub-wline" }, [hpBar(r.hp, r.max), el("span", { class: "hub-whp" }, `${r.hp}/${r.max}`)]) : null,
      ].filter(Boolean))]));
    },
  },
  {
    id: "partyhp", size: "1x2", only: "pokemon", title: "Trainers' teams", every: 6000, blurb: "Everyone's teams",
    async load(ctx) {
      const people = (await data.people(ctx)) || [];
      const mons = (list) => (list || []).filter((m) => m && m.name).slice(0, 6).map((m) => { const h = ctx.pokemon.hp(m); return { dex: h.dex, name: m.nickname || m.name, level: h.level, hp: h.hp, max: h.max }; });
      const rows = [{ name: ctx.me.name, you: true, mons: ctx.pokemon.team().map(({ dex, name, level, hp, max }) => ({ dex, name, level, hp, max })) }, ...people.map((p) => ({ name: p.name, you: false, mons: mons(p.team?.party) }))];
      return { rows: rows.filter((r) => r.mons.length) };
    },
    view(m, ctx, _g, _st, size) {
      if (!m.rows.length) return empty("Nobody has a team yet.");
      const lv = LV[size];
      if (lv === 0) return [big(String(m.rows.length), m.rows.length === 1 ? "trainer" : "trainers"), el("div", { class: "hub-avatars" }, m.rows.slice(0, 6).map((r) => el("span", { class: "hub-wav", title: r.name }, avatar(r.name))))];
      return m.rows.slice(0, lv === 1 ? 3 : 8).map((r) => el("div", { class: "hub-wcard" }, [
        el("div", { class: "hub-wline" }, [el("strong", {}, `${r.name}${r.you ? " (you)" : ""}`), el("small", {}, `${r.mons.length} Pokémon`)]),
        el("div", { class: "hub-wmons" }, r.mons.map((x) => el("div", { class: "hub-wmonc", title: `${x.name} · Lv ${x.level}${x.max ? ` · ${x.hp}/${x.max} HP` : ""}` }, [el("img", { class: "hub-wmon small", src: ctx.pokemon.sprite(x.dex), alt: x.name, draggable: "false" }), x.max ? hpBar(x.hp, x.max) : null].filter(Boolean)))),
      ]));
    },
  },
  {
    id: "money", size: "1x1", only: "pokemon", title: "My money", every: 4000, blurb: "Cash, badges, bag",
    load(ctx) { return ctx.pokemon.purse(); },
    view(m, _c, _g, _st, size) {
      const lv = LV[size], cash = `£${m.cash.toLocaleString()}`;
      if (lv === 0) return big(cash, "cash");
      return [big(cash, "cash"), el("small", { class: "hub-wstatus" }, `${m.items} kind${m.items === 1 ? "" : "s"} of item · ${m.badges} badge${m.badges === 1 ? "" : "s"}`), lv === 2 && m.names.length ? el("div", { class: "hub-wchips" }, m.names.map((n) => el("span", { class: "dnd-cond" }, n))) : null].filter(Boolean);
    },
  },
  {
    id: "battle", size: "1x2", only: "pokemon", title: "The battle", every: 3000, blurb: "Round and turn",
    async load(ctx) {
      const ft = await data.fullturn();
      if (!ft || ft.phase !== "live" || !(ft.combatants || []).length) return { live: false };
      const named = ft.turnId && ft.combatants.find((c) => c.id === ft.turnId);
      const cur = named || ft.combatants[Math.min(ft.currentIndex || 0, ft.combatants.length - 1)];
      const mySide = ft.combatants.find((c) => c.sourceId === ctx.me.id)?.side || "A";
      const row = (c) => ({ ...ctx.pokemon.hp(c.mon || {}), name: c.mon?.nickname || c.mon?.name || "?", status: c.mon?.status || "", mine: c.sourceId === ctx.me.id, yours: c.side === mySide });
      return { live: true, round: ft.round, cur: cur ? row(cur) : null, all: ft.combatants.map(row) };
    },
    view(m, ctx, _g, _st, size) {
      if (!m.live) return empty("No battle right now. When the DM starts one, it shows here.");
      const lv = LV[size];
      if (lv === 0) return big(m.cur?.name || "–", `Round ${m.round}`);
      const mons = (list) => list.map((r) => el("div", { class: "hub-wmonc", title: `${r.name} · Lv ${r.level}${r.max ? ` · ${r.hp}/${r.max} HP` : ""}` }, [el("img", { class: "hub-wmon small", src: ctx.pokemon.sprite(r.dex), alt: r.name, draggable: "false" }), r.max ? hpBar(r.hp, r.max) : null].filter(Boolean)));
      const head = el("div", { class: `hub-turn${m.cur?.mine ? " you" : ""}` }, [el("small", {}, `Round ${m.round}`), el("strong", {}, `${m.cur?.name || "–"}’s turn`), m.cur?.mine ? el("span", { class: "hub-turn-you" }, "That’s yours!") : null].filter(Boolean));
      if (lv === 1) return [head];
      return [head, el("small", { class: "hub-wround" }, "Your side"), el("div", { class: "hub-wmons" }, mons(m.all.filter((r) => r.yours))), el("small", { class: "hub-wround" }, "Opponents"), el("div", { class: "hub-wmons" }, mons(m.all.filter((r) => !r.yours)))];
    },
  },
];
const BY_ID = new Map(WIDGETS.map((w) => [w.id, w]));
export const widgetDef = (id) => BY_ID.get(id) || null;
export const defaultSize = (id) => BY_ID.get(id)?.size || "1x1";
/** The widgets a campaign can put on its hub: the shared ones and its own system's ("dnd" or "pokemon"), without the DM's unless it is the DM. */
export const widgetsFor = (system, dm) => WIDGETS.filter((w) => (!w.only || w.only === system) && (dm || !w.dm));

/** Names of the players standing at a place on the hub (their token is on its label on the map). Only where the label is known to the viewer. */
export async function placeHere(ctx, it) {
  if (!it.pin) return [];
  const map = await data.map(ctx);
  const pin = map?.pins?.find((q) => q.id === it.pin);
  if (!pin) return [];
  return (map.tokens || []).filter((t) => Math.hypot(t.x - pin.x, t.y - pin.y) < 0.012).map((t) => t.name);
}

// ---- the card on the board ------------------------------------------------------------------------------------------
const sizeOf = (def, it) => (SIZES[it?.size] ? it.size : def.size || "1x1");

function mount(def, body, node, ctx) {
  const st = {};          // what a widget keeps between redraws (a half-typed number, the dice's last rolls)
  let lastModel = null, lastSize = null, stopped = false, busy = false;
  const getIt = () => node.__item;
  const stop = () => { stopped = true; clearInterval(timer); window.removeEventListener("hub-widgets-refresh", tick); window.removeEventListener("dnd5e-changed", tick); };
  async function tick() {
    if (stopped || busy) return;
    if (!body.isConnected) { stop(); return; }
    if (document.hidden) return;
    busy = true;
    try {
      const model = await def.load(ctx, getIt, st);
      const key = JSON.stringify(model), size = sizeOf(def, getIt());
      if ((key !== lastModel || size !== lastSize) && !stopped) {
        const changed = lastModel !== null && key !== lastModel;
        lastModel = key; lastSize = size;
        body.replaceChildren(...[].concat(def.view(model, ctx, getIt, st, size)).filter(Boolean));
        body.classList.remove("swap"); void body.offsetWidth; body.classList.add("swap");   // (the effect, if graphics allow it, is css)
        if (changed && !def.quiet) { node.classList.remove("pulse"); void node.offsetWidth; node.classList.add("pulse"); setTimeout(() => node.classList.remove("pulse"), 1000); }
      }
    } catch { /* offline: the card keeps what it last showed */ }
    busy = false;
  }
  const timer = setInterval(tick, def.every || 4000);
  window.addEventListener("hub-widgets-refresh", tick);
  window.addEventListener("dnd5e-changed", tick);
  tick();
  return { dispose: stop, tick, shownSize: () => lastSize };
}

/** Fill a widget's card on the board (idempotent: the hub calls this on every sync, and nothing happens unless the widget changed). */
export function fillWidget(node, it, ctx) {
  const def = widgetDef(it.widget);
  const size = sizeOf(def || {}, it);
  node.className = `hub-card kind-widget w-${it.widget} s-${size}`;
  const sig = JSON.stringify([it.widget, it.data]);
  if (node.__widget?.sig === sig) {
    if (!node.querySelector(".hub-widget-grip")) node.append(el("span", { class: "hub-widget-grip", "aria-hidden": "true", title: "Drag to resize" }));
    if (node.__widget.shownSize() !== size) node.__widget.tick();   // (a new size redraws the card at the new level of detail)
    return;
  }
  node.__widget?.dispose();
  node.__widget = null;
  if (!def) { node.replaceChildren(empty("An unknown widget.")); return; }
  const head = el("div", { class: "hub-widget-head" }, [el("span", { class: "hub-widget-icon" }), el("strong", {}, def.title)]);
  head.firstChild.innerHTML = svg(ICONS[def.id] || ICONS.order);
  const body = el("div", { class: "hub-widget-body" });
  node.replaceChildren(head, body, el("span", { class: "hub-widget-grip", "aria-hidden": "true", title: "Drag to resize" }));
  node.__widget = { sig, ...mount(def, body, node, ctx) };
}
