// The phone layout switch (see js/layout-init.js, which sets it before first paint). `html.m` turns on css/mobile.css
// and the hub's radial wheel; `html.t` (a touch screen that isn't a phone: iPads) turns on css/tablet.css. "auto" follows
// the device: a coarse pointer on a screen whose short side is under 600px. It updates live when the pointer changes
// (a keyboard and trackpad attached to an iPad) and fires "layout-changed".

const KEY = "pkdnd-layout";
const QUERY = "(pointer: coarse)";
const smallScreen = () => Math.min(screen.width || 9999, screen.height || 9999) < 600;

export function getLayoutPref() {
  try { return localStorage.getItem(KEY) || "auto"; } catch { return "auto"; }
}
export function setLayoutPref(pref) {
  try { if (pref === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, pref); } catch { /* storage blocked */ }
  applyLayout();
}
export const isPhoneLayout = () => document.documentElement.classList.contains("m");

export function applyLayout() {
  const pref = getLayoutPref();
  const touch = matchMedia(QUERY).matches;
  const phone = pref === "phone" || (pref !== "desktop" && touch && smallScreen());
  const was = isPhoneLayout();
  document.documentElement.classList.toggle("m", phone);
  document.documentElement.classList.toggle("t", touch && !phone);
  if (was !== phone) window.dispatchEvent(new CustomEvent("layout-changed", { detail: { phone } }));
}

let watching = false;
export function watchLayout() {
  if (watching) return;
  watching = true;
  matchMedia(QUERY).addEventListener?.("change", applyLayout);
  applyLayout();
}
