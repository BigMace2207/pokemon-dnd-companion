// Whose turn it is in a published fight (DOM-free, so tests/js can check it). Used by js/ui/turnAlert.js.

/**
 * Whose turn it is, and whether it's mine, from a published fight. Works for both sides: a D&D fight's combatants have
 * kind "pc"/"monster"/"npc" and a pc carries its owner's id; a Pokémon battle's combatants carry the trainer's sourceId.
 * Returns null when there's no live fight.
 */
export function turnOf(ft, meId, myCharacterId = null) {
  if (!ft || !Array.isArray(ft.combatants) || !ft.combatants.length) return null;
  const isDndFight = ft.combatants.every((c) => c && (c.kind === "pc" || c.kind === "monster" || c.kind === "npc"));
  if (isDndFight ? ft.phase === "draft" || ft.started === false : ft.phase !== "live") return null;   // the widgets' own tests
  const named = ft.turnId && ft.combatants.find((c) => c && c.id === ft.turnId);
  const cur = named || ft.combatants[Math.max(0, Math.min(Number(ft.currentIndex) || 0, ft.combatants.length - 1))];
  if (!cur) return null;
  const dnd = isDndFight;
  const mine = dnd ? cur.kind === "pc" && ((meId && cur.owner === meId) || (myCharacterId && cur.pcId === myCharacterId)) : !!meId && cur.sourceId === meId;
  const name = dnd ? cur.name || "" : cur.mon?.nickname || cur.mon?.name || cur.name || "";
  return { key: `${ft.round || 0}:${cur.id || ft.currentIndex || 0}`, round: Number(ft.round) || 1, name, mine: !!mine };
}
