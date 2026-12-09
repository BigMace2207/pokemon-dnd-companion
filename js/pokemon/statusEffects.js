// Status conditions — Poison/Paralyze Heal/Antidote are called out as Bag
// items in the rulebook, but nothing in the app tracked the conditions
// themselves until now. Same philosophy as items/abilities: the one status
// with a clean, deterministic effect on the damage NUMBER (Burn halving
// Physical damage) is auto-applied; the rest change action economy (skip a
// turn, hit yourself, act at reduced Speed) rather than a single hit's
// damage, so they're modeled as roll-it-yourself helpers instead of being
// silently folded into the damage math.

export const STATUS_OPTIONS = ["None", "Burn", "Poison", "Paralysis", "Sleep", "Freeze", "Confusion"];

export const STATUS_INFO = {
  "Burn": {
    summary: "Physical damage dealt is halved. Also takes 1/16 max HP damage at the end of each turn.",
    autoApplied: true,
  },
  "Poison": {
    summary: "Takes 1/8 max HP damage at the end of each round (bad poison grows by 1/16 each round). Cured by an Antidote.",
    autoApplied: false,
  },
  "Paralysis": {
    summary: "Speed is halved (goes last more often, loses priority ties). Has a 25% chance to be fully paralyzed and lose the turn entirely (the Battle screen rolls it). Cured by a Paralyze Heal.",
    autoApplied: false,
    turnCheck: { chance: 0.25, roll: () => 1 + Math.floor(Math.random() * 4), failsOn: 1, label: "Fully paralyzed check (d4, 1 = loses the turn)" },
  },
  "Sleep": {
    summary: "Can't act for 1 to 3 turns, then wakes up (the Battle screen counts it).",
    autoApplied: false,
    turnCheck: { chance: 1 / 3, roll: () => 1 + Math.floor(Math.random() * 3), failsOn: 1, label: "Wake-up check (d3, 1 = wakes up)" },
  },
  "Freeze": {
    summary: "Can't act until thawed: a 1 in 5 chance each turn, or at once when it uses a Fire move.",
    autoApplied: false,
    turnCheck: { chance: 0.2, roll: () => 1 + Math.floor(Math.random() * 5), failsOn: 1, label: "Thaw check (d5, 1 = thaws)" },
  },
  "Confusion": {
    summary: "Lasts 2 to 5 of the Pokémon's turns. Each turn it has a 1 in 3 chance to hurt itself instead of acting: a typeless 40-power physical hit using its own Attack and Defense (no STAB or type effectiveness). It snaps out when the turns run out, or when it is withdrawn. Unlike the other conditions it can be on top of one (a burned Pokémon can also be confused).",
    autoApplied: true,
  },
};

// ---- Confusion, as in the games --------------------------------------------------------------------------------------
// A volatile condition, kept apart from the one major status a Pokémon can have: mon.confused is the number of its turns
// that are still confused (2 to 5 when it starts). The Battle screen and the DM's Full Turn console call confusionCheck()
// each time a confused Pokémon is about to act; moveResolution.js turns a self-hit into damage. It lives on the
// battle's combatants only, so it ends with the battle. (A saved status of "Confusion", from the status drop-down or an
// older battle, still counts: its turns are rolled the first time it matters.)
export const CONFUSION = { minTurns: 2, maxTurns: 5, selfHitChance: 1 / 3, power: 40 };

export const isConfused = (mon) => !!mon && (Number(mon.confused) > 0 || mon.status === "Confusion");
const rollConfusionTurns = (rng) => CONFUSION.minTurns + Math.floor(rng() * (CONFUSION.maxTurns - CONFUSION.minTurns + 1));

/** Confuses a Pokémon for 2 to 5 of its turns. False if it already is. */
export function startConfusion(mon, rng = Math.random) {
  if (!mon || isConfused(mon)) return false;
  mon.confused = rollConfusionTurns(rng);
  return true;
}

export function clearConfusion(mon) {
  if (!mon) return;
  delete mon.confused;
  if (mon.status === "Confusion") mon.status = "None";
}

/** A Pokémon leaving the field loses what only lasts while it is out (confusion, a thrash in progress). */
export function clearVolatile(mon) {
  if (!mon) return mon;
  clearConfusion(mon);
  delete mon.rampage;
  return mon;
}

/**
 * Called when a confused Pokémon is about to act. Counts the turn down: when the count runs out it snaps out of it and
 * acts normally; otherwise it has a 1 in 3 chance to hit itself instead. Mutates mon.confused.
 * Returns { snapped, selfHit, turnsLeft }.
 */
export function confusionCheck(mon, rng = Math.random) {
  let left = Number(mon.confused) > 0 ? Number(mon.confused) : rollConfusionTurns(rng);
  if (mon.status === "Confusion") mon.status = "None";   // the label moves to the counter
  left -= 1;
  if (left <= 0) { delete mon.confused; return { snapped: true, selfHit: false, turnsLeft: 0 }; }
  mon.confused = left;
  return { snapped: false, selfHit: rng() < CONFUSION.selfHitChance, turnsLeft: left };
}

// The one status effect that changes the damage NUMBER deterministically.
export function statusDamageModifier(status, moveCategory) {
  if (status === "Burn" && moveCategory === "Physical") {
    return { label: "Burn (Physical ×0.5)", mult: 0.5 };
  }
  return null;
}

export function rollTurnCheck(status) {
  const info = STATUS_INFO[status];
  if (!info || !info.turnCheck) return null;
  const { roll, failsOn, label } = info.turnCheck;
  const result = roll();
  const blocked = typeof failsOn === "function" ? failsOn(result) : result === failsOn;
  return { label, result, blocked };
}
