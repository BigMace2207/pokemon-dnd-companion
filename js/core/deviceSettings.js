// Per-device settings -- localStorage-backed like js/core/hiddenTrainers.js, so
// these stick to this browser/app install regardless of which trainer name
// is currently in use (there's no real "login" here, just a save file per
// device), and survive across relaunches until explicitly changed again.

import { syncLavaFx } from "../fx/lavaTheme.js";

const THEME_KEY = "pokemon-dnd-theme";
const THEME_PREV_KEY = "pokemon-dnd-theme-prev"; // what to go back to when the lava theme is switched off
const LAVA_FX_KEY = "pokemon-dnd-lava-fx";        // "full" (default) or "calm" (no particles or motion)
const HIDDEN_VIEWS_KEY = "pokemon-dnd-hidden-views";
const HIDDEN_VIEWS_CHANGED_EVENT = "pokemon-dnd-hidden-views-changed";
const CAMPAIGN_KEY = "pokemon-dnd-campaign-id";

// Everything starts visible except these -- the DM-only and
// deep-reference pages a new player at the table doesn't need front and
// center. Once a hidden page is shown (see setViewHidden), it stays shown
// on this device from then on, even after picking a different trainer
// name -- this is a one-time default, not something re-applied each visit.
const DEFAULT_HIDDEN_VIEWS = ["statcalc", "tierguide", "controlcentre"];

// ---------------- Theme ----------------

// A game system can insist on its own theme (Pokémon D&D: "cosmic", the hub's look on every page). It wins over the
// device's choice while that campaign is open, and is remembered so the next page load paints it straight away
// (js/theme-init.js reads the same key).
const FORCED_THEME_KEY = "pokemon-dnd-forced-theme";
let forcedTheme = (() => { try { return localStorage.getItem(FORCED_THEME_KEY); } catch { return null; } })();
export function setForcedTheme(theme) {
  forcedTheme = theme || null;
  try { if (forcedTheme) localStorage.setItem(FORCED_THEME_KEY, forcedTheme); else localStorage.removeItem(FORCED_THEME_KEY); } catch { /* ignore */ }
}
export const getForcedTheme = () => forcedTheme;

export function getTheme() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" || v === "lava" ? v : "system";
  } catch {
    return "system";
  }
}

// "previous" (used by the top-bar toggle) means: leave the lava theme for whatever was set before it.
export function setTheme(theme) {
  try {
    const cur = getTheme();
    if (theme === "previous") {
      theme = localStorage.getItem(THEME_PREV_KEY) || "system";
      if (theme === "lava") theme = "system";
    } else if (theme === "lava" && cur !== "lava") {
      localStorage.setItem(THEME_PREV_KEY, cur);
    }
    localStorage.setItem(THEME_KEY, theme);
  } catch { /* ignore */ }
  applyTheme();
}

export function getLavaFx() {
  try { return localStorage.getItem(LAVA_FX_KEY) === "calm" ? "calm" : "full"; } catch { return "full"; }
}
export function setLavaFx(mode) {
  try { localStorage.setItem(LAVA_FX_KEY, mode === "calm" ? "calm" : "full"); } catch { /* ignore */ }
  applyTheme();
}

// Sets the data-theme attribute style.css's dark/light variable blocks key
// off of ("lava" is styled by css/lava.css). "system" removes the attribute
// entirely, falling back to the existing prefers-color-scheme media query.
export function applyTheme() {
  const theme = forcedTheme || getTheme();
  const root = document.documentElement;
  if (theme === "light" || theme === "dark" || theme === "lava" || theme === "cosmic") root.setAttribute("data-theme", theme);
  else root.removeAttribute("data-theme");
  if (getLavaFx() === "calm") root.setAttribute("data-lava-fx", "calm");
  else root.removeAttribute("data-lava-fx");
  syncLavaFx();
}

// ---------------- Sidebar page visibility ----------------

export function getHiddenViews() {
  try {
    const raw = localStorage.getItem(HIDDEN_VIEWS_KEY);
    // Never touched on this device yet -- use the defaults above. Once the
    // user changes anything, this is always an explicit (possibly empty)
    // array from then on, distinguishable from "never set" by raw !== null.
    if (raw === null) return new Set(DEFAULT_HIDDEN_VIEWS);
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : DEFAULT_HIDDEN_VIEWS);
  } catch {
    return new Set(DEFAULT_HIDDEN_VIEWS);
  }
}


export function setViewHidden(key, hidden) {
  const set = getHiddenViews();
  if (hidden) set.add(key);
  else set.delete(key);
  try { localStorage.setItem(HIDDEN_VIEWS_KEY, JSON.stringify([...set])); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(HIDDEN_VIEWS_CHANGED_EVENT));
}

export function onHiddenViewsChanged(fn) {
  window.addEventListener(HIDDEN_VIEWS_CHANGED_EVENT, fn);
}

// ---------------- Selected campaign ----------------
// Which campaign this device is currently pointed at (see
// js/views/campaignSelect.js) -- device-level like theme, not part of the
// trainer save itself, since the same save's networkId is what a campaign's
// member list actually keys on regardless of which campaign is selected.

export function getSelectedCampaignId() {
  try { return localStorage.getItem(CAMPAIGN_KEY) || null; } catch { return null; }
}

export function setSelectedCampaignId(id) {
  try { localStorage.setItem(CAMPAIGN_KEY, id); } catch { /* ignore */ }
  noteRecentCampaign(id);
}

// The campaigns this device opened, most recent first ({ id: when }): the start screen lists each side's newest first.
const RECENT_KEY = "pokemon-dnd-recent-campaigns";
export function recentCampaigns() {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
export function noteRecentCampaign(id) {
  if (!id) return;
  const all = { ...recentCampaigns(), [id]: Date.now() };
  const keep = Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, 40);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(Object.fromEntries(keep))); } catch { /* ignore */ }
}

export function clearSelectedCampaignId() {
  try { localStorage.removeItem(CAMPAIGN_KEY); } catch { /* ignore */ }
}
