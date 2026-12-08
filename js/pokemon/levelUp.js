// Checks a species' level-up learnset (data/movesets.json, same table the
// Pokédex's "Moves Known" tab already reads) for anything newly learnable
// between two levels, and walks the trainer through swapping it into one of
// the mon's 4 move slots — used by My Team's level field and the floating
// Quick Console's "Level Up" tab, so leveling up anywhere in the app offers
// the same move-swap prompt a real level-up would.

import { el } from "../ui/components.js";
import { DEFAULT_GAME, battleMoves } from "../core/data.js";
import { calcAllStats } from "./calc.js";
import { friendshipForLevels } from "./friendship.js";
import { playLevelUpFx } from "../fx/levelUpFx.js";

// Moves learned strictly above fromLevel, up to and including toLevel,
// de-duplicated (a move can appear at the same level across regional
// variants) and sorted by level. Falls back to "any game" if the default
// game's learnset has nothing in range, same convention as moves.js/
// pokedex.js.
export function movesLearnedBetween(state, dex, fromLevel, toLevel) {
  if (toLevel <= fromLevel) return [];
  const raw = (state.movesetsByDex.get(dex) || []).filter((r) => r.method === "L" && r.level > fromLevel && r.level <= toLevel);
  const rows = raw.filter((r) => r.game === DEFAULT_GAME);
  const useRows = rows.length ? rows : raw;
  const seen = new Map();
  for (const r of useRows) {
    if (!seen.has(r.moveIdx) || seen.get(r.moveIdx).level > r.level) seen.set(r.moveIdx, r);
  }
  return [...seen.values()]
    .map((r) => ({ level: r.level, move: state.moves[r.moveIdx] }))
    .filter((r) => r.move && !r.move.stub)
    .sort((a, b) => a.level - b.level);
}

// Move names selectable for a mon's move slots — its level-up learnset up
// to its current level, plus TM/Egg/Tutor moves (those aren't level-gated,
// so they're always fair game once the species can learn them at all).
// Used by My Team and the NPC/Wild Library editors so the move picker
// doesn't offer, say, a level-40 move on a level-5 Pokémon. Falls back to
// the full curated move list for an unrecognized species or a species with
// no moveset data at all, rather than leaving the picker empty.
// Is this move one this Pokémon could know at its level? (Unknown species: anything goes, there's nothing to check.)
export function canKnowMove(state, mon, moveName) {
  if (!moveName) return true;
  if (!state.pokemonByName.get(mon.name)) return true;
  return learnableMoveNames(state, mon).includes(moveName);
}

// The moves a Pokémon knows when it first appears at a level: its four most recent level-up moves.
export function startingMoves(state, name, level = 1) {
  const species = state.pokemonByName.get(name);
  if (!species) return [];
  const best = new Map();
  for (const r of state.movesetsByDex.get(species.dex) || []) {
    if (r.method !== "L" || r.level > level) continue;
    const m = state.moves[r.moveIdx];
    if (m && !m.stub && (!best.has(m.name) || best.get(m.name) < r.level)) best.set(m.name, r.level);
  }
  return [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n]) => n);
}

export function learnableMoveNames(state, mon) {
  const species = state.pokemonByName.get(mon.name);
  const fallback = () => battleMoves(state).map((m) => m.name);
  if (!species) return fallback();
  const level = Math.min(100, Math.max(1, Number(mon.level) || 1));
  const rows = state.movesetsByDex.get(species.dex) || [];
  // the house rule: a Pokémon can only know moves it learns by levelling up (at or below its level) or egg moves
  const eligible = rows.filter((r) => (r.method === "L" && r.level <= level) || r.method === "E");
  const seen = new Set();
  const names = [];
  for (const r of eligible) {
    const move = state.moves[r.moveIdx];
    if (!move || move.stub || seen.has(move.name)) continue;
    seen.add(move.name);
    names.push(move.name);
  }
  return names.length ? names.sort() : fallback();
}

// One move, described: type, kind, power, accuracy, PP and what it does (for the learn-a-move prompt).
function moveCard(state, name, { isNew = false } = {}) {
  const m = name ? state.moves[state.moveByName.get(name)] : null;
  if (!name) return el("div", { class: "lv-move empty" }, [el("strong", {}, "Empty slot")]);
  if (!m) return el("div", { class: "lv-move" }, [el("strong", {}, name)]);
  const facts = [m.type, m.category, m.power ? `Power ${m.power}` : "", m.accuracy ? `Accuracy ${m.accuracy}` : "Never misses", m.pp ? `${m.pp} PP` : ""].filter(Boolean).join(" · ");
  return el("div", { class: `lv-move${isNew ? " new" : ""}` }, [
    el("div", { class: "lv-move-head" }, [el("strong", {}, m.name), el("span", { class: `type-pill type-${String(m.type || "").toLowerCase()}` }, m.type || "")]),
    el("span", { class: "lv-move-facts" }, facts),
    m.effect ? el("p", { class: "lv-move-effect" }, m.effect) : null,
  ].filter(Boolean));
}

// Shows a modal: the new move in full, then the four it knows (each described too) as the choices to replace, or skip.
// Resolves with the slot picked (0-3) or null.
function promptOneMove(state, monLabel, moveName, currentMoves) {
  return new Promise((resolve) => {
    const overlay = el("div", { class: "modal-overlay" });
    const done = (v) => { overlay.remove(); resolve(v); };
    const slotBtns = [0, 1, 2, 3].map((i) => {
      const btn = el("button", { type: "button", class: "lv-slot", "aria-label": currentMoves[i] ? `Forget ${currentMoves[i]}` : `Learn it in empty slot ${i + 1}` }, [
        el("span", { class: "lv-slot-tag" }, currentMoves[i] ? "Forget this" : "Use this slot"), moveCard(state, currentMoves[i]),
      ]);
      btn.addEventListener("click", () => done(i));
      return btn;
    });
    const skipBtn = el("button", { class: "btn secondary" }, `Don't learn ${moveName}`);
    skipBtn.addEventListener("click", () => done(null));
    overlay.appendChild(el("div", { class: "modal-box lv-learn", role: "dialog", "aria-modal": "true", "aria-label": `${monLabel} can learn ${moveName}` }, [
      el("h4", {}, `${monLabel} wants to learn ${moveName}!`),
      moveCard(state, moveName, { isNew: true }),
      el("p", { class: "view-sub" }, currentMoves.every(Boolean) ? "It already knows four moves. Pick one to forget, or skip it." : "Pick a slot to learn it in, or skip it."),
      el("div", { class: "lv-slots" }, slotBtns),
      skipBtn,
    ]));
    document.body.appendChild(overlay);
    skipBtn.focus();
  });
}

// Levelling up heals a Pokémon by the max HP it gains (as in the games), then walks through every move learned between
// fromLevel and toLevel (in level order), prompting for each in turn, mutating mon.moves in place. Caller is responsible
// for persisting afterward. Safe to call with no moves learned (resolves immediately, no modal shown).
export async function handleLevelUp(state, mon, fromLevel, toLevel) {
  if (!mon.moves) mon.moves = ["", "", "", ""];
  const species = state.pokemonByName.get(mon.name);
  if (!species) return;
  if (toLevel > fromLevel) {
    friendshipForLevels(mon, fromLevel, toLevel);   // levelling up makes friends
    playLevelUpFx({ dex: species.dex, name: mon.nickname || mon.name, from: fromLevel, toLevel });
    const clamp = (l) => Math.min(100, Math.max(1, Number(l) || 1));
    const gained = calcAllStats(species, clamp(toLevel), 15, 0, 1).hp - calcAllStats(species, clamp(fromLevel), 15, 0, 1).hp;
    const max = calcAllStats(species, clamp(toLevel), 15, 0, 1).hp;
    if (mon.currentHp !== null && mon.currentHp !== undefined && mon.currentHp > 0 && gained > 0) mon.currentHp = Math.min(max, mon.currentHp + gained);
  }
  const learned = movesLearnedBetween(state, species.dex, fromLevel, toLevel);
  const label = mon.nickname || mon.name;
  for (const { move } of learned) {
    if (mon.moves.includes(move.name)) continue; // already knows it (e.g. re-taught by TM)
    const slot = await promptOneMove(state, label, move.name, mon.moves);
    if (slot !== null) mon.moves[slot] = move.name;
  }
}
