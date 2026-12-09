// Move priority brackets, as in the games: a higher bracket always acts before a lower one, whatever the speeds; inside a
// bracket it is speed (and Trick Room) as usual. The DM picks the move each Pokémon has chosen this round (js/views/fullturn.js)
// and the order follows (battleField.js sortBySpeed). Moves not listed are bracket 0.

const GROUPS = {
  5: ["Helping Hand"],
  4: ["Protect", "Detect", "Endure", "Baneful Bunker", "King's Shield", "Spiky Shield", "Obstruct", "Silk Trap", "Burning Bulwark", "Max Guard", "Snatch", "Magic Coat"],
  3: ["Fake Out", "Quick Guard", "Wide Guard", "Crafty Shield", "Upper Hand"],
  2: ["Extreme Speed", "Feint", "First Impression", "Follow Me", "Rage Powder", "Spotlight", "Ally Switch", "Zippy Zap"],
  1: ["Quick Attack", "Aqua Jet", "Mach Punch", "Bullet Punch", "Ice Shard", "Shadow Sneak", "Vacuum Wave", "Water Shuriken", "Accelerock", "Sucker Punch", "Jet Punch", "Thunderclap", "Powder", "Baby-Doll Eyes", "Me First"],
  [-1]: ["Vital Throw"],
  [-3]: ["Focus Punch", "Beak Blast", "Shell Trap"],
  [-4]: ["Avalanche", "Revenge"],
  [-5]: ["Counter", "Mirror Coat"],
  [-6]: ["Roar", "Whirlwind", "Dragon Tail", "Circle Throw", "Teleport"],
  [-7]: ["Trick Room"],
};
const TABLE = new Map();
for (const [n, names] of Object.entries(GROUPS)) for (const name of names) TABLE.set(name, Number(n));

/** A move's priority bracket (Grassy Glide only gets +1 on Grassy Terrain). */
export function movePriority(name, field = null) {
  if (name === "Grassy Glide") return field?.terrain?.type === "grassy" ? 1 : 0;
  return TABLE.get(name) ?? 0;
}
export const isPriorityMove = (name) => (TABLE.get(name) ?? 0) !== 0;
export const priorityLabel = (n) => (n > 0 ? `+${n}` : n < 0 ? String(n) : "");

/** The bracket a combatant is in this round: its planned move's, or 0 if no move is picked. */
export function bracketOf(c, field) {
  return c.plan ? movePriority(c.plan, field) : 0;
}
