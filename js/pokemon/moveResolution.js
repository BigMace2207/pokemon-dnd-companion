// The actual "roll it and find out" step for a move, shared by whoever is
// resolving a turn client-side (a trainer playing their own move on the
// Battle screen, or the DM stepping an NPC/wild Pokémon through the Full
// Turn console) — one accuracy roll and (if it hits) one shared damage
// dice pool for the whole move, then js/pokemon/battleMath.js's curated item/
// ability/status modifiers per target.

import { d20Roll, checkHit, computeDamage } from "./calc.js";
import { computeBattleDamage, statsAtLevel, applyStages } from "./battleMath.js";
import { stageMult } from "./moveEffects.js";
import { confusionCheck, CONFUSION, statusDamageModifier } from "./statusEffects.js";

// One d20 for the whole move: it decides whether the move hits (×5 against its accuracy, shifted by the attacker's
// accuracy and the target's evasion stages) and, if it does, how hard (the roll ÷ 10 multiplies the damage: 10% on a 1,
// 200% on a 20). Moves that never miss (no accuracy) always hit.
export function rollMove(move, { attackerStages = null, defenderStages = null } = {}) {
  const d20 = d20Roll();
  const accStage = (attackerStages?.acc || 0) - (defenderStages?.eva || 0);
  const accuracy = move.accuracy ? Math.min(100, move.accuracy * stageMult(accStage, "acc")) : 100;
  const { hit } = checkHit(accuracy, d20);
  return { d20, hit, roll: d20, diceRoll: d20 };
}

export function damageAgainst({ state, move, attackerSpecies, attackerMon, defenderSpecies, defenderMon, roll, diceRoll }) {
  const { result } = computeBattleDamage({
    state, move,
    attackerSpecies, attackerLevel: attackerMon.level, attackerAbility: attackerMon.ability,
    attackerItem: attackerMon.item, attackerStatus: attackerMon.status, attackerCurrentHp: attackerMon.currentHp,
    defenderSpecies, defenderLevel: defenderMon.level, defenderAbility: defenderMon.ability,
    defenderItem: defenderMon.item, defenderStatus: defenderMon.status,
    defenderCurrentHp: defenderMon.currentHp ?? null,
    attackerStages: attackerMon.stages, defenderStages: defenderMon.stages,
    roll: roll ?? diceRoll,
  });
  return result.damage;
}

// The hit a confused Pokémon deals itself, as in the games: a typeless physical move of power 40 using its own Attack
// against its own Defense (stat stages count, Burn halves it, no STAB, no type effectiveness, no items or abilities),
// times the d20 like every other hit here.
export function confusionHitDamage({ species, mon, roll }) {
  const me = statsAtLevel(species, mon.level);
  const hp = me.hp;
  applyStages(me, mon.stages);
  me.hp = hp;
  const burn = statusDamageModifier(mon.status, "Physical");
  return computeDamage({
    attacker: me, defender: me, roll,
    move: { name: "Confusion", type: "???", category: "Physical", power: CONFUSION.power },
    typeEffectiveness: () => 1, damageModifiers: burn ? [burn] : [],
  }).damage;
}

/**
 * Called when a confused Pokémon is about to use a move. Counts its confusion down; it either snaps out and acts, acts
 * anyway (2 turns in 3), or hurts itself and loses the move. Mutates mon (confused, currentHp).
 *   returns { blocked, damage, messages, log }: blocked = the move does not happen.
 */
export function resolveConfusion({ species, mon, maxHp, rng = Math.random, roll }) {
  const name = mon.nickname || mon.name || "The Pokémon";
  const c = confusionCheck(mon, rng);
  if (c.snapped) return { blocked: false, damage: 0, messages: [`${name} snapped out of its confusion!`], log: `${name} snapped out of confusion` };
  if (!c.selfHit) return { blocked: false, damage: 0, messages: [`${name} is confused!`], log: "" };
  const damage = confusionHitDamage({ species, mon, roll: roll ?? d20Roll() });
  const before = mon.currentHp ?? maxHp ?? 0;
  const after = Math.max(0, before - damage);
  mon.currentHp = after;
  const messages = [`${name} is confused!`, "It hurt itself in its confusion!"];
  if (after === 0) messages.push(`${name} fainted!`);
  return { blocked: true, damage, messages, log: `${name} is confused and hurt itself for ${damage} (${before}→${after} HP)` };
}
