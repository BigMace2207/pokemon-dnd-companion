// The DM's "Random target" button: picks one of the opponents still standing on the field, all equally likely.
// Opponents are the other side's combatants that are out (not benched) and not fainted; the actor and its allies are never picked.

export function randomTargetPool(combatants, actor, isFainted) {
  const mySide = actor?.side === "B" ? "B" : "A";
  return (combatants || []).filter((c) => c && c !== actor && c.id !== actor?.id && !c.benched && (c.side === "B" ? "B" : "A") !== mySide && !isFainted(c));
}

export function pickRandomTarget(combatants, actor, isFainted, rng = Math.random) {
  const pool = randomTargetPool(combatants, actor, isFainted);
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))] : null;
}
