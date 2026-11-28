import { el, field, makeCombo } from "../ui/components.js";
import { calcAllStats } from "../pokemon/calc.js";
import { NATURE_OPTIONS } from "../pokemon/calc.js";
import { makeSavedMonPicker } from "../ui/savedMonPicker.js";
import { getViewState, setViewState } from "../core/viewState.js";
import { consumePendingStatCalc } from "../core/navState.js";
import { typePill } from "../ui/components.js";
import { spriteImg } from "../pokemon/sprites.js";
import { sheetPlate, sheetSection } from "../ui/sheet.js";

export function renderStatCalc(container, state) {
  container.innerHTML = "";
  // laid out like the Trainer Sheet (js/ui/sheet.js, css/trainer.css): the Pokémon on a plate, then numbered sections
  const sheet = el("article", { class: "tr-sheet calc-sheet" });
  container.appendChild(sheet);

  // Arrived here via a "View in Stat Calculator" link (My Team, NPC/Wild
  // Library) — that species+level takes priority over whatever was open
  // here before.
  const pending = consumePendingStatCalc();
  const rememberedName = getViewState("statcalc:pokemon", null);
  let selected = (pending && state.pokemonByName.get(pending.name)) || (rememberedName && state.pokemonByName.get(rememberedName)) || state.pokemonByName.get("Bulbasaur") || state.pokemon[0];
  const levelInput = el("input", { type: "number", min: "1", max: "100", value: String(pending?.level ?? getViewState("statcalc:level", 5)) });
  const ivInput = el("input", { type: "number", min: "0", max: "31", value: String(getViewState("statcalc:iv", 15)) });
  const evInput = el("input", { type: "number", min: "0", max: "252", value: String(getViewState("statcalc:ev", 0)) });
  const natureSelect = el("select", {}, NATURE_OPTIONS.map((n) => el("option", { value: n.value }, n.label)));
  natureSelect.value = getViewState("statcalc:nature", "1");
  if (pending) { setViewState("statcalc:pokemon", selected.name); setViewState("statcalc:level", levelInput.value); }

  const combo = makeCombo({
    options: state.pokemon.map((p) => p.name),
    initial: selected.name,
    onSelect: (name) => { selected = state.pokemonByName.get(name); setViewState("statcalc:pokemon", name); update(); },
  });

  const picker = (makeSavedMonPicker({
    title: "Load From…",
    onPick: (mon) => {
      const species = state.pokemonByName.get(mon.name);
      if (!species) return;
      selected = species;
      combo.setValue(species.name);
      setViewState("statcalc:pokemon", species.name);
      levelInput.value = mon.level || 5;
      setViewState("statcalc:level", levelInput.value);
      update();
    },
  }));

  const form = el("div", { class: "calc-inputs" }, [
    el("div", { class: "grid-2" }, [
      field("Pokémon", combo),
      field("Nature", natureSelect),
    ]),
    el("div", { class: "grid-3" }, [
      field("Level", levelInput),
      field("IV, all stats (0–31)", ivInput),
      field("EV, all stats (0–252)", evInput),
    ]),
  ]);
  // the plate: sprite, name, types and the numbers that matter, redrawn by update()
  const portrait = el("div", { class: "tr-portrait calc-portrait", "aria-hidden": "true" });
  const nameOut = el("p", { class: "tr-title" });
  const typesOut = el("div", { class: "calc-types" });
  const levelFig = el("span", { class: "tr-figure-val" });
  const bstFig = el("span", { class: "tr-figure-val" });
  const hpFig = el("span", { class: "tr-figure-val" });
  sheet.append(sheetPlate({ portrait, kicker: "Stat calculator", title: nameOut, epithet: typesOut, figures: [["Level", levelFig], ["HP", hpFig], ["Base total", bstFig]] }));
  sheet.append(sheetSection(0, "Inputs", form, picker));
  const resultCard = el("div");
  const resultSec = sheetSection(1, "At this level", resultCard);
  const tableCard = el("div");
  const tableSec = sheetSection(2, "Levels 1 to 100", tableCard);
  sheet.append(resultSec, tableSec);

  function clampedInputs() {
    const level = Math.min(100, Math.max(1, Number(levelInput.value) || 1));
    const iv = Math.min(31, Math.max(0, Number(ivInput.value) || 0));
    const ev = Math.min(252, Math.max(0, Number(evInput.value) || 0));
    const nature = Number(natureSelect.value);
    return { level, iv, ev, nature };
  }

  function update() {
    const { level, iv, ev, nature } = clampedInputs();
    const stats = calcAllStats(selected, level, iv, ev, nature);
    const base = selected;

    portrait.replaceChildren(spriteImg(base.dex, { alt: "", className: "tr-portrait-img" }));
    nameOut.textContent = base.name;
    typesOut.replaceChildren(...[base.type1, base.type2].filter(Boolean).map(typePill));
    levelFig.textContent = String(level);
    hpFig.textContent = String(stats.hp);
    bstFig.textContent = String(base.total ?? (base.hp + base.atk + base.def + base.spa + base.spd + base.spe));
    resultSec.setTitle(`At level ${level}`);
    resultCard.innerHTML = "";
    resultCard.appendChild(el("table", { class: "data-table" }, [
      el("thead", {}, el("tr", {}, ["Stat", "Base", "Value"].map((h) => el("th", {}, h)))),
      el("tbody", {}, [
        ["HP", base.hp, stats.hp], ["Attack", base.atk, stats.atk], ["Defense", base.def, stats.def],
        ["Sp. Atk", base.spa, stats.spa], ["Sp. Def", base.spd, stats.spd], ["Speed", base.spe, stats.spe],
      ].map(([label, b, v]) => el("tr", {}, [el("td", {}, label), el("td", {}, String(b)), el("td", {}, String(v))]))),
    ]));
    resultCard.appendChild(el("div", { class: "formula-note" }, [
      "HP = INT((2×Base + IV + INT(EV/4)) × Level / 100) + Level + 10", el("br"),
      "Other Stats = INT((INT((2×Base + IV + INT(EV/4)) × Level / 100) + 5) × Nature)",
    ]));

    tableCard.innerHTML = "";
    const wrap = el("div", { class: "table-wrap" });
    const rows = [];
    for (let lvl = 1; lvl <= 100; lvl++) {
      const s = calcAllStats(base, lvl, iv, ev, nature);
      rows.push(el("tr", { class: lvl === level ? "hi" : "" }, [
        lvl, s.hp, s.atk, s.def, s.spa, s.spd, s.spe,
      ].map((v) => el("td", {}, String(v)))));
    }
    wrap.appendChild(el("table", { class: "data-table" }, [
      el("thead", {}, el("tr", {}, ["Level", "HP", "Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed"].map((h) => el("th", {}, h)))),
      el("tbody", {}, rows),
    ]));
    tableCard.appendChild(wrap);
  }

  levelInput.addEventListener("input", () => { setViewState("statcalc:level", levelInput.value); update(); });
  ivInput.addEventListener("input", () => { setViewState("statcalc:iv", ivInput.value); update(); });
  evInput.addEventListener("input", () => { setViewState("statcalc:ev", evInput.value); update(); });
  natureSelect.addEventListener("input", () => { setViewState("statcalc:nature", natureSelect.value); update(); });
  update();
}
