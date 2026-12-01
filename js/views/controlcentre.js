import { combatantLabel, ownerName } from "../pokemon/battleLabels.js";
import { el, field, makeCombo } from "../ui/components.js";
import { calcAllStats, checkHit, d20Roll, BALL_TYPES } from "../pokemon/calc.js";
import { rollMove } from "../pokemon/moveResolution.js";
import { battleMoves } from "../core/data.js";
import { STATUS_OPTIONS } from "../pokemon/statusEffects.js";
import { newMon } from "../core/storage.js";
import {
  dmLogin, dmAction, checkDmToken, listTrainers, getMusicSlots, postBattleLog,
  getNpcs, getNpc, getWildList, getWildMon, getSfxFiles, getSfxBlobUrl, getDmInbox, getFullTurn,
} from "../core/network.js";
import { monIsLiveCombatant } from "../pokemon/battleGate.js";
import { renderFullTurn } from "./fullturn.js";
import { computeBattleDamage } from "../pokemon/battleMath.js";
import { makeTrainerSpritePicker } from "../ui/trainerSpritePicker.js";
import { npcToText, parseNpcText, parseTeamText } from "../pokemon/teamExport.js";
import { getViewState, setViewState } from "../core/viewState.js";
import { renderDmParty } from "./dmParty.js";
import { getRoster } from "../core/network.js";
import { renderDmOverview } from "./dmOverview.js";
import { refreshPullTabs } from "../ui/logDrawer.js";
import { makeSavedMonPicker } from "../ui/savedMonPicker.js";
import { goToPokemon, goToStatCalc } from "../core/navState.js";
import { learnableMoveNames } from "../pokemon/levelUp.js";
import { HEAL_ITEMS, STATUS_HEAL_ITEMS } from "../pokemon/battleItems.js";
import { tmMoveNames, tmName } from "../pokemon/bagItems.js";
import { sheetPlate, sheetSection } from "../ui/sheet.js";

import { ensureDmToken, NO_DM_TEXT } from "../systems/dnd5e/dmAccess.js";

// Only DMs get in: the owner, and members the owner has made DMs (Settings -> Members). No password; if this account
// isn't a DM here, the page says who can change that.
export async function renderControlCentre(container, state) {
  container.innerHTML = "";
  // laid out like the Trainer Sheet and My Team (js/ui/sheet.js, css/trainer.css): a plate with the page index, then the page
  const sheet = el("article", { class: "tr-sheet cc-sheet" });
  container.appendChild(sheet);
  const token = await ensureDmToken();
  if (!token) {
    sheet.append(sheetPlate({ kicker: "Dungeon Master", title: "Control Centre" }), sheetSection(0, "DMs only", el("p", { class: "tr-lede" }, NO_DM_TEXT)));
    refreshPullTabs();
    return;
  }
  renderMain(sheet, state, token);
}

// The Control Centre: a header with the table at a glance (who's online, the encounter, unread messages), one row of
// tabs, and the page below. Music and sound effects are the SOUND drawer on the right edge (with the PARTY one), so
// they're to hand on any page once the DM password is in.
function renderMain(container, state, token) {
  refreshPullTabs();   // the DM's own pull tabs appear now that the password is in

  // The page is an open board like the hub: a row of big options at the top (Overview first, then the four places
  // you act from), and the Overview itself is one large live board of everything (js/views/dmOverview.js).
  const tabs = {
    "Overview": (body) => renderDmOverview(body, state, token, { go: (v) => open(VIEW_TAB[v] || "Overview") }),
    "Battle Control": (body) => renderFullTurn(body, state, token),
    "Players": (body) => { body.replaceChildren(el("p", { class: "view-sub" }, "Every trainer online and their party: health, status, ability, held item, moves and bag. It keeps itself up to date.")); const host = el("div"); body.append(host); renderDmParty(host, state); },
    "NPC Library": (body) => renderNpcLibrary(body, state, token),
    "Wild Library": (body) => renderWildLibrary(body, state, token),
    "DM Tools": (body) => renderDmTools(body, state, token),
  };
  const VIEW_TAB = { battle: "Battle Control", players: "Players" };
  const SUB = { "Overview": "Everything at once", "Battle Control": "Run the encounter", "Players": "Every party in full", "NPC Library": "Trainers and gym leaders", "Wild Library": "Wild Pokémon", "DM Tools": "Messages, gifts, notes" };
  const legacy = { "Music Board": "Overview", "Sound Effects": "Overview" };
  const tabNames = Object.keys(tabs);
  const savedTab = legacy[getViewState("controlcentre:tab", "Overview")] || getViewState("controlcentre:tab", "Overview");
  const activeTabName = tabNames.includes(savedTab) ? savedTab : "Overview";

  // the pages as a numbered index on the plate; the open one is the section below
  const tabBtns = tabNames.map((name, i) => el("button", { type: "button", class: "cc-index-item" + (name === activeTabName ? " active" : ""), role: "tab", "aria-selected": String(name === activeTabName) }, [
    el("span", { class: "cc-index-num", "aria-hidden": "true" }, String(i + 1).padStart(2, "0")),
    el("span", { class: "cc-index-text" }, [el("strong", {}, name), el("span", {}, SUB[name])]),
  ]));
  container.appendChild(sheetPlate({ kicker: "Dungeon Master", title: "Control Centre", epithet: el("nav", { class: "cc-index", role: "tablist", "aria-label": "Control Centre pages" }, tabBtns) }));

  const body = el("div", { class: "cc-body" });
  const page = sheetSection(tabNames.indexOf(activeTabName), activeTabName, body);
  page.classList.add("cc-page");
  container.appendChild(page);
  const setPageTitle = (name) => { page.setTitle(name); page.querySelector(".tr-num").textContent = ["I", "II", "III", "IV", "V", "VI"][tabNames.indexOf(name)] || ""; };

  // moving between pages fades the new one in (and what loads a moment later fades in too); never on a refresh of the same page
  let swapTimer = 0;
  const swapIn = () => { body.classList.remove("cc-swap"); void body.offsetWidth; body.classList.add("cc-swap"); clearTimeout(swapTimer); swapTimer = setTimeout(() => body.classList.remove("cc-swap"), 1500); };
  function open(name) {
    tabBtns.forEach((b, i) => { const on = tabNames[i] === name; b.classList.toggle("active", on); b.setAttribute("aria-selected", String(on)); });
    setViewState("controlcentre:tab", name);
    setPageTitle(name);
    swapIn();
    tabs[name](body);
  }
  tabBtns.forEach((btn, i) => btn.addEventListener("click", () => open(tabNames[i])));
  swapIn();
  tabs[activeTabName](body);
}

// The SOUND drawer: the music board and the campaign's sound effects together (DM only; see logDrawer.js).
export function renderSoundDrawer(host, token) {
  const music = el("div"), sfx = el("div");
  host.replaceChildren(music, sfx);
  if (!token) { music.append(el("p", { class: "view-sub" }, "Only the campaign's DMs can use this.")); return; }
  renderMusicBoard(music, token);
  renderSoundEffects(sfx);
}

// ---------------- Shared: a single Pokémon's editable fields ----------------

// Same species/item/ability/move data sources as My Team (js/views/team.js)
// — an NPC or Wild library entry is the exact same "mon" shape a player's
// save uses, so it should pick from the exact same real lists, not free
// text, to stay linked to the same items/moves/abilities system everywhere
// else in the app.
function abilityChoicesFor(state, speciesName) {
  const p = state.pokemonByName.get(speciesName);
  if (!p) return [];
  return [p.ability1, p.ability2, p.hiddenAbility].filter(Boolean);
}

function monFieldsRow(mon, state, onRemove) {
  if (!mon.moves) mon.moves = ["", "", "", ""];
  const species = state.pokemonByName.get(mon.name);
  const abilitySelect = el("select", {}, [el("option", { value: "" }, "None"), ...abilityChoicesFor(state, mon.name).map((a) => el("option", { value: a }, a))]);
  abilitySelect.value = mon.ability || "";
  abilitySelect.addEventListener("input", () => { mon.ability = abilitySelect.value; });

  const speciesCombo = makeCombo({
    options: state.pokemon.map((p) => p.name), initial: mon.name, placeholder: "Species…",
    onSelect: (n) => {
      mon.name = n; mon.dex = state.pokemonByName.get(n)?.dex ?? null; mon.ability = "";
      if (typeof showMaxHp === "function") showMaxHp(true);
      const prev = abilitySelect.value;
      abilitySelect.innerHTML = "";
      abilitySelect.appendChild(el("option", { value: "" }, "None"));
      abilityChoicesFor(state, n).forEach((a) => abilitySelect.appendChild(el("option", { value: a }, a)));
      abilitySelect.value = [...abilitySelect.options].some((o) => o.value === prev) ? prev : "";
    },
  });
  const nicknameInput = el("input", { type: "text", value: mon.nickname || "", placeholder: "Nickname" });
  nicknameInput.addEventListener("input", () => { mon.nickname = nicknameInput.value; });
  const levelInput = el("input", { type: "number", min: "1", max: "100", value: String(mon.level || 5) });
  levelInput.addEventListener("input", () => { mon.level = Number(levelInput.value) || 1; showMaxHp(); });
  // Max HP shown right on the label — same "Current HP / Max HP" pattern as
  // My Team — so the DM can see at a glance how much health this NPC/Wild
  // Pokémon actually has instead of guessing from a bare number.
  const maxHpOf = () => { const sp = state.pokemonByName.get(mon.name); return sp ? calcAllStats(sp, Math.min(100, Math.max(1, Number(mon.level) || 1)), 15, 0, 1).hp : null; };
  const hpLabel = el("span", {}, "Current HP");
  const hpInput = el("input", { type: "number", min: "0", value: mon.currentHp ?? "" });
  // The label always shows the Pokémon's max HP once it has a species and a level, and the field fills itself with it when it is
  // empty or was sitting at the old max (so a full-health Pokémon follows its level; a number someone typed is kept, trimmed to the max).
  let lastMax = null;
  function showMaxHp(speciesChanged = false) {
    const max = maxHpOf();
    hpLabel.textContent = `Current HP${max !== null ? ` / ${max}` : ""}`;
    if (max === null) { lastMax = null; return; }
    const cur = mon.currentHp;
    if (speciesChanged || cur === null || cur === undefined || cur === "" || cur === lastMax || cur > max) { mon.currentHp = max; hpInput.value = String(max); }
    lastMax = max;
  }
  hpInput.addEventListener("input", () => { mon.currentHp = Number(hpInput.value) || 0; });
  if (mon.currentHp === undefined || mon.currentHp === null || mon.currentHp === "") mon.currentHp = null;
  showMaxHp();
  const itemCombo = makeCombo({ options: state.items.map((it) => it.name), initial: mon.item || "", placeholder: "Held item (optional)", onSelect: (n) => { mon.item = n; } });
  itemCombo.inputEl.addEventListener("input", () => { mon.item = itemCombo.inputEl.value; });
  const statusSelect = el("select", {}, STATUS_OPTIONS.map((s) => el("option", { value: s }, s)));
  statusSelect.value = mon.status || "None";
  statusSelect.addEventListener("input", () => { mon.status = statusSelect.value; });
  // Restricted to moves this species can actually know at its current level
  // (see learnableMoveNames) — same rule as My Team's move picker.
  const monMoveNames = learnableMoveNames(state, mon);
  const moveCombos = [0, 1, 2, 3].map((i) => {
    const combo = makeCombo({ options: monMoveNames, initial: mon.moves[i] || "", placeholder: `Move ${i + 1}`, onSelect: (n) => { mon.moves[i] = n; } });
    combo.inputEl.addEventListener("blur", () => { mon.moves[i] = combo.inputEl.value; });
    return combo;
  });

  const rows = [
    el("div", { class: "grid-3" }, [field("Species", speciesCombo), field("Nickname", nicknameInput), field("Level", levelInput)]),
    el("div", { class: "grid-3" }, [
      el("label", { class: "field" }, [hpLabel, hpInput]),
      field("Item", itemCombo),
      field("Ability", abilitySelect),
    ]),
    el("div", { class: "grid-2" }, [
      field("Status", statusSelect),
      el("div", {}, [
        species ? el("button", { class: "btn secondary", onclick: () => goToPokemon(mon.name) }, "View in Pokédex") : null,
        species ? el("button", { class: "btn secondary", onclick: () => goToStatCalc(mon.name, mon.level) }, "View in Stat Calculator") : null,
        onRemove ? el("button", { class: "btn secondary", onclick: onRemove }, "Remove") : null,
      ].filter(Boolean)),
    ]),
    el("div", { class: "grid-2" }, [field("Move 1", moveCombos[0]), field("Move 2", moveCombos[1])]),
    el("div", { class: "grid-2" }, [field("Move 3", moveCombos[2]), field("Move 4", moveCombos[3])]),
  ];
  return el("div", { class: "card", style: "margin-bottom:8px" }, rows);
}

// ---------------- DM Tools ----------------

function renderDmTools(body, state, token) {
  body.innerHTML = "";

  // --- Messages from players ---
  const inboxWrap = el("div");
  body.appendChild(el("div", { class: "card" }, [el("h4", {}, "Messages from Players"), inboxWrap]));
  async function refreshDmInbox() {
    const entries = await getDmInbox(token);
    inboxWrap.innerHTML = "";
    if (!entries.length) { inboxWrap.appendChild(el("p", { class: "view-sub" }, "No messages.")); return; }
    [...entries].reverse().forEach((m) => {
      const dismissBtn = el("button", { class: "btn secondary" }, "Dismiss");
      dismissBtn.addEventListener("click", async () => { await dmAction(token, "dmInboxClear", { ids: [m.id] }); refreshDmInbox(); });
      inboxWrap.appendChild(el("div", { class: "card", style: "margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:10px" }, [
        el("span", {}, [el("strong", {}, m.fromName || "A trainer"), `: ${m.text}`]),
        dismissBtn,
      ]));
    });
  }
  refreshDmInbox();

  // --- Force a move --- (two compact "pick a saved Pokémon" boxes instead
  // of a full Source/target selector, since all this needs is two Pokémon
  // and a move.)
  const moveNames = battleMoves(state).map((m) => m.name);
  const moveCombo = makeCombo({ options: moveNames, placeholder: "Pick a move…", onSelect: () => {} });
  const rollOut = el("div", { class: "formula-note" }, "");
  const aAttacksBtn = el("button", { class: "btn" }, "◀ Attacks");
  const bAttacksBtn = el("button", { class: "btn" }, "Attacks ▶");

  let forceMoveA = null, forceMoveB = null;
  const forcePickerA = makeSavedMonPicker({ title: "Pokémon A", defaultSource: "player", onPick: (mon, entry) => { forceMoveA = entry; } });
  const forcePickerB = makeSavedMonPicker({ title: "Pokémon B", defaultSource: "player", onPick: (mon, entry) => { forceMoveB = entry; } });

  function toServerTargetKind(sourceKind) {
    return sourceKind === "npc" || sourceKind === "wild" ? sourceKind : "online";
  }

  async function forceMove(atk, def) {
    const move = state.moves[state.moveByName.get(moveCombo.inputEl.value.trim())];
    if (!move || !atk?.mon || !def?.mon) { rollOut.textContent = "Pick a Pokémon on both sides and a move first."; return; }
    const atkSpecies = state.pokemonByName.get(atk.mon.name);
    const defSpecies = state.pokemonByName.get(def.mon.name);
    if (!atkSpecies || !defSpecies) { rollOut.textContent = "Species not recognized."; return; }
    const { d20, hit } = rollMove(move, { attackerStages: atk.mon.stages, defenderStages: def.mon.stages });
    if (!hit) {
      rollOut.textContent = `${combatantLabel(atk)} used ${move.name} — MISSED (d20 rolled ${d20}).`;
      await postBattleLog("Dungeon Master", rollOut.textContent);
      return;
    }
    // Same engine the Damage Calculator and Full Turn console use (see
    // js/pokemon/battleMath.js) — each combatant's own item/ability/status feeds
    // the same curated modifier pipeline, instead of a bare base-formula hit.
    const { result } = computeBattleDamage({
      state, move,
      attackerSpecies: atkSpecies, attackerLevel: Number(atk.mon.level) || 5, attackerAbility: atk.mon.ability,
      attackerItem: atk.mon.item, attackerStatus: atk.mon.status, attackerCurrentHp: atk.mon.currentHp,
      defenderSpecies: defSpecies, defenderLevel: Number(def.mon.level) || 5, defenderAbility: def.mon.ability,
      defenderItem: def.mon.item, defenderStatus: def.mon.status,
      defenderCurrentHp: def.mon.currentHp ?? null,
      attackerStages: atk.mon.stages, defenderStages: def.mon.stages,
      roll: d20,
    });
    const dmg = result.status ? 0 : result.damage;
    rollOut.textContent = result.status
      ? `${combatantLabel(atk)} used ${move.name} (status move — no direct damage).`
      : `${combatantLabel(atk)} used ${move.name} on ${combatantLabel(def)} for ${dmg} damage! (d20 ${d20}, ×${(d20 / 10).toFixed(1)})`
        + (result.special?.note ? ` (${result.special.note})` : "");
    if (dmg > 0) {
      await dmAction(token, "forceMove", {
        targetId: def.sourceId, targetKind: toServerTargetKind(def.sourceKind), monId: def.mon.id, damage: dmg,
        attackerName: `${combatantLabel(atk)}`,
        defenderName: `${combatantLabel(def)}`,
        moveName: move.name,
      });
    } else {
      await postBattleLog("Dungeon Master", rollOut.textContent);
    }
  }
  aAttacksBtn.addEventListener("click", () => forceMove(forceMoveB, forceMoveA));
  bAttacksBtn.addEventListener("click", () => forceMove(forceMoveA, forceMoveB));

  body.appendChild(el("div", { class: "card" }, [
    el("h4", {}, "Force a Move"),
    el("div", { class: "grid-2" }, [forcePickerA, forcePickerB]),
    field("Move", moveCombo),
    el("div", { class: "grid-3" }, [aAttacksBtn, el("span", { style: "text-align:center;align-self:center;color:var(--text-dim)" }, "A ↔ B"), bAttacksBtn]),
    rollOut,
  ]));

  // --- Give: levels or a Bag item ---
  // Auto-applied client-side via the same directive channel as setHp/
  // setStatus/personalNote above (js/core/directives.js) — no manual Accept
  // needed, lands next time that trainer's app polls (a few seconds if
  // they're online now). Only makes sense for a live trainer's own save —
  // an NPC/Wild Library entry has no client polling for directives, so
  // those are edited directly in their own Library tab instead.
  let giveLevelEntry = null;
  const givePicker = makeSavedMonPicker({
    title: "Give Levels To…", defaultSource: "player",
    onPick: (mon, entry) => { giveLevelEntry = entry; giveLevelInput.value = mon.level || 5; },
  });
  const giveLevelInput = el("input", { type: "number", min: "1", max: "100", value: "5" });
  const givePlusOneBtn = el("button", { class: "btn secondary" }, "▲ +1 Level");
  const giveSetLevelBtn = el("button", { class: "btn" }, "Give Levels");
  const giveLevelOut = el("div", { class: "formula-note" }, "");
  async function giveLevel(newLevel) {
    if (!giveLevelEntry?.mon) { giveLevelOut.textContent = "Pick a Pokémon first."; return; }
    if (giveLevelEntry.sourceKind !== "player" && giveLevelEntry.sourceKind !== "team") {
      giveLevelOut.textContent = "NPCs and Wild Pokémon can have their level edited directly in their Library entry instead.";
      return;
    }
    const level = Math.min(100, Math.max(1, Number(newLevel) || giveLevelEntry.mon.level || 1));
    await dmAction(token, "giveLevel", {
      targetId: giveLevelEntry.sourceId, monId: giveLevelEntry.mon.id, level,
      trainerName: ownerName(giveLevelEntry), monName: giveLevelEntry.mon.nickname || giveLevelEntry.mon.name,
    });
    giveLevelInput.value = level;
    // Levels can't land mid-fight (see js/pokemon/battleGate.js) — let the DM know
    // which case they're in instead of always saying the same thing.
    const ft = await getFullTurn();
    const midBattle = monIsLiveCombatant(ft, giveLevelEntry.sourceId, giveLevelEntry.mon.id);
    giveLevelOut.textContent = midBattle
      ? `Queued — ${combatantLabel(giveLevelEntry)} is mid-battle, so this'll apply once the encounter ends.`
      : `Queued — ${combatantLabel(giveLevelEntry)} will be Level ${level}.`;
  }
  givePlusOneBtn.addEventListener("click", () => giveLevel((Number(giveLevelInput.value) || giveLevelEntry?.mon.level || 1) + 1));
  giveSetLevelBtn.addEventListener("click", () => giveLevel(giveLevelInput.value));

  const giveItemTrainerSelect = el("select", {}, [el("option", { value: "" }, "Loading trainers…")]);
  async function refreshGiveItemTrainers() {
    const trainers = await listTrainers("");
    giveItemTrainerSelect.innerHTML = "";
    if (!trainers.length) { giveItemTrainerSelect.appendChild(el("option", { value: "" }, "No trainers online")); return; }
    trainers.forEach((t) => giveItemTrainerSelect.appendChild(el("option", { value: t.id }, t.name)));
  }
  refreshGiveItemTrainers();
  const refreshGiveItemBtn = el("button", { class: "btn secondary" }, "Refresh");
  refreshGiveItemBtn.addEventListener("click", refreshGiveItemTrainers);
  const giveItemAllNames = [
    ...BALL_TYPES, ...HEAL_ITEMS.map((h) => h.name), ...STATUS_HEAL_ITEMS.map((h) => h.name),
    ...state.items.map((it) => it.name), ...tmMoveNames(state).map((m) => tmName(m)),
  ];
  const giveItemCombo = makeCombo({ options: giveItemAllNames, placeholder: "Search items, or type anything else for a Key Item…" });
  const giveItemQty = el("input", { type: "number", min: "1", value: "1", style: "max-width:90px" });
  const giveItemBtn = el("button", { class: "btn" }, "Give Item");
  const giveItemOut = el("div", { class: "formula-note" }, "");
  giveItemBtn.addEventListener("click", async () => {
    const name = giveItemCombo.inputEl.value.trim();
    const qty = Math.max(1, Number(giveItemQty.value) || 1);
    const trainerId = giveItemTrainerSelect.value;
    const trainerName = giveItemTrainerSelect.selectedOptions[0]?.textContent || "A trainer";
    if (!name || !trainerId) { giveItemOut.textContent = "Pick a trainer and an item first."; return; }
    await dmAction(token, "giveItem", { targetId: trainerId, name, qty, trainerName });
    giveItemOut.textContent = `Queued — ${qty}× ${name} sent to ${trainerName}.`;
    giveItemCombo.setValue(""); giveItemQty.value = "1";
  });

  body.appendChild(el("div", { class: "grid-2" }, [
    el("div", { class: "card" }, [
      el("h4", {}, "Give: Levels"),
      givePicker,
      el("div", { class: "grid-3" }, [field("Level", giveLevelInput), givePlusOneBtn, giveSetLevelBtn]),
      giveLevelOut,
    ]),
    el("div", { class: "card" }, [
      el("h4", {}, "Give: Item"),
      el("div", { class: "grid-2" }, [field("Trainer", giveItemTrainerSelect), refreshGiveItemBtn]),
      el("div", { class: "grid-2" }, [field("Item", giveItemCombo), field("Qty", giveItemQty)]),
      giveItemBtn,
      giveItemOut,
    ]),
  ]));

  // --- Give: Egg. The player gets a Mystery Egg; only the server knows what's inside until they hatch it (js/pokemon/eggs.js).
  const eggTrainer = el("select", {}, [el("option", { value: "" }, "Loading trainers…")]);
  getRoster(token).then((rows) => {
    eggTrainer.replaceChildren(...((rows || []).length ? rows.map((t) => el("option", { value: t.id }, `${t.name}${t.online ? "" : " (offline)"}`)) : [el("option", { value: "" }, "Nobody in the campaign yet")]));
  });
  const eggSpecies = makeCombo({ options: state.pokemon.map((x) => x.name), placeholder: "Which Pokémon is inside? (only you will know)" });
  const eggBtn = el("button", { class: "btn" }, "Give Egg");
  const eggOut = el("div", { class: "formula-note" }, "");
  const eggList = el("div", { class: "cc-eggs" });
  async function drawEggs() {
    const res = await dmAction(token, "listEggs", {});
    const eggs = res?.eggs || [];
    eggList.replaceChildren(...(eggs.length ? eggs.slice(0, 12).map((e) => el("div", { class: "settings-page-row" }, [
      el("span", {}, `${e.species} → ${e.trainerName || "a trainer"}`),
      el("span", { class: "view-sub" }, e.hatched ? "Hatched" : "Still an egg"),
    ])) : [el("p", { class: "view-sub" }, "No eggs given yet.")]));
  }
  eggBtn.addEventListener("click", async () => {
    const species = eggSpecies.inputEl.value.trim();
    const targetId = eggTrainer.value;
    const trainerName = eggTrainer.selectedOptions[0]?.textContent.replace(/ \(offline\)$/, "") || "A trainer";
    if (!species || !targetId) { eggOut.textContent = "Pick a trainer and a Pokémon first."; return; }
    if (!state.pokemonByName.get(species)) { eggOut.textContent = `"${species}" isn't in the Pokédex.`; return; }
    const res = await dmAction(token, "giveEgg", { targetId, species, trainerName });
    eggOut.textContent = res?.ok ? `${trainerName} got a Mystery Egg. It hatches into ${species} at level 1 when they open it.` : (res?.error || "Couldn't give it.");
    eggSpecies.setValue("");
    drawEggs();
  });
  drawEggs();
  body.appendChild(el("div", { class: "card" }, [
    el("h4", {}, "Give: Egg"),
    el("p", { class: "view-sub" }, "A Mystery Egg goes in their bag as a Key Item. They can't see what's inside until it hatches, at level 1."),
    el("div", { class: "grid-2" }, [field("Trainer", eggTrainer), field("Pokémon inside", eggSpecies)]),
    eggBtn, eggOut, eggList,
  ]));

  // --- Personal note (any online trainer, not just Combatant A) + direct battle log post ---
  const noteRecipientSelect = el("select", {}, [el("option", { value: "" }, "Loading trainers…")]);
  async function refreshNoteRecipients() {
    const trainers = await listTrainers("");
    noteRecipientSelect.innerHTML = "";
    if (!trainers.length) { noteRecipientSelect.appendChild(el("option", { value: "" }, "No trainers online")); return; }
    trainers.forEach((t) => noteRecipientSelect.appendChild(el("option", { value: t.id }, t.name)));
  }
  refreshNoteRecipients();
  const refreshRecipientsBtn = el("button", { class: "btn secondary" }, "Refresh");
  refreshRecipientsBtn.addEventListener("click", refreshNoteRecipients);
  const noteText = el("input", { type: "text", placeholder: "e.g. You find a Rare Candy under a rock." });
  const noteBtn = el("button", { class: "btn secondary" }, "Send Note");
  noteBtn.addEventListener("click", async () => {
    if (!noteRecipientSelect.value || !noteText.value.trim()) return;
    await dmAction(token, "personalNote", { targetId: noteRecipientSelect.value, text: noteText.value.trim() });
    noteText.value = ""; noteBtn.textContent = "Sent ✓"; setTimeout(() => { noteBtn.textContent = "Send Note"; }, 1200);
  });

  const logText = el("input", { type: "text", placeholder: "Narrate something for everyone…" });
  const logBtn = el("button", { class: "btn secondary" }, "Post to Battle Log");
  logBtn.addEventListener("click", async () => {
    if (!logText.value.trim()) return;
    await postBattleLog("Dungeon Master", logText.value.trim());
    logText.value = "";
  });

  body.appendChild(el("div", { class: "grid-2" }, [
    el("div", { class: "card" }, [
      el("h4", {}, "Personal Note (private, goes to My Log)"),
      el("div", { class: "grid-2" }, [field("Recipient", noteRecipientSelect), refreshRecipientsBtn]),
      field("Note", noteText), noteBtn,
    ]),
    el("div", { class: "card" }, [el("h4", {}, "Battle Log (visible to everyone)"), field("Entry", logText), logBtn]),
  ]));
}

// ---------------- NPC Trainer Library ----------------

async function renderNpcLibrary(body, state, token) {
  body.innerHTML = "";
  body.appendChild(el("h4", {}, "NPC Trainer Library"));
  const addBtn = el("button", { class: "btn" }, "+ New NPC Trainer");
  body.appendChild(addBtn);
  const listWrap = el("div", { style: "margin-top:10px" });
  body.appendChild(listWrap);

  async function refresh() {
    const npcs = await getNpcs();
    listWrap.innerHTML = "";
    if (!npcs.length) { listWrap.appendChild(el("p", { class: "view-sub" }, "No NPCs saved yet.")); return; }
    for (const n of npcs) {
      const full = await getNpc(n.id);
      if (full) listWrap.appendChild(npcCard(n.id, full, state, token, refresh));
    }
  }
  addBtn.addEventListener("click", async () => { await dmAction(token, "npcSave", { npcId: null, name: "New NPC", team: { party: [] } }); refresh(); });
  refresh();
}

function npcCard(npcId, data, state, token, onChange) {
  const nameInput = el("input", { type: "text", value: data.name });
  let sprite = data.sprite || "";
  const spritePicker = makeTrainerSpritePicker({ initial: sprite, onSelect: (file) => { sprite = file; } });
  const party = data.team.party || [];
  const monsWrap = el("div");
  function renderMons() {
    monsWrap.innerHTML = "";
    party.forEach((mon, i) => monsWrap.appendChild(monFieldsRow(mon, state, () => { party.splice(i, 1); renderMons(); })));
  }
  renderMons();
  const addMonBtn = el("button", { class: "btn secondary" }, "+ Add Pokémon");
  addMonBtn.addEventListener("click", () => { party.push(newMon()); renderMons(); });
  const saveBtn = el("button", { class: "btn" }, "Save NPC");
  saveBtn.addEventListener("click", async () => {
    await dmAction(token, "npcSave", { npcId, name: nameInput.value, team: { party }, sprite });
    saveBtn.textContent = "Saved ✓"; setTimeout(() => { saveBtn.textContent = "Save NPC"; }, 1000);
  });
  const deleteBtn = el("button", { class: "btn secondary" }, "Delete NPC");
  deleteBtn.addEventListener("click", async () => {
    if (!confirm(`Delete NPC "${data.name}"? This can't be undone.`)) return;
    await dmAction(token, "npcDelete", { npcId });
    onChange();
  });

  // ---------------- Import / Export (same Showdown-style text as My Team) ----------------
  const exportBox = el("textarea", { rows: "6", spellcheck: "false", style: "width:100%;font-family:monospace;font-size:12px;resize:vertical;padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);" });
  const exportBtn = el("button", { class: "btn secondary" }, "Export to Box");
  const copyBtn = el("button", { class: "btn secondary" }, "Copy");
  const importMsg = el("span", { class: "view-sub" }, "");
  const importReplaceBtn = el("button", { class: "btn secondary" }, "Import (replace party)");
  const importAddBtn = el("button", { class: "btn secondary" }, "Import (add to party)");
  exportBtn.addEventListener("click", () => { exportBox.value = npcToText({ name: nameInput.value, team: { party } }); });
  copyBtn.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(exportBox.value); copyBtn.textContent = "Copied ✓"; }
    catch { exportBox.select(); copyBtn.textContent = "Select-all — copy manually"; }
    setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
  });
  function doNpcImport(replace) {
    const raw = exportBox.value.trim();
    const { name, party: mons, unrecognizedCount } = raw.startsWith("===") ? parseNpcText(state, raw) : { ...parseTeamText(state, raw), name: "" };
    if (!mons.length) { importMsg.textContent = "Nothing recognized in the box above."; return; }
    if (name) nameInput.value = name;
    if (replace) party.length = 0;
    party.push(...mons);
    renderMons();
    importMsg.textContent = `Imported ${mons.length}${unrecognizedCount ? ` (${unrecognizedCount} unrecognized species — check their names)` : ""}. Remember to Save NPC.`;
  }
  importReplaceBtn.addEventListener("click", () => doNpcImport(true));
  importAddBtn.addEventListener("click", () => doNpcImport(false));

  return el("div", { class: "card" }, [
    el("div", { class: "grid-3" }, [field("NPC Name", nameInput), saveBtn, deleteBtn]),
    field("Portrait", spritePicker),
    monsWrap,
    addMonBtn,
    el("h4", { style: "margin-top:14px" }, "Import / Export"),
    exportBox,
    el("div", { class: "grid-3" }, [exportBtn, copyBtn, importMsg]),
    el("div", { class: "grid-2" }, [importReplaceBtn, importAddBtn]),
  ]);
}

// ---------------- Wild Pokémon Library ----------------

async function renderWildLibrary(body, state, token) {
  body.innerHTML = "";
  body.appendChild(el("h4", {}, "Wild Pokémon Library"));
  const addBtn = el("button", { class: "btn" }, "+ New Wild Pokémon");
  body.appendChild(addBtn);
  const listWrap = el("div", { style: "margin-top:10px" });
  body.appendChild(listWrap);

  async function refresh() {
    const list = await getWildList();
    listWrap.innerHTML = "";
    if (!list.length) { listWrap.appendChild(el("p", { class: "view-sub" }, "No wild Pokémon saved yet.")); return; }
    for (const w of list) {
      const full = await getWildMon(w.id);
      if (full) listWrap.appendChild(wildCard(w.id, full, state, token, refresh));
    }
  }
  addBtn.addEventListener("click", async () => { await dmAction(token, "wildSave", { wildId: null, mon: newMon() }); refresh(); });
  refresh();
}

function wildCard(wildId, mon, state, token, onChange) {
  const row = monFieldsRow(mon, state, null);
  const saveBtn = el("button", { class: "btn" }, "Save");
  saveBtn.addEventListener("click", async () => {
    await dmAction(token, "wildSave", { wildId, mon });
    saveBtn.textContent = "Saved ✓"; setTimeout(() => { saveBtn.textContent = "Save"; }, 1000);
  });
  const deleteBtn = el("button", { class: "btn secondary" }, "Delete");
  deleteBtn.addEventListener("click", async () => {
    if (!confirm("Delete this wild Pokémon? This can't be undone.")) return;
    await dmAction(token, "wildDelete", { wildId });
    onChange();
  });
  return el("div", { class: "card" }, [row, el("div", { class: "grid-2" }, [saveBtn, deleteBtn])]);
}

// ---------------- Music Board ----------------

async function renderMusicBoard(body, token) {
  body.innerHTML = "";
  body.appendChild(el("h4", {}, "Music Board"));

  const grid = el("div", { class: "grid-3 sound-grid" });
  body.appendChild(grid);

  const slots = await getMusicSlots();
  slots.forEach((slot, i) => {
    const labelInput = el("input", { type: "text", value: slot.label, placeholder: `Slot ${i + 1}` });
    const urlInput = el("input", { type: "text", value: slot.url, placeholder: "YouTube URL" });
    const saveBtn = el("button", { class: "btn secondary" }, "Save");
    const playBtn = el("button", { class: "btn" }, "▶ Play");
    saveBtn.addEventListener("click", async () => {
      await dmAction(token, "musicSlot", { index: i, label: labelInput.value, url: urlInput.value });
      saveBtn.textContent = "Saved ✓"; setTimeout(() => { saveBtn.textContent = "Save"; }, 1000);
    });
    playBtn.addEventListener("click", () => { if (urlInput.value) window.open(urlInput.value, "_blank", "noopener"); });
    grid.appendChild(el("div", { class: "card" }, [
      labelInput, urlInput,
      el("div", { class: "grid-2", style: "margin-top:8px" }, [saveBtn, playBtn]),
    ]));
  });
}

// ---------------- Sound Effects ----------------

async function renderSoundEffects(body) {
  body.innerHTML = "";
  body.appendChild(el("h4", {}, "Sound Effects"));

  const refreshBtn = el("button", { class: "btn secondary" }, "Refresh List");
  body.appendChild(refreshBtn);
  const grid = el("div", { class: "grid-3 sound-grid", style: "margin-top:10px" });
  body.appendChild(grid);

  async function refresh() {
    const files = await getSfxFiles();
    grid.innerHTML = "";
    if (!files.length) {
      grid.appendChild(el("p", { class: "view-sub" }, "This campaign has no sound effects. The server owner can add .mp3 files for it."));
      return;
    }
    files.forEach((f) => {
      let audio = null; // fetched on first press, then reused
      const playBtn = el("button", { class: "btn" }, `▶ ${f.replace(/\.mp3$/i, "")}`);
      playBtn.addEventListener("click", async () => {
        if (!audio) {
          const url = await getSfxBlobUrl(f);
          if (!url) return;
          audio = new Audio(url);
        }
        audio.currentTime = 0;
        audio.play();
      });
      grid.appendChild(el("div", { class: "card" }, [playBtn]));
    });
  }
  refreshBtn.addEventListener("click", refresh);
  refresh();
}
