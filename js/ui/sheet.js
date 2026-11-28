// The reference-book page pieces the Trainer Sheet introduced (styles in css/trainer.css), for the other Pokémon pages
// (My Team, the Stat Calculator): a plate at the top and numbered sections under hairline rules.

import { el } from "./components.js";

const ROMAN = ["I", "II", "III", "IV", "V", "VI"];

/**
 * The plate: an optional portrait, a small-caps kicker, a serif title, an optional line under it, and figures down the
 * right ([label, value]; value can be an element that updates itself). tools: buttons pinned to the plate's corner.
 */
export function sheetPlate({ portrait = null, kicker, title, epithet = null, figures = [], tools = [] }) {
  const titleEl = typeof title === "string" ? el("p", { class: "tr-title" }, title) : title;
  return el("header", { class: `tr-plate${portrait ? "" : " no-portrait"}` }, [
    portrait,
    el("div", { class: "tr-ident" }, [el("h1", { class: "tr-kicker" }, kicker), titleEl, epithet].filter(Boolean)),
    figures.length ? el("dl", { class: "tr-figures" }, figures.map(([label, value]) =>
      el("div", { class: "tr-figure" }, [el("dt", {}, label), el("dd", {}, typeof value === "string" ? el("span", { class: "tr-figure-val" }, value) : value)]))) : null,
    tools.length ? el("div", { class: "sheet-tools tr-tools tr-tools-row" }, tools) : null,
  ].filter(Boolean));
}

/** A numbered section: "II  Abilities" over a hairline with a star at its end. */
export function sheetSection(n, title, ...body) {
  const heading = el("span", {}, title);
  const sec = el("section", { class: "tr-sec" }, [
    el("h2", { class: "tr-h" }, [el("span", { class: "tr-num" }, ROMAN[n] || String(n + 1)), heading]),
    ...body.filter(Boolean),
  ]);
  sec.setTitle = (t) => { heading.textContent = t; };
  return sec;
}
