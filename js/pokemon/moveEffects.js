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

const STATUS_WORDS = [
  [/badly poison/i, "Poison"], [/poison/i, "Poison"], [/burn/i, "Burn"], [/paraly[sz]/i, "Paralysis"], [/freeze/i, "Freeze"],
  [/(put|puts|fall)[^.]*sleep/i, "Sleep"], [/confus/i, "Confusion"], [/flinch/i, "Flinch"],
];
// types that can't get a status (as in the games)
const IMMUNE = { Burn: ["Fire"], Paralysis: ["Electric"], Poison: ["Poison", "Steel"], Freeze: ["Ice"] };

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
  const text = String(move.effect || "");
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
  // a status: "Has a 10% chance to burn the target", "Paralyzes the target", "Puts the target to sleep", "Confuses the target"
  if (!out.rest) {
    for (const [re, status] of STATUS_WORDS) {
      if (!re.test(text)) continue;
      if (status !== "Flinch" && /cures|heals .*status|prevents|immune|protects|can't be|cannot be|removes|only works|ends|switch/i.test(text) && !/(\d+)% chance/.test(text)) break;
      const ch = text.match(new RegExp(`(\\d+)% chance to (?:[a-z ]*?)${re.source.replace(/\\/g, "\\")}`, "i")) || text.match(/(\d+)% chance/);
      if (status === "Flinch") { out.flinchChance = ch ? Number(ch[1]) / 100 : 1; break; }
      if (/user (?:becomes|is) confused|confuses the user|user falls asleep/i.test(text)) out.statusSelf = true;
      out.status = status;
      out.statusChance = move.category === "Status" ? 1 : (ch ? Number(ch[1]) / 100 : 1);
      break;
    }
  }
  out.automated = !!(out.drain || out.recoil || out.recoilMax || out.heal || out.rest || out.status || out.flinchChance
    || Object.keys(out.self).length || Object.keys(out.target).length);
  const plain = /^inflicts regular damage with no additional effect\.?$/i.test(text.trim()) || !text.trim();
  if (!out.automated && !plain) out.note = text.trim();
  // partly automated: keep the rest of the description for the DM when it says more than we did
  if (out.automated && /turns?|switch|weather|terrain|swap|copies|transforms|next turn|ally|allies|stockpile|item|ability|priority|critical/i.test(text)) out.note = text.trim();
  Object.defineProperty(move, "__effects", { value: out, enumerable: false });
  return out;
}

/** A stat-stage multiplier: +1 is ×1.5, +2 ×2 ... -1 ×0.67, -2 ×0.5 (accuracy and evasion use thirds). */
export function stageMult(stage, kind = "stat") {
  const s = Math.max(-6, Math.min(6, Number(stage) || 0));
  const base = kind === "acc" ? 3 : 2;
  return s >= 0 ? (base + s) / base : base / (base - s);
}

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
  if (Object.keys(fx.target).length) for (const h of hits) if (hpOf(h) > 0) shift(h.mon, fx.target);

  // status conditions (one at a time; Confusion only when there's no other condition, the app keeps one)
  if (fx.status) {
    const victims = fx.statusSelf ? [attacker] : hits.filter((h) => hpOf(h) > 0);
    for (const v of victims) {
      if (rng() >= fx.statusChance) continue;
      const cur = v.mon.status && v.mon.status !== "None" ? v.mon.status : null;
      if (cur) { if (move.category === "Status") messages.push(`${nameOf(v.mon)} is already affected!`); continue; }
      if ((IMMUNE[fx.status] || []).some((t) => typesOf(v.species).includes(t))) { if (move.category === "Status") messages.push(`It doesn't affect ${nameOf(v.mon)}...`); continue; }
      v.mon.status = fx.status;
      const said = { Burn: "was burned", Poison: "was poisoned", Paralysis: "is paralyzed! It may be unable to move", Sleep: "fell asleep", Freeze: "was frozen solid", Confusion: "became confused" }[fx.status];
      messages.push(`${nameOf(v.mon)} ${said}!`);
      log.push(`${nameOf(v.mon)}: ${fx.status}`);
    }
  }
  if (fx.flinchChance) for (const h of hits) if (hpOf(h) > 0 && rng() < fx.flinchChance) { messages.push(`${nameOf(h.mon)} flinched!`); log.push(`${nameOf(h.mon)} flinched`); }

  if (fx.note) log.push(`DM: ${fx.note}`);
  return { messages, log };
}
