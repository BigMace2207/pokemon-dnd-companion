// What a move does besides its damage, read from its effect text in data/moves.json: draining HP (Absorb, Giga Drain),
// recoil (Double-Edge), healing (Recover, Roost, Rest), stat stages up or down (Swords Dance, Growl, Acid's 10% chance),
// and status conditions (Thunder Wave, Will-O-Wisp, Ember's 10% burn, flinching). One reader, so the player's Battle screen
// and the DM's Battle Control apply exactly the same thing. Anything it can't automate (Trick Room, Baton Pass, Transform...)
// comes back as a note with the move's own description, for the DM to rule on.
//
// Stat stages live on the Pokémon in battle (mon.stages: atk def spa spd spe acc eva, -6..+6) and feed the damage maths
// (js/pokemon/battleMath.js) and the accuracy roll (rollMove). They reset when the battle ends.

const STAT_WORDS = [
  ["special attack", "spa"], ["special defense", "spd"], ["sp. atk", "spa"], ["sp. def", "spd"],
  ["attack", "atk"], ["defense", "def"], ["speed", "spe"], ["accuracy", "acc"], ["evasion", "eva"], ["evasiveness", "eva"],
];
const STAGE_WORDS = { one: 1, two: 2, three: 3, "1": 1, "2": 2, "3": 3 };
export const STAT_LABELS = { atk: "Attack", def: "Defense", spa: "Sp. Atk", spd: "Sp. Def", spe: "Speed", acc: "accuracy", eva: "evasion" };
const ALL_STATS = ["atk", "def", "spa", "spd", "spe"];

import { isConfused, startConfusion } from "./statusEffects.js";
import { stageMult } from "./stages.js";
import { isHandled } from "./handledMoves.js";
import "./moveRules.js";   // (fills the set of moves the battle engine handles)

// the conditions a move's text can name, and what each is called in the app
const CONDITION_WORDS = [
  ["Poison", /poison/i], ["Burn", /\bburn/i], ["Paralysis", /paraly[sz]/i], ["Freeze", /\bfreez|frozen/i],
  ["Sleep", /to sleep|(?:falls?|fell) asleep|lulls?/i], ["Confusion", /confus/i],
];
// A sentence that only MENTIONS a condition: a bonus that depends on it ("doubles if the target is poisoned"), a cure,
// protection from it, something that happens to whoever touches the user, a switch-in hazard. None of those inflict
// anything when the move is used, so none of them may set a status.
const NOT_INFLICTING = /\bif\b|\bwhile\b|\bdoubl|\bhalv|cleanse|\bcures?\b|\bheals?\b[^.]*\b(?:status|burn|poison|paraly|sleep|freez)|protect|prevent|cannot|can't|can only|only works|contact|that tries|attackers|thaw|immune|removes|\bends\b|switch(?:es|ing)? in|upon switching|as long as/i;
// types that can't get a status (as in the games)
const IMMUNE = { Burn: ["Fire"], Paralysis: ["Electric"], Poison: ["Poison", "Steel"], Freeze: ["Ice"] };
// abilities that stop a condition (Own Tempo is the confusion one)
const ABILITY_IMMUNE = { Burn: ["Water Veil", "Water Bubble"], Paralysis: ["Limber"], Poison: ["Immunity"], Sleep: ["Insomnia", "Vital Spirit", "Sweet Veil"], Freeze: ["Magma Armor"], Confusion: ["Own Tempo"] };
// effect texts in data/moves.json that are wrong (the data comes from the spreadsheet): the fixed text is read instead
const TEXT_FIXES = { "No Retreat": "Raises all of the user's stats by one stage. The user can no longer switch out." };

function statsIn(phrase) {
  const p = phrase.toLowerCase();
  if (/all (of )?(the )?(user's|its|target's) stats|all stats/.test(p)) return [...ALL_STATS];
  const found = [];
  let rest = p;
  for (const [word, key] of STAT_WORDS) {
    if (rest.includes(word)) { found.push(key); rest = rest.split(word).join(" "); }
  }
  return found;
}

/** The move's extra effects, read once from its text: { drain, recoil, recoilMax, heal, rest, self: {stat: n}, target: {stat: n},
 *  stageChance, status, statusChance, statusSelf, flinchChance, automated, note }. */
export function effectsOf(move) {
  if (!move) return null;
  if (move.__effects) return move.__effects;
  const text = String(TEXT_FIXES[move.name] || move.effect || "");
  const out = { self: {}, target: {}, automated: false, note: "" };
  let m;
  if ((m = text.match(/drains (half|(\d+)%)/i))) out.drain = m[2] ? Number(m[2]) / 100 : 0.5;
  if ((m = text.match(/(?:receives|takes) (\d)\/(\d) (?:of )?the damage/i))) out.recoil = Number(m[1]) / Number(m[2]);
  if ((m = text.match(/takes (\d)\/(\d) (?:of )?its max HP in recoil/i))) out.recoilMax = Number(m[1]) / Number(m[2]);
  if (/completely healing itself|fully (heals|restores)/i.test(text) && /sleep/i.test(text)) out.rest = true;
  else if ((m = text.match(/(?:heals|restores|recovers) (?:the user|its HP|HP)?[^.]*?by (half|a quarter|one quarter|(\d+)%)/i))
    || (m = text.match(/(?:heals|restores) the user by (half|a quarter|(\d+)%) (?:of )?its max HP/i))) {
    out.heal = m[2] ? Number(m[2]) / 100 : /quarter/i.test(m[1]) ? 0.25 : 0.5;
  }
  // stat stages: "Raises the user's Attack and Special Attack by one stage", "Has a 10% chance to lower the target's Speed by one stage"
  for (const s of text.split(/(?<=\.)\s+/)) {
    const st = s.match(/(raises?|lowers?|sharply raises|harshly lowers)\s+(?:all of\s+)?(the user's|user's|its|the target's|target's|the opponent's|all of the user's|all opposing Pokémon's|opposing Pokémon's)?\s*(.+?)\s+by\s+(one|two|three|1|2|3)\s+stages?/i);
    if (st) {
      const up = /raise/i.test(st[1]);
      // "its" refers back to whoever the sentence named first ("Poisons the target and lowers its Speed")
      const before = s.slice(0, s.indexOf(st[0]));
      const its = /^its$/i.test((st[2] || "").trim());
      const who = /target|opponent|opposing/i.test(st[2] || "") || (its && /target|opponent/i.test(before)) ? "target"
        : (st[2] ? "self" : (move.category === "Status" && !up ? "target" : "self"));
      const n = (STAGE_WORDS[st[4].toLowerCase()] || 1) * (up ? 1 : -1);
      const stats = /all of the user's|all stats/i.test(s) ? [...ALL_STATS] : statsIn(st[3]);
      for (const k of stats) out[who][k] = (out[who][k] || 0) + n;
      const ch = s.match(/(\d+)% chance/);
      if (ch) out.stageChance = Number(ch[1]) / 100;
    }
    // stat AND status in one sentence ("Lowers the target's Speed... and poisons it") falls through to the status check below
  }
  // conditions: read a sentence at a time, and only from sentences that really inflict one ("Has a 10% chance to burn the target",
  // "Paralyzes the target", "Confuses the target"). A clause can carry its own chance ("... a 10% chance to freeze the target and a
  // 10% chance to make the target flinch"), and a list of conditions is one of them at random (Tri Attack).
  if (!out.rest) {
    for (const sentence of text.split(/(?<=[.!])\s+/)) {
      if (NOT_INFLICTING.test(sentence)) continue;
      const rampage = sentence.match(/hits? every turn for (\d)-(\d) turns?,? then confuses the user/i);
      if (rampage) { out.rampage = [Number(rampage[1]), Number(rampage[2])]; continue; }
      for (const clause of sentence.split(/\s+and\s+(?=a \d+% chance)/i)) {
        const own = clause.match(/(\d+)% chance/) || sentence.match(/(\d+)% chance/);
        const chance = /higher chance/i.test(clause) ? 0.3 : own ? Number(own[1]) / 100 : 1;
        if (/flinch/i.test(clause)) { out.flinchChance = chance; continue; }
        const found = CONDITION_WORDS.filter(([, re]) => re.test(clause)).map(([k]) => k);
        if (!found.length || out.status) continue;
        if (/user (?:becomes|is) confused|confuses the user|user falls asleep/i.test(clause)) out.statusSelf = true;
        out.status = found[0];
        if (found.length > 1) out.statusOptions = found;
        out.statusChance = move.category === "Status" ? 1 : chance;
      }
    }
  }
  // "...lowers its Attack, Special Attack and Speed by one stage if it is poisoned" (Venom Drench)
  if (/\bif (?:it|the target) is poisoned/i.test(text) && Object.keys(out.target).length) out.targetIf = "Poison";
  // "User faints." (Explosion, Memento, Healing Wish). "If the user faints this turn..." (Destiny Bond) is something else.
  if (/(?:^|[.!]\s+)(?:the )?user faints\b/i.test(text)) out.selfFaint = true;
  out.automated = !!(out.drain || out.recoil || out.recoilMax || out.heal || out.rest || out.status || out.flinchChance || out.rampage || out.selfFaint
    || Object.keys(out.self).length || Object.keys(out.target).length);
  const plain = /^inflicts regular damage with no additional effect\.?$/i.test(text.trim()) || !text.trim();
  if (!out.automated && !plain) out.note = text.trim();
  // partly automated: keep the rest of the description for the DM when it says more than we did
  if (out.automated && /turns?|switch|weather|terrain|swap|copies|transforms|next turn|ally|allies|stockpile|item|ability|priority|critical|replacement/i.test(text) && !(out.rampage && !/stockpile|weather/i.test(text))) out.note = text.trim();
  if (isHandled(move)) out.note = "";   // the battle engine (battleEngine.js) does what the text says
  Object.defineProperty(move, "__effects", { value: out, enumerable: false });
  return out;
}

export { stageMult };

const nameOf = (mon) => mon?.nickname || mon?.name || "The Pokémon";
const typesOf = (species) => [species?.type1, species?.type2].filter(Boolean);

/**
 * Applies a move's effects after its damage (or on its own, for a status move). Mutates the mons it's given (currentHp,
 * status, stages) and returns { messages, log } (short lines for the battle text box, one line for the battle log).
 *   attacker: { mon, species, maxHp }
 *   hits: [{ mon, species, maxHp, damage }]   (damage 0 for a status move; every target that was hit)
 *   rng: () => 0..1 (for the chances)
 */
export function applyMoveEffects({ move, attacker, hits = [], rng = Math.random }) {
  const fx = effectsOf(move);
  const messages = [], log = [];
  if (!fx) return { messages, log };
  const am = attacker.mon;
  const hpOf = (x) => (x.mon.currentHp ?? x.maxHp ?? 0);
  const totalDamage = hits.reduce((n, h) => n + (h.damage || 0), 0);

  // HP: drain, recoil, healing
  if (fx.drain && totalDamage > 0 && attacker.maxHp) {
    const gain = Math.max(1, Math.floor(totalDamage * fx.drain));
    const before = hpOf(attacker), after = Math.min(attacker.maxHp, before + gain);
    if (after > before) { am.currentHp = after; messages.push(`${nameOf(am)} drained some HP!`); log.push(`${nameOf(am)} drained ${after - before} HP (${before}→${after})`); }
  }
  if ((fx.recoil && totalDamage > 0) || fx.recoilMax) {
    const loss = Math.max(1, Math.floor(fx.recoilMax ? attacker.maxHp * fx.recoilMax : totalDamage * fx.recoil));
    const before = hpOf(attacker), after = Math.max(0, before - loss);
    am.currentHp = after;
    messages.push(`${nameOf(am)} was hurt by recoil!`);
    log.push(`${nameOf(am)} took ${loss} recoil (${before}→${after})`);
    if (after === 0) messages.push(`${nameOf(am)} fainted!`);
  }
  if ((fx.heal || fx.rest) && attacker.maxHp) {
    const before = hpOf(attacker);
    const after = fx.rest ? attacker.maxHp : Math.min(attacker.maxHp, before + Math.floor(attacker.maxHp * fx.heal));
    am.currentHp = after;
    if (fx.rest) { am.status = "Sleep"; messages.push(`${nameOf(am)} slept and became healthy!`); log.push(`${nameOf(am)} rested: ${before}→${after} HP, now asleep`); }
    else if (after > before) { messages.push(`${nameOf(am)} regained health!`); log.push(`${nameOf(am)} healed ${after - before} HP (${before}→${after})`); }
    else messages.push(`${nameOf(am)}'s HP is full!`);
  }

  // stat stages
  const stageRoll = fx.stageChance == null || rng() < fx.stageChance;
  const shift = (mon, changes) => {
    if (!stageRoll) return;
    mon.stages = { ...(mon.stages || {}) };
    for (const [k, n] of Object.entries(changes)) {
      const was = mon.stages[k] || 0, now = Math.max(-6, Math.min(6, was + n));
      if (now === was) { messages.push(`${nameOf(mon)}'s ${STAT_LABELS[k]} won't go any ${n > 0 ? "higher" : "lower"}!`); continue; }
      mon.stages[k] = now;
      const how = Math.abs(n) >= 3 ? (n > 0 ? "rose drastically" : "fell severely") : Math.abs(n) === 2 ? (n > 0 ? "rose sharply" : "harshly fell") : (n > 0 ? "rose" : "fell");
      messages.push(`${nameOf(mon)}'s ${STAT_LABELS[k]} ${how}!`);
      log.push(`${nameOf(mon)} ${STAT_LABELS[k]} ${now > 0 ? "+" : ""}${now}`);
    }
  };
  if (Object.keys(fx.self).length && am.currentHp !== 0) shift(am, fx.self);
  if (Object.keys(fx.target).length) for (const h of hits) if (hpOf(h) > 0 && (!fx.targetIf || h.mon.status === fx.targetIf)) shift(h.mon, h.noDrops ? Object.fromEntries(Object.entries(fx.target).filter(([, n]) => n > 0)) : fx.target);

  // status conditions. A Pokémon has one major status (Burn, Poison, Paralysis, Sleep, Freeze); Confusion is separate and
  // can be on top of it (mon.confused: how many of its turns are still confused, js/pokemon/statusEffects.js).
  if (fx.status) {
    const victims = fx.statusSelf ? [attacker] : hits.filter((h) => hpOf(h) > 0);
    for (const v of victims) {
      if (rng() >= fx.statusChance) continue;
      // a move that lists several (Tri Attack: burn, freeze or paralyze) gives one of them, at random
      const status = fx.statusOptions ? fx.statusOptions[Math.min(fx.statusOptions.length - 1, Math.floor(rng() * fx.statusOptions.length))] : fx.status;
      const said = { Burn: "was burned", Poison: "was poisoned", Paralysis: "is paralyzed! It may be unable to move", Sleep: "fell asleep", Freeze: "was frozen solid", Confusion: "became confused" }[status];
      const loud = move.category === "Status";
      if (v.noStatus && !fx.statusSelf) { if (loud) messages.push(`It doesn't affect ${nameOf(v.mon)}...`); continue; }
      if ((IMMUNE[status] || []).some((t) => typesOf(v.species).includes(t)) || (ABILITY_IMMUNE[status] || []).includes(v.mon.ability)) {
        if (loud) messages.push(`It doesn't affect ${nameOf(v.mon)}...`);
        continue;
      }
      if (status === "Confusion") {
        if (isConfused(v.mon)) { if (loud) messages.push(`${nameOf(v.mon)} is already confused!`); continue; }
        startConfusion(v.mon, rng);
        messages.push(`${nameOf(v.mon)} ${said}!`);
        log.push(`${nameOf(v.mon)}: Confusion (${v.mon.confused} turns)`);
        continue;
      }
      const cur = v.mon.status && v.mon.status !== "None" ? v.mon.status : null;
      if (cur) { if (loud) messages.push(`${nameOf(v.mon)} is already affected!`); continue; }
      v.mon.status = status;
      messages.push(`${nameOf(v.mon)} ${said}!`);
      log.push(`${nameOf(v.mon)}: ${status}`);
    }
  }
  if (fx.flinchChance) for (const h of hits) if (hpOf(h) > 0 && h.canFlinch !== false && rng() < fx.flinchChance) { messages.push(`${nameOf(h.mon)} flinched!`); log.push(`${nameOf(h.mon)} flinched`); (h.mon.b ||= {}).flinch = true; }

  // Thrash, Outrage, Petal Dance: locked into the move for 2 or 3 turns (mon.rampage), then confused by the fatigue
  if (fx.rampage && am.currentHp !== 0) {
    const [lo, hi] = fx.rampage;
    if (am.rampage?.move === move.name) am.rampage = { ...am.rampage, left: am.rampage.left - 1 };
    else am.rampage = { move: move.name, left: lo + Math.floor(rng() * (hi - lo + 1)) - 1 };
    if (am.rampage.left > 0) {
      messages.push(`${nameOf(am)} is rampaging!`);
      log.push(`${nameOf(am)} is locked into ${move.name} for ${am.rampage.left} more turn${am.rampage.left === 1 ? "" : "s"}`);
    } else {
      delete am.rampage;
      if (startConfusion(am, rng)) { messages.push(`${nameOf(am)} became confused due to fatigue!`); log.push(`${nameOf(am)}: Confusion (${am.confused} turns), from fatigue`); }
    }
  }

  // "User faints." (Explosion, Memento ...), after everything else the move did
  if (fx.selfFaint && am.currentHp !== 0) {
    am.currentHp = 0;
    messages.push(`${nameOf(am)} fainted!`);
    log.push(`${nameOf(am)} fainted (${move.name})`);
  }

  if (fx.note) log.push(`DM: ${fx.note}`);
  return { messages, log };
}

/** The move a rampaging Pokémon (Thrash, Outrage, Petal Dance) is locked into, or null. */
export const lockedMove = (mon) => (mon?.rampage && mon.rampage.left > 0 ? mon.rampage.move : null);
