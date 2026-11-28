// The background colour of your trainer icon (the account button at the top right of the hub). Chosen on the Trainer page
// (or, in a D&D campaign, which has no Trainer page, in the hub's Account menu) and kept in your save, so it follows you.

import { el } from "./components.js";
import { loadSave, writeSave } from "../core/storage.js";

export const ICON_COLOURS = ["#ffffff", "#e8e4ff", "#c4b5fd", "#93c5fd", "#86efac", "#fde68a", "#fdba74", "#fca5a5", "#f9a8d4", "#27272a"];
const NAMES = { "#ffffff": "White", "#e8e4ff": "Lavender", "#c4b5fd": "Violet", "#93c5fd": "Blue", "#86efac": "Green", "#fde68a": "Yellow", "#fdba74": "Orange", "#fca5a5": "Red", "#f9a8d4": "Pink", "#27272a": "Charcoal" };

/** The chosen colour, or "" for the default. */
export function iconColour() { const c = loadSave().accountColor; return ICON_COLOURS.includes(c) ? c : ""; }

/** Paints a button (the hub's account button) with the chosen colour. */
export function paintIconColour(btn) {
  const c = iconColour();
  if (c) btn.style.setProperty("--acct-bg", c); else btn.style.removeProperty("--acct-bg");
  btn.classList.toggle("dark-bg", c === "#27272a");
}

export function setIconColour(c) {
  const s = loadSave();
  s.accountColor = c;
  writeSave(s);
  window.dispatchEvent(new CustomEvent("icon-colour-changed", { detail: c }));
}

/**
 * A row of colour swatches (a radio group). preview: an optional element to paint as you pick. onPick(c): how to keep the
 * choice; a page that holds its own copy of the save (the Trainer page) passes one that writes through that copy, or
 * its next save would put the old colour back.
 */
export function iconColourPicker({ preview = null, onPick = setIconColour, current = iconColour() } = {}) {
  const row = el("div", { class: "hub-acct-colours icon-colours", role: "radiogroup", "aria-label": "Trainer icon colour" });
  const cur = current || ICON_COLOURS[0];
  for (const c of ICON_COLOURS) {
    const b = el("button", { type: "button", class: `hub-acct-colour${c === cur ? " on" : ""}`, role: "radio", "aria-checked": String(c === cur), "aria-label": NAMES[c] || c, title: NAMES[c] || c, style: `--c:${c}` });
    b.addEventListener("click", () => {
      onPick(c);
      row.querySelectorAll(".hub-acct-colour").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", String(on)); });
      if (preview) preview.style.background = c;
    });
    row.append(b);
  }
  return row;
}
