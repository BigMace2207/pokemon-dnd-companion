// The actual "roll it and find out" step for a move, shared by whoever is
// resolving a turn client-side (a trainer playing their own move on the
// Battle screen, or the DM stepping an NPC/wild Pokémon through the Full
// Turn console) — one accuracy roll and (if it hits) one shared damage
// dice pool for the whole move, then js/pokemon/battleMath.js's curated item/
// ability/status modifiers per target.

import { d20Roll, checkHit } from "./calc.js";
import { computeBattleDamage } from "./battleMath.js";
import { stageMult } from "./moveEffects.js";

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
