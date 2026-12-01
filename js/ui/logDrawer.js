// Pull tabs on the right edge of the screen. LOG (My Log and Battle Log) is always there; a game system can add its own
// (system.pullTabs: the Pokémon system adds its Rulebook and Type Chart), so reference pages are a click away without
// leaving what you're doing. One panel is open at a time; clicking its tab again (or Esc) slides it away. A reference
// panel is built the first time it opens and then kept, so it remembers where you'd scrolled to. Drag a panel's left
// edge to make it wider or narrower (remembered per tab). Tabs marked dm: true sit in their own stack lower down and
// only appear once this device has the campaign's DM password (refreshPullTabs() rechecks, e.g. after a DM login).

import { el } from "./components.js";
import { getLog, clearLog } from "../core/log.js";
import { getBattleLog, postBattleLog, checkDmToken } from "../core/network.js";
import { loadSave } from "../core/storage.js";

const POLL_MS = 3000;

// line icons for the rail (24px grid, stroked); a tab without one gets the book
const TAB_ICONS = {
  log: "M5 4h11l3 3v13H5zM8 9h8M8 13h8M8 17h5",
  rules: "M4 5.5C6.5 4 9.5 4 12 5.5v14c-2.5-1.5-5.5-1.5-8 0zM12 5.5c2.5-1.5 5.5-1.5 8 0v14c-2.5-1.5-5.5-1.5-8 0z",
  types: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  tiers: "M5 19h14M7 15h10M9 11h6M11 7h2",
  library: "M5 4h4v16H5zM10 4h4v16h-4zM15.5 5l3.5-.9 3 15.4-3.6.9z",
  pings: "M12 3a6 6 0 0 1 6 6c0 5 2 6 2 6H4s2-1 2-6a6 6 0 0 1 6-6zM10 19a2 2 0 0 0 4 0",
  sound: "M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12",
  party: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.5 3.5 5.2",
  dice: "M4 4h16v16H4zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01",
};
const tabIcon = (id) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${TAB_ICONS[id] || TAB_ICONS.rules}"/></svg>`;
// the panel's kicker above its title: what kind of page it is
const KICKER = { log: "Record", dice: "Table", pings: "Dungeon Master", sound: "Dungeon Master", party: "Dungeon Master" };

const DM_TOKEN_KEY = "pokemon-dnd-dm-token";
const WIDTH_KEY = (id) => `pokemon-dnd-pull-width-${id}`;
let recheckDm = () => {};
// Rechecks whether this device is the DM (shows or hides the DM's pull tabs).
export function refreshPullTabs() { recheckDm(); }
let openTab = () => {};
/** Slides a pull tab's panel out (no-op if this system has no such tab, or it's already out). */
export function openPullTab(id) { openTab(id); }

// tabs: [{ id, label (short, on the tab), title (panel heading), render(container, state, dmToken), wide, dm }]
export function mountLogDrawer(container, { tabs = [], state = null } = {}) {
  document.querySelector(".pull-tabs")?.remove();   // a new campaign mounts a fresh set
  document.querySelector(".pull-panels")?.remove();
  let open = null;            // which tab's panel is out
  let logTab = "battle";      // "mine" | "battle"
  const all = [{ id: "log", label: "LOG", title: "Logs" }, ...tabs];

  // one rail down the right edge: everyone's tabs, then the DM's under a rule (shown once this device is the DM)
  const tabStack = el("div", { class: "pull-group", role: "tablist", "aria-label": "Side panels" });
  const dmStack = el("div", { class: "pull-group dm", role: "tablist", "aria-label": "Dungeon Master panels", hidden: "" });
  // the rail folds down to one button (remembered on this device) when you want the edge of the screen back
  const COLLAPSE_KEY = "pokemon-dnd-pull-collapsed";
  const fold = el("button", { type: "button", class: "pull-fold", "aria-controls": "pull-rail-tabs" });
  fold.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>`;
  const tabsWrap = el("div", { class: "pull-rail-tabs", id: "pull-rail-tabs" }, [tabStack, dmStack]);
  const rail = el("nav", { class: "pull-tabs", "aria-label": "Reference" }, [fold, tabsWrap]);
  const setFolded = (folded) => {
    rail.classList.toggle("folded", folded);
    fold.setAttribute("aria-expanded", String(!folded));
    fold.setAttribute("aria-label", folded ? "Show the side tabs" : "Hide the side tabs");
    fold.title = folded ? "Show the side tabs" : "Hide the side tabs";
  };
  const remember = (folded) => { try { localStorage.setItem(COLLAPSE_KEY, folded ? "1" : "0"); } catch { /* ignore */ } };
  // until you choose, it starts folded on a phone (where it would cover the page's edge) and open everywhere else
  let saved = null;
  try { saved = localStorage.getItem(COLLAPSE_KEY); } catch { /* ignore */ }
  setFolded(saved === "1" || (saved !== "0" && document.documentElement.classList.contains("m")));
  fold.addEventListener("click", () => {
    const folding = !rail.classList.contains("folded");
    if (folding && open) toggle(open);   // folding the rail closes its panel too
    setFolded(folding);
    remember(folding);
  });
  const panelHost = el("div", { class: "pull-panels" });
  container.append(rail, panelHost);
  const panels = new Map();   // id -> panel element
  let dmToken = null;

  const tabBtns = all.map((t, i) => {
    const b = el("button", { type: "button", class: "pull-tab", role: "tab", "aria-selected": "false", "aria-controls": `pull-${t.id}`, "aria-label": t.title });
    b.innerHTML = tabIcon(t.id);
    b.append(el("span", { class: "pull-tab-label" }, t.label.charAt(0) + t.label.slice(1).toLowerCase()));
    b.addEventListener("click", () => toggle(t.id));
    b.style.setProperty("--i", String(i));   // (the order they slide in when the rail unfolds)
    (t.dm ? dmStack : tabStack).append(b);
    return [t.id, b];
  });
  recheckDm = async () => {
    let token = null;
    try { token = localStorage.getItem(DM_TOKEN_KEY); } catch { /* ignore */ }
    const ok = !!token && await checkDmToken(token);
    dmToken = ok ? token : null;
    window.dispatchEvent(new CustomEvent("pkdnd-dm-changed", { detail: { isDm: ok } }));   // (the Ping button hides itself for the DM)
    dmStack.hidden = !ok;
    if (!ok && open && all.find((t) => t.id === open)?.dm) toggle(open);
  };
  if (all.some((t) => t.dm)) recheckDm();

  function panelFor(t) {
    let p = panels.get(t.id);
    if (p) return p;
    const body = el("div", { class: "pull-body" });
    const close = el("button", { type: "button", class: "pull-close", "aria-label": `Close ${t.title}`, title: "Close" }, "×");
    close.addEventListener("click", () => toggle(t.id));
    const kicker = KICKER[t.id] || (t.dm ? "Dungeon Master" : "Reference");
    const head = el("div", { class: "pull-head" }, [
      el("div", { class: "pull-titles" }, [el("span", { class: "pull-kicker" }, kicker), el("strong", {}, t.title)]),
      t.id === "log" ? logTabs() : el("span"), close,
    ]);
    const grip = el("div", { class: "pull-grip", role: "separator", "aria-orientation": "vertical", "aria-label": `Resize ${t.title}`, title: "Drag to resize" });
    p = el("section", { class: `pull-panel${t.wide ? " wide" : ""}${t.dm ? " dm" : ""}`, id: `pull-${t.id}`, role: "tabpanel", "aria-label": t.title }, [grip, head, body]);
    p.__body = body; p.__head = head;
    try { const w = Number(localStorage.getItem(WIDTH_KEY(t.id))); if (w) p.style.width = `${w}px`; } catch { /* ignore */ }
    resizable(p, grip, t.id);
    panelHost.append(p);
    panels.set(t.id, p);
    if (t.render) t.render(body, state, dmToken);   // reference pages: drawn once, then kept
    return p;
  }

  // drag the panel's left edge: it grows leftwards (it's pinned to the tabs on the right)
  function resizable(panel, grip, id) {
    grip.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      try { grip.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const startX = e.clientX, startW = panel.getBoundingClientRect().width;
      panel.classList.add("resizing");
      const move = (m) => { panel.style.width = `${Math.max(300, Math.min(window.innerWidth - 70, startW + (startX - m.clientX)))}px`; };
      const up = () => {
        grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up);
        panel.classList.remove("resizing");
        try { localStorage.setItem(WIDTH_KEY(id), String(Math.round(panel.getBoundingClientRect().width))); } catch { /* ignore */ }
      };
      grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
    });
    grip.addEventListener("dblclick", () => { panel.style.width = ""; try { localStorage.removeItem(WIDTH_KEY(id)); } catch { /* ignore */ } });
  }

  function toggle(id) {
    const next = open === id ? null : id;
    if (open) panels.get(open)?.classList.remove("open");
    open = next;
    for (const [tid, b] of tabBtns) { b.classList.toggle("open", tid === open); b.setAttribute("aria-selected", String(tid === open)); }
    if (!open) return;
    const p = panelFor(all.find((t) => t.id === open));
    void p.offsetWidth;   // lay it out closed first, so it slides in
    p.classList.add("open");
    if (open === "log") renderLog();
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && open && !e.target.closest?.("input, textarea, [contenteditable='true']")) toggle(open);
  });
  openTab = (id) => { if (open !== id && all.some((t) => t.id === id && !t.dm)) { if (rail.classList.contains("folded")) setFolded(false); toggle(id); } };

  // ---- the log panel ---------------------------------------------------------------------------------------------------
  function logTabs() {
    const wrap = el("div", { class: "pull-seg" });
    const draw = () => wrap.replaceChildren(...[["mine", "My Log"], ["battle", "Battle Log"]].map(([key, label]) => {
      const b = el("button", { type: "button", class: `pull-seg-btn${logTab === key ? " on" : ""}` }, label);
      b.addEventListener("click", () => { logTab = key; draw(); renderLog(); });
      return b;
    }));
    draw();
    return wrap;
  }

  function renderMine(body) {
    const clearBtn = el("button", { type: "button", class: "pull-btn" }, "Clear my log");
    clearBtn.addEventListener("click", () => { clearLog(); renderLog(); });
    const entries = getLog();
    body.replaceChildren(clearBtn, ...(entries.length
      ? [...entries].reverse().slice(0, 100).map((e) => el("div", { class: "pull-entry" }, [el("span", { class: "pull-when" }, new Date(e.ts).toLocaleString()), el("div", {}, e.text)]))
      : [el("p", { class: "pull-empty" }, "Nothing logged yet.")]));
  }

  async function renderBattle(body) {
    const save = loadSave();
    const textInput = el("input", { type: "text", class: "pull-input", placeholder: "Post to the battle log…", "aria-label": "Post to the battle log" });
    const postBtn = el("button", { type: "button", class: "pull-btn solid" }, "Post");
    async function post() {
      const text = textInput.value.trim();
      if (!text) return;
      await postBattleLog(save.trainer.name || "A trainer", text);
      textInput.value = "";
      renderLog();
    }
    postBtn.addEventListener("click", post);
    textInput.addEventListener("keydown", (e) => { if (e.key === "Enter") post(); });
    const entries = await getBattleLog();
    if (document.activeElement === body.querySelector(".pull-input")) return;   // don't wipe a half-typed post
    body.replaceChildren(el("div", { class: "pull-post" }, [textInput, postBtn]), ...(entries.length
      ? [...entries].reverse().slice(0, 100).map((e) => el("div", { class: "pull-entry" }, [
        el("div", { class: "pull-entry-top" }, [el("strong", {}, e.fromName || "Someone"), el("span", { class: "pull-when" }, new Date(e.ts * 1000).toLocaleTimeString())]),
        el("div", {}, e.text),
      ]))
      : [el("p", { class: "pull-empty" }, "Nothing logged yet.")]));
  }

  function renderLog() {
    if (open !== "log") return;
    const body = panels.get("log").__body;
    if (logTab === "mine") renderMine(body); else renderBattle(body);
  }

  // Lives for the whole page (not tied to one view), so the log keeps updating whichever page is open.
  setInterval(() => { if (open === "log" && !document.hidden) renderLog(); }, POLL_MS);
}
