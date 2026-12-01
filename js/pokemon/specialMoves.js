// Damaging moves that the spreadsheet has no dice for (fixed-damage moves,
// OHKO moves, variable-power moves, Z-moves...). Their rules live in
// data/special_moves.json so they can be tuned without touching code.
//
//  - kind "tier":  (from the old dice tiers) gets that tier's typical power and then uses the normal formula.
//  - direct kinds: fixed / level / levelRange / fractionCurrentHp / ohko /
//                  endeavor / finalGambit set the damage themselves, ignoring
//                  stats, STAB and items (as in the games) but still respecting
//                  type immunity.
//  - kind "dm":    can't be automated (needs damage the user took) -> 0 damage
//                  and a note telling the DM to rule on it.

// a power for the damaging moves the data gives none (variable-power moves): the old tier names, as a typical power
const TIER_POWER = { Basic: 40, Light: 60, Moderate: 80, Strong: 100, Heavy: 120, "Signature/Ultimate": 150 };

// Mutates the loaded moves: tags every special move with `special` (the rule), gives every damaging move a power to use
// in the damage formula, and drops the old dice tiers (damage is the games' formula times the d20 roll now).
export function applySpecialMoveRules(moves, rules) {
  const table = rules?.moves || {};
  for (const m of moves) {
    const rule = table[m.name];
    if (rule) m.special = rule;
    if (m.category !== "Status" && !(Number(m.power) > 0)) {
      m.power = (rule?.kind === "tier" && TIER_POWER[rule.tier]) || TIER_POWER[m.tier] || 60;
      m.powerAssumed = true;
    }
    delete m.tier; delete m.diceCount; delete m.dieSize;
  }
  return moves;
}

export function isDirectSpecial(move) {
  const k = move?.special?.kind;
  return !!k && k !== "tier";
}

// Returns { damage, note, selfFaints? } for a direct special move that
// already passed the type-immunity check.
export function specialDamage(move, { attackerLevel, defenderLevel, attackerCurrentHp, attackerMaxHp, defenderCurrentHp, defenderMaxHp }) {
  const rule = move.special;
  const defHp = defenderCurrentHp ?? defenderMaxHp;
  const atkHp = attackerCurrentHp ?? attackerMaxHp;
  switch (rule.kind) {
    case "fixed": return { damage: rule.amount, note: `${move.name} always deals ${rule.amount}.` };
    case "level": {
      const d = Math.max(1, Math.floor(attackerLevel * (rule.mult ?? 1)));
      return { damage: d, note: `${move.name} deals damage equal to the user's level.` };
    }
    case "levelRange": {
      const lo = Math.max(1, Math.floor(attackerLevel * rule.min)), hi = Math.max(lo, Math.floor(attackerLevel * rule.max));
      return { damage: lo + Math.floor(Math.random() * (hi - lo + 1)), note: `${move.name} deals ${lo}–${hi}.` };
    }
    case "fractionCurrentHp":
      return { damage: Math.max(1, Math.floor(defHp * rule.fraction)), note: `${move.name} takes ${Math.round(rule.fraction * 100)}% of the target's current HP.` };
    case "ohko":
      if (attackerLevel < (defenderLevel ?? 0)) return { damage: 0, note: `${move.name} fails — the target's level is higher.` };
      return { damage: defHp, note: `${move.name} is a one-hit KO.` };
    case "endeavor":
      return { damage: Math.max(0, defHp - atkHp), note: "Endeavor drops the target to the user's HP." };
    case "finalGambit":
      return { damage: atkHp, selfFaints: true, note: "Final Gambit deals the user's HP in damage, and the user faints." };
    case "dm":
    default:
      return { damage: 0, note: `${move.name}: ${rule.why || "the DM decides the damage."}` };
  }
}
