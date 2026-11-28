import { el } from "../ui/components.js";
import { loadSave, writeSave, saveAsNamed, loadNamed, listNamedSaves, deleteNamedSave, exportSaveToFile, importSaveFromFile } from "../core/storage.js";
import { makeTrainerSpritePicker, trainerSpriteUrl } from "../ui/trainerSpritePicker.js";
import { iconColourPicker, ICON_COLOURS } from "../ui/iconColour.js";

const SKILL_GROUPS = {
  "Strength": ["Acrobatics", "Physicality", "Athletics"],
  "Charisma": ["Deception", "Persuasion", "Intimidation"],
  "Intelligence": ["Perception", "Medicine", "Stealth"],
  "Pokémon": ["Communication", "Training", "Catching"],
};

function abilityMod(score) {
  if (score === null || score === undefined || score === "") return null;
  return Math.floor((score - 10) / 2);
}

function fmtMod(mod) {
  if (mod === null) return "—";
  return mod >= 0 ? `+${mod}` : String(mod);
}

// +2 at 0 badges, then +1 every two badges starting with the first one
// (badge 1 already bumps it, not just badge 2) — so 1-2 badges -> +3,
// 3-4 -> +4, 5-6 -> +5, 7-8 -> +6.
function proficiencyBonusFor(badges) {
  return 2 + Math.ceil((Number(badges) || 0) / 2);
}

// 4d6 drop the lowest; total below 8 is set to 12, per the rulebook.
function rollAbilityScore() {
  const rolls = [1, 2, 3, 4].map(() => 1 + Math.floor(Math.random() * 6));
  rolls.sort((a, b) => a - b);
  const total = rolls[1] + rolls[2] + rolls[3];
  return { rolls, total: total < 8 ? 12 : total };
}

// The sheet reads like an entry in a trainers' encyclopedia: a plate at the top (portrait, name, badges, the numbers you
// look up most), then numbered sections. Every field writes straight into the save as you type (persist()).
const ROMAN = ["I", "II", "III", "IV", "V"];
const DIE_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7zM3.5 7 12 11.5 20.5 7M12 11.5v10"/></svg>`;
const STAR = "M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z";

function section(n, title, ...body) {
  return el("section", { class: "tr-sec" }, [
    el("h2", { class: "tr-h" }, [el("span", { class: "tr-num" }, ROMAN[n]), el("span", {}, title)]),
    ...body,
  ]);
}
// a label over an underlined input, in a definition-list grid
function entry(label, input, extra = "") {
  return el("label", { class: `tr-entry${extra ? " " + extra : ""}` }, [el("span", { class: "tr-label" }, label), input]);
}

export function renderTrainer(container, state) {
  container.innerHTML = "";
  const save = loadSave();
  const t = save.trainer;
  function persist() { writeSave(save); }
  if (!t.abilityBonus) t.abilityBonus = { plus2: "", plus1: "" };
  let skillBody = null;   // (filled by skillTable(), drawn by renderSkills())

  const input = (key, attrs = {}) => el("input", { type: "text", class: "tr-input", value: t[key] ?? "", ...attrs });
  const nameInput = input("name", { class: "tr-name", placeholder: "Your trainer's name", "aria-label": "Trainer name", autocomplete: "off" });
  const idInput = input("trainerId", { placeholder: "—" });
  const genderInput = input("gender", { placeholder: "—" });
  const ageInput = input("age", { placeholder: "—" });
  const occupationInput = input("occupation", { placeholder: "e.g. Ranger" });
  const regionInput = input("originRegion", { placeholder: "e.g. Kanto" });
  const cashInput = el("input", { type: "number", class: "tr-figure-input", value: t.cash ?? 0, "aria-label": "Cash in pounds", min: "0" });
  const backstoryInput = el("textarea", { class: "tr-notes", rows: "6", placeholder: "Where they come from, what they want, who they owe." }, t.backstory || "");

  // a long name shrinks to fit the plate rather than being cut off: measure it at full size, scale down to the field's width
  const fitName = () => {
    nameInput.style.fontSize = "";
    const full = parseFloat(getComputedStyle(nameInput).fontSize) || 56;
    const ctx = (fitName.c ||= document.createElement("canvas").getContext("2d"));
    ctx.font = `600 ${full}px ${getComputedStyle(nameInput).fontFamily}`;
    const w = ctx.measureText(nameInput.value || nameInput.placeholder).width, room = nameInput.clientWidth - 4;
    if (room > 0 && w > room) nameInput.style.fontSize = `${Math.max(22, Math.floor(full * room / w))}px`;
  };
  new ResizeObserver(() => fitName()).observe(nameInput);
  document.fonts?.ready.then(fitName);
  const kickerNo = el("span", { class: "tr-no" });
  const epithet = el("p", { class: "tr-epithet" });
  const drawIdent = () => {
    kickerNo.textContent = t.trainerId ? `Nº ${t.trainerId}` : "";
    fitName();
    const bits = [t.occupation, t.originRegion && `of ${t.originRegion}`].filter(Boolean);
    epithet.textContent = bits.length ? bits.join(" ") : "Occupation and home region below.";
    epithet.classList.toggle("empty", !bits.length);
  };
  [
    [nameInput, "name", (v) => v], [idInput, "trainerId", (v) => v], [genderInput, "gender", (v) => v], [ageInput, "age", (v) => v],
    [occupationInput, "occupation", (v) => v], [regionInput, "originRegion", (v) => v], [cashInput, "cash", (v) => Number(v) || 0],
    [backstoryInput, "backstory", (v) => v],
  ].forEach(([elm, key, coerce]) => elm.addEventListener("input", () => { t[key] = coerce(elm.value); persist(); drawIdent(); paintPreview(); }));

  // ---- badges: eight to earn; click one to set how many you have (click the last one again to take it back)
  const profOut = el("span", { class: "tr-figure-val" });
  const badgeCount = el("span", { class: "tr-figure-val" });
  const badgeRow = el("div", { class: "tr-badges", role: "group", "aria-label": "Gym badges" });
  const drawBadges = () => {
    const n = Math.min(8, Math.max(0, Number(t.badges) || 0));
    badgeRow.replaceChildren(...Array.from({ length: 8 }, (_, i) => {
      const on = i < n;
      const b = el("button", { type: "button", class: `tr-badge${on ? " on" : ""}`, "aria-pressed": String(on), "aria-label": `Badge ${i + 1}`, title: `Badge ${i + 1}` });
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR}"/></svg>`;
      b.addEventListener("click", () => {
        t.badges = n === i + 1 ? i : i + 1;
        persist(); drawBadges(); renderSkills();
        badgeRow.children[Math.max(0, Math.min(7, i))]?.focus();
      });
      return b;
    }));
    badgeCount.textContent = `${n}/8`;
    profOut.textContent = fmtMod(proficiencyBonusFor(n));
  };

  // ---- the portrait: your trainer on the colour of your hub icon (js/ui/iconColour.js)
  const iconFace = el("img", { class: "icon-colour-face", alt: "", draggable: "false" });
  const iconPreview = el("span", { class: "icon-colour-preview", "aria-hidden": "true" }, [iconFace]);
  const plateFace = el("img", { class: "tr-portrait-img", alt: "", draggable: "false" });
  const portrait = el("button", { type: "button", class: "tr-portrait", "aria-label": "Choose a portrait", title: "Choose a portrait" }, [plateFace]);
  const paintPreview = () => {
    const bg = (ICON_COLOURS.includes(save.accountColor) && save.accountColor) || ICON_COLOURS[0];
    iconPreview.style.background = bg;
    portrait.style.setProperty("--tr-disc", bg);
    if (t.sprite) {
      iconFace.src = plateFace.src = trainerSpriteUrl(t.sprite);
      iconFace.hidden = plateFace.hidden = false; iconPreview.dataset.initial = portrait.dataset.initial = "";
    } else {
      iconFace.hidden = plateFace.hidden = true;
      iconPreview.dataset.initial = portrait.dataset.initial = (t.name || "?").trim().charAt(0).toUpperCase() || "?";
    }
  };
  const iconColourRow = el("div", { class: "icon-colour-field" }, [iconPreview, iconColourPicker({
    preview: iconPreview, current: ICON_COLOURS.includes(save.accountColor) ? save.accountColor : "",
    onPick: (c) => { save.accountColor = c; persist(); paintPreview(); },
  })]);
  const spritePicker = makeTrainerSpritePicker({ initial: t.sprite, onSelect: (file) => { t.sprite = file; persist(); paintPreview(); } });
  portrait.addEventListener("click", () => [...spritePicker.querySelectorAll("button")].find((b) => /choose/i.test(b.textContent))?.click());

  // ---- save and load: two icons on the plate; each opens a small panel under it
  const sheetPanel = el("div", { class: "sheet-tools-panel", hidden: "" });
  const iconBtn = (label, d) => {
    const b = el("button", { type: "button", class: "sheet-tool", "aria-label": label, title: label, "aria-expanded": "false" });
    b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    return b;
  };
  const saveIcon = iconBtn("Save character", "M5 3h11l3 3v15H5zM8 3v6h8V3M8 21v-7h8v7");
  const loadIcon = iconBtn("Load character", "M12 3v12M7 10l5 5 5-5M4 17v4h16v-4");

  container.appendChild(el("article", { class: "tr-sheet" }, [
    el("header", { class: "tr-plate" }, [
      portrait,
      el("div", { class: "tr-ident" }, [
        el("h1", { class: "tr-kicker" }, ["Trainer", kickerNo]),
        nameInput,
        epithet,
        badgeRow,
      ]),
      el("dl", { class: "tr-figures" }, [
        el("div", { class: "tr-figure" }, [el("dt", {}, "Cash"), el("dd", {}, [el("span", { class: "tr-cur" }, "£"), cashInput])]),
        el("div", { class: "tr-figure" }, [el("dt", {}, "Badges"), el("dd", {}, badgeCount)]),
        el("div", { class: "tr-figure" }, [el("dt", {}, "Proficiency"), el("dd", {}, profOut)]),
      ]),
      el("div", { class: "sheet-tools tr-tools" }, [saveIcon, loadIcon]),
    ]),
    sheetPanel,
    section(0, "Particulars", el("div", { class: "tr-entries" }, [
      entry("Trainer Nº", idInput), entry("Gender", genderInput), entry("Age", ageInput),
      entry("Occupation", occupationInput), entry("Home region", regionInput),
    ])),
    section(1, "Abilities", el("p", { class: "tr-lede" }, "Roll 4d6 and keep the best three (under 8 counts as 12). Then give one ability +2 and another +1."), abilityGrid()),
    section(2, "Skills", skillTable()),
    section(3, "Notes", backstoryInput),
    section(4, "Likeness",
      el("div", { class: "tr-entries tr-likeness" }, [
        el("div", { class: "tr-entry wide" }, [el("span", { class: "tr-label" }, "Portrait"), spritePicker]),
        el("div", { class: "tr-entry wide" }, [el("span", { class: "tr-label" }, "Icon colour, top right of the hub"), iconColourRow]),
      ])),
  ]));

  // ---- named save slots and files (unchanged behaviour)
  const saveAsBtn = el("button", { class: "btn secondary" }, "Save under this name");
  const savedSelect = el("select", {}, [el("option", { value: "" }, "No saved characters yet")]);
  const loadBtn = el("button", { class: "btn secondary" }, "Load");
  const deleteBtn = el("button", { class: "btn secondary" }, "Delete");
  const saveMsg = el("span", { class: "view-sub" }, "");
  function refreshSavedList() {
    const saves = listNamedSaves();
    savedSelect.innerHTML = "";
    if (!saves.length) { savedSelect.appendChild(el("option", { value: "" }, "No saved characters yet")); return; }
    saves.forEach((s) => savedSelect.appendChild(el("option", { value: s.key }, s.name)));
  }
  refreshSavedList();
  saveAsBtn.addEventListener("click", () => {
    if (!t.name.trim()) { saveMsg.textContent = "Give your trainer a name first."; return; }
    saveAsNamed(t.name);
    saveMsg.textContent = `Saved as "${t.name}".`;
    refreshSavedList();
  });
  loadBtn.addEventListener("click", () => {
    if (!savedSelect.value) return;
    const label = savedSelect.options[savedSelect.selectedIndex].textContent;
    if (!confirm(`Load "${label}"? This replaces your current trainer/team on this device (anything not saved under a name will be lost).`)) return;
    loadNamed(savedSelect.value.slice("pokemon-dnd-save-name-".length));
    renderTrainer(container, state);
  });
  deleteBtn.addEventListener("click", () => {
    if (!savedSelect.value) return;
    deleteNamedSave(savedSelect.value);
    refreshSavedList();
  });
  const exportBtn = el("button", { class: "btn secondary" }, "Save to a file");
  const importInput = el("input", { type: "file", accept: "application/json,.json", style: "display:none" });
  const importBtn = el("button", { class: "btn secondary" }, "Load from a file");
  const exportMsg = el("span", { class: "view-sub" }, "");
  exportBtn.addEventListener("click", () => { exportSaveToFile(loadSave()); exportMsg.textContent = "Downloaded."; });
  importBtn.addEventListener("click", () => importInput.click());
  importInput.addEventListener("change", async () => {
    const file = importInput.files[0];
    importInput.value = "";
    if (!file) return;
    if (!confirm("Import this save? This replaces your current trainer/team on this device.")) return;
    try { await importSaveFromFile(file); renderTrainer(container, state); } catch (e) { exportMsg.textContent = e.message || "Couldn't read that file."; }
  });
  const panels = {
    save: [el("div", { class: "sheet-tools-row" }, [saveAsBtn, exportBtn]), el("div", { class: "sheet-tools-row" }, [saveMsg, exportMsg])],
    load: [el("div", { class: "sheet-tools-row" }, [savedSelect, loadBtn, deleteBtn]), el("div", { class: "sheet-tools-row" }, [importBtn, importInput])],
  };
  let openPanel = null;
  function showPanel(which) {
    openPanel = openPanel === which ? null : which;
    for (const [b, k] of [[saveIcon, "save"], [loadIcon, "load"]]) { b.setAttribute("aria-expanded", String(openPanel === k)); b.classList.toggle("on", openPanel === k); }
    sheetPanel.toggleAttribute("hidden", !openPanel);
    sheetPanel.replaceChildren(...(openPanel ? panels[openPanel] : []));
  }
  saveIcon.addEventListener("click", () => showPanel("save"));
  loadIcon.addEventListener("click", () => showPanel("load"));

  // ---- abilities: a base score per ability, plus one +2 and one +1 on two different abilities. The bonus is kept apart
  // (t.abilityBonus) so re-rolling or retyping a score never has to guess whether it was already added.
  function effectiveScore(ability) {
    const base = t.abilities[ability];
    if (base === null || base === undefined) return null;
    return base + (t.abilityBonus.plus2 === ability ? 2 : 0) + (t.abilityBonus.plus1 === ability ? 1 : 0);
  }
  function abilityGrid() {
    const grid = el("div", { class: "tr-abilities" });
    const draw = () => grid.replaceChildren(...Object.keys(SKILL_GROUPS).map((ability) => {
      const modOut = el("span", { class: "tr-ab-mod" }, fmtMod(abilityMod(effectiveScore(ability))));
      const scoreInput = el("input", { type: "number", class: "tr-ab-score", value: t.abilities[ability] ?? "", "aria-label": `${ability} score`, placeholder: "—" });
      const note = el("p", { class: "tr-ab-note", "aria-live": "polite" });
      scoreInput.addEventListener("input", () => {
        t.abilities[ability] = scoreInput.value === "" ? null : Number(scoreInput.value);
        persist(); renderSkills();
        modOut.textContent = fmtMod(abilityMod(effectiveScore(ability)));
      });
      const bonusBtn = (key, label, other) => {
        const on = t.abilityBonus[key] === ability;
        const b = el("button", { type: "button", class: `tr-ab-bonus${on ? " on" : ""}`, "aria-pressed": String(on), "aria-label": `${label} to ${ability}` }, label);
        b.addEventListener("click", () => {
          t.abilityBonus[key] = on ? "" : ability;
          if (!on && t.abilityBonus[other] === ability) t.abilityBonus[other] = "";   // the two bonuses can't share an ability
          persist(); draw(); renderSkills();
        });
        return b;
      };
      const roll = el("button", { type: "button", class: "tr-roll", title: "Roll 4d6, keep the best three" });
      roll.innerHTML = `${DIE_ICON}<span>Roll</span>`;
      roll.addEventListener("click", () => {
        const { rolls, total } = rollAbilityScore();
        t.abilities[ability] = total;
        persist(); renderSkills();
        scoreInput.value = total;
        modOut.textContent = fmtMod(abilityMod(effectiveScore(ability)));
        const kept = rolls[1] + rolls[2] + rolls[3];
        note.textContent = `${rolls.join(" · ")}, dropped ${rolls[0]}${kept < 8 ? " (under 8: 12)" : ""}`;
      });
      return el("div", { class: "tr-ability" }, [
        el("span", { class: "tr-ab-name" }, ability),
        modOut,
        el("div", { class: "tr-ab-row" }, [el("label", { class: "tr-ab-scorewrap" }, [el("span", {}, "Score"), scoreInput]), roll]),
        el("div", { class: "tr-ab-row" }, [bonusBtn("plus2", "+2", "plus1"), bonusBtn("plus1", "+1", "plus2")]),
        note,
      ]);
    }));
    draw();
    return grid;
  }

  // ---- skills: one table, grouped by ability; the bonus is the ability modifier plus proficiency (from badges) if ticked
  function skillTable() {
    skillBody = el("tbody");
    return el("table", { class: "tr-skills" }, [
      el("thead", {}, el("tr", {}, [el("th", { scope: "col" }, "Skill"), el("th", { scope: "col" }, [el("span", { class: "tr-long" }, "Proficient"), el("span", { class: "tr-short" }, "Prof.")]), el("th", { scope: "col" }, "Bonus"), el("th", { scope: "col" }, el("span", { class: "sr-only" }, "Roll")), el("th", { scope: "col" }, "Last roll")])),
      skillBody,
    ]);
  }
  function renderSkills() {
    if (!skillBody) return;
    const prof = proficiencyBonusFor(t.badges);
    skillBody.replaceChildren(...Object.entries(SKILL_GROUPS).flatMap(([ability, skills]) => {
      const mod = abilityMod(effectiveScore(ability));
      return [
        el("tr", { class: "tr-skill-group" }, el("th", { colspan: "5", scope: "rowgroup" }, [ability, el("span", {}, fmtMod(mod))])),
        ...skills.map((skill) => {
          const total = () => (mod ?? 0) + (t.skillProficiencies[skill] ? prof : 0);
          const cls = (n) => `tr-bonus ${n > 0 ? "good" : n < 0 ? "bad" : ""}`;
          const bonus = el("span", { class: cls(total()) }, fmtMod(total()));
          const check = el("input", { type: "checkbox", class: "tr-check", "aria-label": `Proficient in ${skill}` });
          check.checked = !!t.skillProficiencies[skill];
          check.addEventListener("change", () => {
            t.skillProficiencies[skill] = check.checked;
            persist();
            bonus.textContent = fmtMod(total()); bonus.className = cls(total());
          });
          const result = el("span", { class: "tr-result", "aria-live": "polite" });
          const roll = el("button", { type: "button", class: "tr-roll small", "aria-label": `Roll ${skill}` });
          roll.innerHTML = `${DIE_ICON}<span>d20</span>`;
          roll.addEventListener("click", () => {
            const d20 = 1 + Math.floor(Math.random() * 20), b = total();
            result.replaceChildren(el("strong", {}, String(d20 + b)), ` ${d20} ${b >= 0 ? "+" : "−"} ${Math.abs(b)}`);
            result.classList.toggle("crit", d20 === 20); result.classList.toggle("fumble", d20 === 1);
          });
          return el("tr", {}, [el("th", { scope: "row" }, skill), el("td", {}, check), el("td", {}, bonus), el("td", {}, roll), el("td", {}, result)]);
        }),
      ];
    }));
  }

  drawIdent();
  drawBadges();
  paintPreview();
  renderSkills();
}
