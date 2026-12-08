// Which moves the battle engine (js/pokemon/battleEngine.js) knows. HANDLED holds the names of the moves with a rule in moveRules.js;
// genericRule() reads a few phrases that many moves share ("Hits 2-5 times", "Has an increased chance for a critical hit", "Never
// misses") straight from the effect text. A move that is handled no longer needs its text shown to the DM as a note
// (js/pokemon/moveEffects.js asks isHandled). Kept apart from the rules so neither file has to import the other.
export const HANDLED = new Set();

const GENERIC = [
  [/always scores a critical hit|always inflicts a critical hit/i, { crit: "always" }],
  [/increased chance for a critical hit/i, { crit: 1 }],
  [/^never misses\.?$|^always hits\.?$/i, { neverMiss: true }],
  [/hits twice in (?:one|the same) turn/i, { hits: 2 }],
  [/hits 2[-–]5 times/i, { hits: [2, 5] }],
  [/^hits three times\.?$/i, { hits: 3 }],
  [/^cannot lower the target's hp below 1\.?$/i, { floor1: true }],
  [/^inflicts regular damage(?: and can hit [^.]*)?\.?$/i, {}],
  [/^does nothing\.?$/i, { selfOnly: true, noop: true }],
];

/** A rule read from the effect text alone, or null. */
export function genericRule(move) {
  const t = String(move?.effect || "").trim();
  if (!t) return null;
  for (const [re, rule] of GENERIC) if (re.test(t)) return { ...rule };
  return null;
}
export const isHandled = (move) => HANDLED.has(move?.name) || !!genericRule(move);
