import { el, field, makeCombo, typePill, statBars } from "../ui/components.js";
import { calcAllStats } from "../pokemon/calc.js";
import { STATUS_OPTIONS } from "../pokemon/statusEffects.js";
import { loadSave, writeSave, newMon } from "../core/storage.js";
import { addLogEntry } from "../core/log.js";
import { spriteImg } from "../pokemon/sprites.js";
import { handleLevelUp, learnableMoveNames, canKnowMove } from "../pokemon/levelUp.js";
import { teamToText, parseTeamText } from "../pokemon/teamExport.js";
import { getViewState, setViewState } from "../core/viewState.js";
import { goToPokemon, goToStatCalc } from "../core/navState.js";
import { getFullTurn } from "../core/network.js";
import { monIsLiveCombatant } from "../pokemon/battleGate.js";
import { sheetPlate, sheetSection } from "../ui/sheet.js";
import { gendersFor, rollGender, ensureGender, GENDER_NAMES, GENDER_SYMBOL } from "../pokemon/gender.js";
import { friendshipOf, friendshipLabel, clampFriendship, FRIENDSHIP_MAX } from "../pokemon/friendship.js";

// Persistent party (max 6) + PC box, saved to this browser's localStorage.
// Nothing here is shared reference data like the rest of the app — it's
// your save file, so it only exists on this device/browser until you
// build the same team again elsewhere.

const MON_MIME = "application/x-pkdnd-team-mon";   // a Pokémon dragged within this page (also works by touch: js/mobile/touchDrag.js)

// "View in…": one button that opens a small menu of the places this Pokémon can be looked up
function viewInMenu(items) {
  const btn = el("button", { type: "button", class: "btn secondary mon-viewin", "aria-haspopup": "menu", "aria-expanded": "false" }, "View in…");
  const menu = el("div", { class: "mon-viewin-menu", role: "menu", hidden: "" }, items.map(([label, go]) => {
    const b = el("button", { type: "button", role: "menuitem" }, label);
    b.addEventListener("click", () => { close(); go(); });
    return b;
  }));
  const wrap = el("div", { class: "mon-viewin-wrap" }, [btn, menu]);
  const onDoc = (e) => { if (!wrap.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); btn.focus(); } };
  function close() { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); document.removeEventListener("pointerdown", onDoc, true); document.removeEventListener("keydown", onKey, true); }
  btn.addEventListener("click", () => {
    if (!menu.hidden) { close(); return; }
    menu.hidden = false; btn.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", onDoc, true); document.addEventListener("keydown", onKey, true);
    menu.querySelector("button")?.focus();
  });
  return wrap;
}

export function renderTeam(container, state) {
  container.innerHTML = "";
  // a reference-book page like the Trainer Sheet (js/ui/sheet.js, css/trainer.css): a plate, then numbered sections
  const sheet = el("article", { class: "tr-sheet team-sheet" });
  container.appendChild(sheet);

  let save = loadSave();
  const pokemonNames = state.pokemon.map((p) => p.name);
  // Which mon cards currently have their stat breakdown expanded — kept
  // in viewState so it survives both the re-render every edit triggers AND
  // navigating away and back to this page.
  const statsOpenIds = new Set(getViewState("team:statsOpen", []));
  function persistStatsOpen() { setViewState("team:statsOpen", [...statsOpenIds]); }
  // On phones each card is long, so its details (species, HP, moves...) start
  // hidden behind a per-Pokémon Show/Hide button; desktop always shows them.
  // Which cards have their edit box open (kept across re-renders and visits, like the stats above)
  const editOpenIds = new Set(getViewState("team:editOpen", []));

  const partySection = el("div", { class: "card-grid" });
  const pcSection = el("div", { class: "card-grid" });
  const partyFig = el("span", { class: "tr-figure-val" });
  const pcFig = el("span", { class: "tr-figure-val" });
  const levelFig = el("span", { class: "tr-figure-val" });
  const addParty = el("button", { type: "button", class: "btn", onclick: () => { if (save.party.length < 6) { save.party.push(newMon()); persist(); } } }, "Add to party");
  const addPc = el("button", { type: "button", class: "btn secondary", onclick: () => { save.pc.push(newMon()); persist(); } }, "Add to PC");
  sheet.append(sheetPlate({
    kicker: "Trainer",
    title: "My Team",
    figures: [["Party", partyFig], ["PC", pcFig], ["Avg level", levelFig]],
    tools: [addParty, addPc],
  }));
  const partySec = sheetSection(0, "Active party", partySection);
  const pcSec = sheetSection(1, "PC box", pcSection);
  sheet.append(partySec, pcSec);

  // ---------------- Import / Export (Pokémon Showdown-style text) ----------------
  const exportBox = el("textarea", { rows: "8", spellcheck: "false", style: "width:100%;font-family:monospace;font-size:12.5px;resize:vertical;padding:8px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);" });
  const exportBtn = el("button", { class: "btn secondary" }, "Export Party to Box Below");
  const copyBtn = el("button", { class: "btn secondary" }, "Copy");
  const importMsg = el("span", { class: "view-sub" }, "");
  const importReplaceBtn = el("button", { class: "btn" }, "Import (replace party)");
  const importAddBtn = el("button", { class: "btn secondary" }, "Import (add to party)");

  exportBtn.addEventListener("click", () => { exportBox.value = teamToText(save.party); });
  copyBtn.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(exportBox.value); copyBtn.textContent = "Copied ✓"; }
    catch { exportBox.select(); copyBtn.textContent = "Select-all — copy manually"; }
    setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
  });
  function doImport(replace) {
    const { mons, unrecognizedCount } = parseTeamText(state, exportBox.value);
    if (!mons.length) { importMsg.textContent = "Nothing recognized in the box above."; return; }
    const room = 6 - (replace ? 0 : save.party.length);
    const toAdd = mons.slice(0, Math.max(0, room));
    if (replace) save.party = toAdd;
    else save.party.push(...toAdd);
    addLogEntry(`Imported ${toAdd.length} Pokémon${replace ? " (replaced party)" : ""}.`);
    importMsg.textContent = `Imported ${toAdd.length} of ${mons.length}${mons.length > toAdd.length ? " (party is full — rest left out)" : ""}${unrecognizedCount ? `. ${unrecognizedCount} weren't recognized species — check their names.` : "."}`;
    persist();
  }
  importReplaceBtn.addEventListener("click", () => {
    if (!confirm("Replace your whole active party with what's in the box? PC box is untouched.")) return;
    doImport(true);
  });
  importAddBtn.addEventListener("click", () => doImport(false));

  exportBox.removeAttribute("style");
  exportBox.className = "team-export";
  exportBtn.textContent = "Export party";
  importReplaceBtn.textContent = "Import, replacing the party";
  importAddBtn.textContent = "Import, adding to the party";
  sheet.append(sheetSection(2, "Import and export",
    el("p", { class: "tr-lede" }, "Showdown-style team text."),
    exportBox,
    el("div", { class: "team-io-row" }, [exportBtn, copyBtn, importReplaceBtn, importAddBtn]),
    importMsg,
  ));

  function persist() {
    writeSave(save);
    render();
  }

  function abilityChoicesFor(speciesName) {
    const p = state.pokemonByName.get(speciesName);
    if (!p) return [];
    return [p.ability1, p.ability2, p.hiddenAbility].filter(Boolean);
  }

  function monCard(mon, list, index, isParty) {
    const species = state.pokemonByName.get(mon.name);
    if (ensureGender(mon)) writeSave(save);   // a Pokémon from before genders gets one rolled
    const level = Math.min(100, Math.max(1, Number(mon.level) || 1));
    const maxHp = species ? calcAllStats(species, level, 15, 0, 1).hp : null;
    if (mon.currentHp === null && maxHp !== null) mon.currentHp = maxHp;

    const speciesCombo = makeCombo({
      options: pokemonNames, initial: mon.name, placeholder: "Pick a species…",
      onSelect: (n) => {
        mon.name = n; mon.dex = state.pokemonByName.get(n)?.dex ?? null; mon.ability = ""; mon.currentHp = null;
        mon.gender = rollGender(n);   // a new species rolls a new gender (change it in the Gender box)
        addLogEntry(`${mon.nickname || n} joined your ${isParty ? "party" : "PC box"} as a ${n}.`);
        persist();
      },
    });
    const nicknameInput = el("input", { type: "text", value: mon.nickname, placeholder: "Nickname (optional)" });
    nicknameInput.addEventListener("input", () => { mon.nickname = nicknameInput.value; writeSave(save); });
    const hpLabel = el("span", {}, `Current HP${maxHp !== null ? ` / ${maxHp}` : ""}`);
    const hpInput = el("input", { type: "number", min: "0", value: mon.currentHp ?? "" });
    let hpBeforeEdit = mon.currentHp;
    hpInput.addEventListener("focus", () => { hpBeforeEdit = mon.currentHp; });
    hpInput.addEventListener("input", () => { mon.currentHp = Number(hpInput.value) || 0; writeSave(save); });
    hpInput.addEventListener("blur", () => {
      if (mon.currentHp !== hpBeforeEdit) addLogEntry(`${mon.nickname || mon.name}'s HP: ${hpBeforeEdit} → ${mon.currentHp}.`);
    });
    const levelInput = el("input", { type: "number", min: "1", max: "100", value: String(mon.level) });
    let levelBeforeEdit = mon.level;
    levelInput.addEventListener("focus", () => { levelBeforeEdit = mon.level; });
    levelInput.addEventListener("blur", async () => {
      if (mon.level === levelBeforeEdit) return;
      if (mon.level > levelBeforeEdit) {
        const target = mon.level;
        const ft = await getFullTurn();
        if (monIsLiveCombatant(ft, save.networkId, mon.id)) {
          // Can't land mid-battle — revert the visible level and hold the
          // target on the mon itself; app.js's directive poll (running
          // regardless of which page is open) applies it automatically
          // once the fight's over.
          mon.level = levelBeforeEdit;
          mon.queuedLevel = target;
          addLogEntry(`${mon.nickname || mon.name}'s level-up to ${target} can't land mid-battle — queued until the encounter ends.`);
          writeSave(save);
          render();
          return;
        }
        addLogEntry(`${mon.nickname || mon.name} is now Level ${mon.level} (was ${levelBeforeEdit}).`);
        await handleLevelUp(state, mon, levelBeforeEdit, mon.level);
        writeSave(save);
        render();
        return;
      }
      addLogEntry(`${mon.nickname || mon.name} is now Level ${mon.level} (was ${levelBeforeEdit}).`);
    });
    // Avoid a full card rebuild (and losing focus) on every keystroke —
    // just recompute Max HP and update the label + HP field in place.
    levelInput.addEventListener("input", () => {
      mon.level = Number(levelInput.value) || 1;
      writeSave(save);
      const sp = state.pokemonByName.get(mon.name);
      if (!sp) return;
      const newMax = calcAllStats(sp, Math.min(100, Math.max(1, mon.level)), 15, 0, 1).hp;
      hpLabel.textContent = `Current HP / ${newMax}`;
      if (mon.currentHp === null || mon.currentHp > newMax) { mon.currentHp = newMax; hpInput.value = newMax; writeSave(save); }
    });
    const itemCombo = makeCombo({ options: state.items.map((it) => it.name), initial: mon.item, placeholder: "Held item (optional)", onSelect: (n) => { mon.item = n; writeSave(save); } });
    itemCombo.inputEl.addEventListener("input", () => { mon.item = itemCombo.inputEl.value; writeSave(save); });
    const abilitySelect = el("select", {}, [el("option", { value: "" }, "None"), ...abilityChoicesFor(mon.name).map((a) => el("option", { value: a }, a))]);
    abilitySelect.value = mon.ability || "";
    abilitySelect.addEventListener("input", () => { mon.ability = abilitySelect.value; writeSave(save); });
    const genderOptions = gendersFor(mon.name);
    const genderSelect = el("select", { "aria-label": "Gender" }, genderOptions.map((g) => el("option", { value: g }, `${GENDER_SYMBOL[g] ? GENDER_SYMBOL[g] + " " : ""}${GENDER_NAMES[g]}`)));
    genderSelect.value = genderOptions.includes(mon.gender || "") ? (mon.gender || "") : genderOptions[0];
    if ((mon.gender || "") !== genderSelect.value) mon.gender = genderSelect.value;
    genderSelect.disabled = genderOptions.length === 1;
    genderSelect.addEventListener("input", () => { mon.gender = genderSelect.value; writeSave(save); persist(); });
    const friendInput = el("input", { type: "number", min: "0", max: String(FRIENDSHIP_MAX), value: String(friendshipOf(mon)), "aria-label": "Friendship" });
    friendInput.addEventListener("change", () => { mon.friendship = clampFriendship(friendInput.value || 0); writeSave(save); persist(); });
    const statusSelect = el("select", {}, STATUS_OPTIONS.map((s) => el("option", { value: s }, s)));
    statusSelect.value = mon.status || "None";
    statusSelect.addEventListener("input", () => { mon.status = statusSelect.value; writeSave(save); });

    // Restricted to moves this species can actually know at its current
    // level (level-up moves gated by level, TM/Egg/Tutor moves always
    // available) rather than the entire move list — see learnableMoveNames.
    const monMoveNames = learnableMoveNames(state, mon);
    if (!Array.isArray(mon.moves)) mon.moves = ["", "", "", ""];   // an older or imported save without a move list
    const moveCombos = mon.moves.map((mv, i) => {
      const combo = makeCombo({ options: monMoveNames, initial: mv, placeholder: `Move ${i + 1}`, onSelect: (n) => { mon.moves[i] = n; writeSave(save); flag(); } });
      // only moves it can know: level-up moves up to its level, and egg moves (see learnableMoveNames)
      const flag = () => {
        const bad = mon.moves[i] && !canKnowMove(state, mon, mon.moves[i]);
        combo.inputEl.classList.toggle("move-invalid", !!bad);
        combo.inputEl.title = bad ? `${mon.name} can't know ${mon.moves[i]} at level ${mon.level}: only level-up moves up to its level, or egg moves.` : "";
      };
      combo.inputEl.addEventListener("blur", () => {
        const v = combo.inputEl.value.trim();
        if (v && !monMoveNames.includes(v)) {
          combo.setValue(mon.moves[i] || "");
          combo.inputEl.title = `${mon.name || "This Pokémon"} can't learn ${v} at level ${mon.level}. Pick from the list: level-up moves up to its level, or egg moves.`;
          combo.inputEl.classList.add("move-rejected");
          setTimeout(() => combo.inputEl.classList.remove("move-rejected"), 900);
          return;
        }
        mon.moves[i] = v; writeSave(save); flag();
      });
      flag();
      return combo;
    });

    // ---- the row: everything you glance at, on one line, so a whole party fits on screen. Edit opens the fields below;
    // the handle drags it into a new place (or onto the other list), or moves it with the arrow keys.
    const name = mon.nickname || mon.name || "New Pokémon";
    const hp = maxHp !== null ? Math.max(0, Math.min(maxHp, Number(mon.currentHp) || 0)) : null;
    const hpPct = hp !== null && maxHp ? Math.round((hp / maxHp) * 100) : 0;
    const handle = el("button", { type: "button", class: "mon-handle", "aria-label": `Move ${name} (drag, or use the arrow keys)`, title: "Drag to reorder" });
    handle.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>`;
    handle.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      if (!d) return;
      e.preventDefault();
      const to = index + d;
      if (to < 0 || to >= list.length) return;
      list.splice(to, 0, list.splice(index, 1)[0]);
      refocus = mon.id;
      persist();
    });

    const editing = editOpenIds.has(mon.id);
    const editBtn = el("button", { type: "button", class: `btn secondary mon-edit${editing ? " on" : ""}`, "aria-expanded": String(editing) }, editing ? "Collapse" : "Expand");
    editBtn.addEventListener("click", () => {
      if (editing) editOpenIds.delete(mon.id); else { editOpenIds.add(mon.id); justOpened = mon.id; }
      setViewState("team:editOpen", [...editOpenIds]);
      // closing: the box folds away first (opening animates in as it's drawn: .just-opened)
      const details = card.querySelector(".mon-details");
      if (editing && details && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        details.classList.add("closing");
        card.classList.add("collapsing");
        setTimeout(render, 160);
      } else render();
    });

    const viewIn = species ? viewInMenu([
      ["Pokédex", () => goToPokemon(mon.name)],
      ["Stat calculator", () => goToStatCalc(mon.name, mon.level)],
    ]) : null;

    const row = el("div", { class: "mon-row", draggable: "true" }, [
      handle,
      species ? spriteImg(species.dex, { back: false, alt: "", className: "mon-row-sprite" }) : el("span", { class: "mon-row-sprite empty", "aria-hidden": "true" }),
      el("div", { class: "mon-row-name" }, [
        el("span", { class: "name" }, name),
        el("span", { class: `mon-row-gender g-${(mon.gender || "n").toLowerCase()}`, title: `${GENDER_NAMES[mon.gender || ""]} · friendship ${friendshipOf(mon)}/${FRIENDSHIP_MAX} (${friendshipLabel(friendshipOf(mon))})` }, mon.name ? (GENDER_SYMBOL[mon.gender || ""] || "–") : ""),
        species ? el("span", { class: "mon-row-types" }, [typePill(species.type1), species.type2 ? typePill(species.type2) : null].filter(Boolean)) : null,
      ].filter(Boolean)),
      el("span", { class: "mon-row-level" }, [el("small", {}, "Lv"), String(level)]),
      el("div", { class: "mon-row-hp", title: hp !== null ? `${hp} / ${maxHp} HP` : "" }, hp !== null ? [
        el("div", { class: "mon-hpbar", role: "meter", "aria-valuemin": "0", "aria-valuemax": String(maxHp), "aria-valuenow": String(hp), "aria-label": `${name} HP` }, [
          el("span", { class: `mon-hpfill ${hpPct > 50 ? "ok" : hpPct > 20 ? "low" : "crit"}`, style: `width:${hpPct}%` }),
        ]),
        el("span", { class: "mon-hptext" }, `${hp}/${maxHp}`),
      ] : []),
      mon.status && mon.status !== "None" ? el("span", { class: "mon-row-status" }, mon.status) : el("span"),
      el("div", { class: "mon-row-actions" }, [viewIn, editBtn].filter(Boolean)),
    ]);
    row.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData(MON_MIME, JSON.stringify({ from: isParty ? "party" : "pc", index }));
      e.dataTransfer.effectAllowed = "move";
      requestAnimationFrame(() => card.classList.add("lifted"));
    });
    row.addEventListener("dragend", () => { card.classList.remove("lifted"); clearDropMarks(); });

    // All-in-one stat check: same formula/assumptions as the Stat Calculator (IV 15, EV 0, neutral nature)
    const statsOpen = statsOpenIds.has(mon.id);
    const statsToggle = el("button", { class: "btn secondary" }, statsOpen ? "Hide stats" : "Show stats");
    statsToggle.addEventListener("click", () => {
      if (statsOpen) statsOpenIds.delete(mon.id); else statsOpenIds.add(mon.id);
      persistStatsOpen();
      render();
    });
    const statsBlock = species && statsOpen
      ? el("div", { class: "team-stats-block" }, [
          statBars(calcAllStats(species, level, 15, 0, 1)),
          el("p", { class: "formula-note" }, `At Level ${level}, IV 15 / EV 0 / neutral nature — same assumption as the Stat Calculator. Base Stat Total ${species.total}.`),
        ])
      : null;
    const moveBtn = isParty
      ? el("button", { class: "btn secondary", onclick: () => { addLogEntry(`${mon.nickname || mon.name} moved to the PC.`); save.party.splice(index, 1); save.pc.push(mon); persist(); } }, "Send to PC")
      : (save.party.length < 6
        ? el("button", { class: "btn secondary", onclick: () => { addLogEntry(`${mon.nickname || mon.name} joined the party.`); save.pc.splice(index, 1); save.party.push(mon); persist(); } }, "Add to party")
        : null);
    const removeBtn = el("button", { class: "btn secondary mon-remove", onclick: () => { addLogEntry(`Removed ${mon.nickname || mon.name || "a Pokémon"}.`); list.splice(index, 1); editOpenIds.delete(mon.id); persist(); } }, "Remove");

    const card = el("div", { class: `card mon-card${editing ? " editing" : ""}${editing && justOpened === mon.id ? " just-opened" : ""}`, "data-mon-id": mon.id }, [
      row,
      editing ? el("div", { class: "mon-details" }, [
        el("div", { class: "grid-3" }, [field("Species", speciesCombo), field("Nickname", nicknameInput), field("Level", levelInput)]),
        mon.queuedLevel != null ? el("p", { class: "formula-note" }, `Queued: will reach Level ${mon.queuedLevel} once the current battle ends.`) : null,
        el("div", { class: "grid-3" }, [
          el("label", { class: "field" }, [hpLabel, hpInput]),
          field("Ability", abilitySelect),
          field("Status", statusSelect),
        ]),
        el("div", { class: "grid-2" }, [
          field("Gender", genderSelect),
          el("label", { class: "field" }, [el("span", {}, `Friendship / ${FRIENDSHIP_MAX} (${friendshipLabel(friendshipOf(mon))})`), friendInput]),
        ]),
        el("p", { class: "formula-note" }, `Friendship rises when it fights in a battle (+1) and when it levels up (+3 a level). It falls by 10 when it is traded to you, and by 2 each battle once it has sat in the box for 5 battles in a row.`),
        field("Held Item", itemCombo),
        el("div", { class: "grid-2" }, [field("Move 1", moveCombos[0]), field("Move 2", moveCombos[1])]),
        el("div", { class: "grid-2" }, [field("Move 3", moveCombos[2]), field("Move 4", moveCombos[3])]),
        statsBlock,
        el("div", { class: "mon-edit-foot" }, [species ? statsToggle : null, moveBtn, removeBtn].filter(Boolean)),
      ].filter(Boolean)) : null,
    ].filter(Boolean));
    dropTarget(card, isParty ? "party" : "pc", () => index);
    return card;
  }

  // ---- drag to reorder: drop on a card to go before or after it (by which half you're over), or on a list to go last
  let refocus = null;
  let justOpened = null;   // the card whose Expand was just pressed: only it animates open, never a plain re-render
  const clearDropMarks = () => sheet.querySelectorAll(".drop-before, .drop-after, .drop-end").forEach((n) => n.classList.remove("drop-before", "drop-after", "drop-end"));
  function moveMon(from, fromIndex, to, toIndex) {
    const src = from === "party" ? save.party : save.pc, dst = to === "party" ? save.party : save.pc;
    if (from !== to && to === "party" && save.party.length >= 6) return;   // the party holds six
    const [mon] = src.splice(fromIndex, 1);
    if (!mon) return;
    if (from === to && fromIndex < toIndex) toIndex--;   // its own old place has closed up
    dst.splice(Math.max(0, Math.min(dst.length, toIndex)), 0, mon);
    if (from !== to) addLogEntry(`${mon.nickname || mon.name} ${to === "party" ? "joined the party" : "moved to the PC"}.`);
    persist();
  }
  function readDrag(e) { try { return JSON.parse(e.dataTransfer.getData(MON_MIME)); } catch { return null; } }
  function dropTarget(node, listName, indexOf) {
    const isCard = !!indexOf;
    node.addEventListener("dragover", (e) => {
      if (!e.dataTransfer.types.includes(MON_MIME)) return;
      e.preventDefault();
      if (isCard) e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      clearDropMarks();
      if (!isCard) { node.classList.add("drop-end"); return; }
      const r = node.getBoundingClientRect();
      node.classList.add(e.clientY < r.top + r.height / 2 ? "drop-before" : "drop-after");
    });
    node.addEventListener("dragleave", (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove("drop-before", "drop-after", "drop-end"); });
    node.addEventListener("drop", (e) => {
      const d = readDrag(e);
      if (!d) return;
      e.preventDefault();
      if (isCard) e.stopPropagation();
      const after = node.classList.contains("drop-after");
      clearDropMarks();
      const target = listName === "party" ? save.party : save.pc;
      moveMon(d.from, d.index, listName, isCard ? indexOf() + (after ? 1 : 0) : target.length);
    });
  }
  dropTarget(partySection, "party");
  dropTarget(pcSection, "pc");

  function render() {
    partyFig.textContent = `${save.party.length}/6`;
    pcFig.textContent = String(save.pc.length);
    const lv = save.party.map((m) => Number(m.level) || 0).filter(Boolean);
    levelFig.textContent = lv.length ? String(Math.round(lv.reduce((a, b) => a + b, 0) / lv.length)) : "—";
    addParty.disabled = save.party.length >= 6;
    partySection.innerHTML = "";
    if (!save.party.length) partySection.appendChild(el("p", { class: "view-sub" }, "No Pokémon in your party yet."));
    save.party.forEach((mon, i) => partySection.appendChild(monCard(mon, save.party, i, true)));

    pcSection.innerHTML = "";
    if (!save.pc.length) pcSection.appendChild(el("p", { class: "view-sub" }, "PC box is empty."));
    save.pc.forEach((mon, i) => pcSection.appendChild(monCard(mon, save.pc, i, false)));
    justOpened = null;
    if (refocus) { sheet.querySelector(`[data-mon-id="${CSS.escape(refocus)}"] .mon-handle`)?.focus(); refocus = null; }
  }

  render();
}
