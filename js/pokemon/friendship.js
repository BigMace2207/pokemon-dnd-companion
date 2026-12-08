// Friendship (0 to 255), kept on each Pokémon as mon.friendship. A Pokémon starts at 70, like a caught one in the games.
//   up:   fighting in a battle (+1 each), levelling up (+3 a level, at most 5 levels' worth at a time)
//   down: being traded to another player (-10), and sitting in the box for 5 or more battles in a row (-2 each battle after that)
// "Battles in a row" counts the battles the trainer took part in; a Pokémon that fights or is in the party starts again from 0.

export const FRIENDSHIP_START = 70, FRIENDSHIP_MAX = 255;
export const BOX_BATTLES_BEFORE_DROP = 5;
export const FRIENDSHIP_RULES = { battle: 1, perLevel: 3, levelCap: 5, traded: -10, boxed: -2 };

export const clampFriendship = (n) => Math.max(0, Math.min(FRIENDSHIP_MAX, Math.round(Number(n))));
export function friendshipOf(mon) {
  const n = Number(mon?.friendship);
  return Number.isFinite(n) ? clampFriendship(n) : FRIENDSHIP_START;
}

/** Changes a Pokémon's friendship; returns how much it actually moved. */
export function changeFriendship(mon, delta) {
  const before = friendshipOf(mon);
  mon.friendship = clampFriendship(before + delta);
  return mon.friendship - before;
}

export function friendshipLabel(f) {
  const n = clampFriendship(f);
  return n >= 255 ? "Inseparable" : n >= 220 ? "Devoted" : n >= 160 ? "Close" : n >= 100 ? "Friendly" : n >= 50 ? "Getting used to you" : "Wary";
}

/** Levelling up: +3 for each level gained (five levels' worth at most in one go). */
export function friendshipForLevels(mon, from, to) {
  const gained = Math.max(0, Math.min(FRIENDSHIP_RULES.levelCap, (Number(to) || 0) - (Number(from) || 0)));
  return gained ? changeFriendship(mon, gained * FRIENDSHIP_RULES.perLevel) : 0;
}

/** Received from another player in a trade: it misses the old trainer. */
export function friendshipForTrade(mon) {
  mon.boxBattles = 0;
  return changeFriendship(mon, FRIENDSHIP_RULES.traded);
}

/**
 * A battle the trainer took part in has ended. usedIds are the Pokémon that fought. Updates every Pokémon in the save and
 * returns the lines for the log.
 */
export function friendshipAfterBattle(save, usedIds) {
  const used = new Set(usedIds || []);
  const lines = [];
  for (const mon of save.party || []) {
    if (!mon?.name) continue;
    mon.boxBattles = 0;
    if (used.has(mon.id) && changeFriendship(mon, FRIENDSHIP_RULES.battle)) lines.push(`${mon.nickname || mon.name} bonded with you in the battle (friendship ${friendshipOf(mon)}).`);
  }
  for (const mon of save.pc || []) {
    if (!mon?.name) continue;
    if (used.has(mon.id)) { mon.boxBattles = 0; changeFriendship(mon, FRIENDSHIP_RULES.battle); continue; }
    mon.boxBattles = (Number(mon.boxBattles) || 0) + 1;
    if (mon.boxBattles >= BOX_BATTLES_BEFORE_DROP && changeFriendship(mon, FRIENDSHIP_RULES.boxed)) {
      lines.push(`${mon.nickname || mon.name} misses you after ${mon.boxBattles} battles in the box (friendship ${friendshipOf(mon)}).`);
    }
  }
  return lines;
}
