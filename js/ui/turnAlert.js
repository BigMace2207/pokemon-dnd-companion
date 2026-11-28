// Turn alerts: when a fight's turn passes to you, the app tells you even if you're on another page or another tab.
// A three-note chime (js/fx/hubSound.js "turn"), a toast, the tab title flashing "● Your turn" until you look, and, if this
// device allowed it in Settings -> Audio -> Turn alerts, a system notification while the tab is in the background.
//
// It asks the server what the table can see (the published fight: /api/fullturn, the same thing the hub's widgets
// read), every 3 seconds, also while the tab is hidden (that is the point), and alerts once per turn: a new round or a
// new current combatant that is yours. The DM gets none (the DM plays every NPC, so every NPC turn would ring).
//
// Per device (localStorage pkdnd-turn-alerts): "on" (default) or "off"; notifications are the browser's own permission.

import { getFullTurn } from "../core/network.js";
import { hubSound } from "../fx/hubSound.js";
import { toast } from "../systems/dnd5e/ui.js";
import { turnOf } from "./turnOf.js";

const PREF = "pkdnd-turn-alerts";
const EVERY = 3000;

export function turnAlertsOn() {
  try { return localStorage.getItem(PREF) !== "off"; } catch { return true; }
}
export function setTurnAlertsOn(on) {
  try { localStorage.setItem(PREF, on ? "on" : "off"); } catch { /* private mode: just this visit */ }
}
export const notificationsSupported = () => typeof window !== "undefined" && "Notification" in window;
export const notificationsAllowed = () => notificationsSupported() && Notification.permission === "granted";
/** Ask the browser for permission to show turn notifications (must come from a click). Resolves to the permission. */
export async function askForNotifications() {
  if (!notificationsSupported()) return "unsupported";
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}

let started = false;
/**
 * Start watching (once per page). opts: { meId, isDm(): bool, myCharacterId(): string|null, title(): the page's normal title }.
 */
export function startTurnAlerts({ meId, isDm = () => false, myCharacterId = () => null } = {}) {
  if (started || typeof window === "undefined") return;
  started = true;
  let lastKey = null, flashing = null, baseTitle = document.title;

  const stopFlash = () => {
    if (!flashing) return;
    clearInterval(flashing); flashing = null;
    document.title = baseTitle;
  };
  const flash = () => {
    stopFlash();
    baseTitle = document.title;
    let on = false;
    flashing = setInterval(() => { on = !on; document.title = on ? "● Your turn" : baseTitle; }, 1000);
    document.title = "● Your turn";
  };
  window.addEventListener("focus", stopFlash);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && document.hasFocus()) setTimeout(stopFlash, 1500); });

  function alertNow(t) {
    hubSound("turn");
    toast(t.name ? `It's your turn: ${t.name}` : "It's your turn!", "good");
    if (document.hidden || !document.hasFocus()) {
      flash();
      if (notificationsAllowed()) {
        try {
          const n = new Notification("Your turn", { body: `${t.name ? `${t.name} · ` : ""}Round ${t.round}`, icon: "assets/icon-192.png", tag: "cosmos-turn", renotify: true });
          n.onclick = () => { window.focus(); n.close(); };
        } catch { /* some browsers only allow notifications from a service worker */ }
      }
    }
    window.dispatchEvent(new CustomEvent("cosmos-your-turn", { detail: t }));
  }

  async function check() {
    let ft = null;
    try { ft = await getFullTurn(); } catch { return; }
    const t = turnOf(ft, meId, myCharacterId());
    if (!t) { lastKey = null; return; }
    const fresh = t.key !== lastKey;
    const first = lastKey === null;
    lastKey = t.key;
    // not on the very first look (opening the app mid-fight on your own turn shouldn't ring), and never for the DM
    if (fresh && !first && t.mine && turnAlertsOn() && !isDm()) alertNow(t);
  }
  check();
  setInterval(check, EVERY);
}
