// A stat-stage multiplier: +1 is ×1.5, +2 ×2 ... -1 ×0.67, -2 ×0.5 (accuracy and evasion use thirds). Its own file so the battle engine and
// the effect reader can both use it without importing each other.
export function stageMult(stage, kind = "stat") {
  const s = Math.max(-6, Math.min(6, Number(stage) || 0));
  const base = kind === "acc" ? 3 : 2;
  return s >= 0 ? (base + s) / base : base / (base - s);
}
