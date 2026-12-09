// What individual moves do in battle, beyond their damage and the effects read from their text (moveEffects.js): charging, recharging,
// trapping, protecting, the weather, screens and hazards, copying other moves, and so on. battleEngine.js runs these hooks (see the list
// at the top of that file). A move with a rule here (or one of the shared phrases in handledMoves.js) is "handled": the DM no longer
// has to rule on it. Moves that need things the app does not track (a move's PP, a Pokémon's weight, gender) have no rule, so their
// text still goes to the DM: Spite, Trump Card, Low Kick, Grass Knot, Heavy Slam, Heat Crash, Grudge, Snatch, Ally Switch, Me First.

import {
  bstate, nameOf, sideOf, speciesOf, statsOf, maxHpOf, hpOf, levelOf, weightOf, typesOf, hurt, heal, setWeather, setTerrain, setSideTimer,
  isGrounded, weatherOf, terrainOf, speedOf, isFainted, sleepBlocked,
} from "./battleField.js";
const STAT_LABELS = { atk: "Attack", def: "Defense", spa: "Sp. Atk", spd: "Sp. Def", spe: "Speed", acc: "accuracy", eva: "evasion" };
import { HANDLED, genericRule } from "./handledMoves.js";
import { friendshipOf } from "./friendship.js";

export const RULES = {};
function def(names, rule) {
  for (const nm of names.split("|")) { RULES[nm] = { ...(RULES[nm] || {}), ...rule }; HANDLED.add(nm); }
}
/** The rule for a move: its own, or one read from its text. */
export function ruleFor(move) { return RULES[move.name] || genericRule(move) || {}; }

// ---- small helpers the rules share
const S = (c) => (c.res.scratch ||= {});
const clamp6 = (v) => Math.max(-6, Math.min(6, v));
const hasStatus = (mon) => !!mon.status && mon.status !== "None";
const ownerKey = (c) => `${c.sourceKind}:${c.sourceId}`;
const isBerry = (item) => /Berry$/.test(item || "");
const types = (c, x) => typesOf(speciesOf(c.state, x.mon));
function boost(c, mon, key, n, quiet) {
  const was = mon.stages?.[key] || 0, now = clamp6(was + n);
  if (now === was) { if (!quiet) c.say(`${nameOf(mon)}'s ${STAT_LABELS[key]} won't go any ${n > 0 ? "higher" : "lower"}!`); return false; }
  mon.stages = { ...(mon.stages || {}), [key]: now };
  c.say(`${nameOf(mon)}'s ${STAT_LABELS[key]} ${Math.abs(n) >= 2 ? (n > 0 ? "rose sharply" : "harshly fell") : n > 0 ? "rose" : "fell"}!`);
  return true;
}
const everyone = (c) => c.ctx.combatants.filter((x) => !x.benched && !isFainted(c.state, x));
const party = (c, of = c.actor) => c.ctx.combatants.filter((x) => ownerKey(x) === ownerKey(of));
const pickOne = (c, list) => list[Math.floor(c.rng() * list.length)];
const lastHit = (mon, cat) => [...(mon.b?.hitBy || [])].reverse().find((h) => !cat || h.cat === cat);
const sumPositive = (mon) => Object.values(mon.stages || {}).reduce((s, v) => s + Math.max(0, v), 0);
const firstTarget = (c) => c.targets.find((t) => t !== c.actor);
const stat = (c, x) => statsOf(c.state, x.mon);

// =====================================================================================================================
// TIER 1: nothing to build, or nothing to do
def("Splash|Celebrate|Hold Hands", { selfOnly: true, noop: true });
// Pay Day and Happy Hour: the coins go to the trainer who owns the Pokémon (field.payout, by the trainer's id) and are paid into
// their money when the DM finishes the battle (js/views/fullturn.js); Happy Hour doubles what the user's side earns.
def("Happy Hour", { selfOnly: true, onUse: (c) => { c.field.sides[sideOf(c.actor)].happy = true; c.say("Everyone is feeling happy! The prize money will be doubled."); } });
def("Pay Day", { onHit: (c) => {
  const n = 5 * levelOf(c.actor.mon);
  c.field.payDay = (c.field.payDay || 0) + n;
  c.say("Coins were scattered everywhere!");
  const a = c.actor;
  if (a.sourceKind === "player" || a.sourceKind === "team") { c.field.payout = c.field.payout || {}; c.field.payout[a.sourceId] = (c.field.payout[a.sourceId] || 0) + n; }
  else c.note(`Pay Day: ${n} coins on the ground (nobody's trainer to pay)`);
} });
def("Petal Blizzard|Boomburst|Gust|Surf|Earthquake|Sky Uppercut", {});
def("Hold Back|False Swipe", { floor1: true });
// moves whose damage rule already lives in data/special_moves.json (fixed, level, half HP, one-hit KO, Endeavor): nothing more to add
def("Sonic Boom|Dragon Rage|Seismic Toss|Night Shade|Psywave|Super Fang|Natures Madness|Guardian Of Alola|Endeavor|Guillotine|Horn Drill|Fissure|Sheer Cold", {});

// =====================================================================================================================
// TIER 2
// ---- multi-hit and the odd ones (the shared phrases "Hits twice", "Hits 2-5 times" ... come from handledMoves.js)
def("Triple Kick", { hits: 3, hitPower: [10, 20, 30] });
def("Beat Up", {
  hits: (c) => Math.max(1, party(c).filter((x) => hpOf(c.state, x.mon) > 0).length),
  hitPower: (c) => party(c).filter((x) => hpOf(c.state, x.mon) > 0).map((x) => 5 + Math.floor((c.state.pokemonByName.get(x.mon.name)?.atk || 50) / 10)),
});
// ---- critical hits: raised ratio moves come from the text; the two that set it up
def("Focus Energy", { selfOnly: true, onUse: (c) => { const b = bstate(c.actor.mon); if (b.focusEnergy) return false; b.focusEnergy = true; c.say(`${nameOf(c.actor.mon)} is getting pumped!`); } });
def("Laser Focus", { selfOnly: true, onUse: (c) => { bstate(c.actor.mon).laserFocus = true; c.say(`${nameOf(c.actor.mon)} concentrated intensely!`); } });
// ---- costs and crashes
def("Mind Blown|Steel Beam", { onUse: (c) => { c.say(`${nameOf(c.actor.mon)} hurt itself!`); hurt(c.ctx, c.actor, Math.ceil(maxHpOf(c.state, c.actor.mon) / 2), c.move.name); } });
def("Belly Drum", { selfOnly: true, noEffects: true, onUse: (c) => {
  const m = c.actor.mon, max = maxHpOf(c.state, m);
  if (hpOf(c.state, m) <= Math.floor(max / 2) || (m.stages?.atk || 0) >= 6) return false;
  hurt(c.ctx, c.actor, Math.floor(max / 2), "Belly Drum");
  m.stages = { ...(m.stages || {}), atk: 6 };
  c.say(`${nameOf(m)} cut its own HP and maximized its Attack!`);
} });
def("Jump Kick|High Jump Kick", { crashOnMiss: 0.5 });   // as in the newer games: half its max HP
// ---- healing
const weatherFrac = (c) => ({ sun: 2 / 3, rain: 1 / 4, sand: 1 / 4, hail: 1 / 4 }[weatherOf(c.field)] ?? 1 / 2);
def("Morning Sun|Synthesis|Moonlight", { selfOnly: true, noEffects: true, onUse: (c) => { if (!heal(c.ctx, c.actor, maxHpOf(c.state, c.actor.mon) * weatherFrac(c), c.move.name)) c.say(`${nameOf(c.actor.mon)}'s HP is full!`); } });
def("Shore Up", { selfOnly: true, noEffects: true, onUse: (c) => { heal(c.ctx, c.actor, maxHpOf(c.state, c.actor.mon) * (weatherOf(c.field) === "sand" ? 2 / 3 : 1 / 2), "Shore Up"); } });
def("Heal Pulse", { noEffects: true, onTarget: (c, t) => { if (!heal(c.ctx, t, maxHpOf(c.state, t.mon) / 2, "Heal Pulse")) return false; c.say(`${nameOf(t.mon)} regained health!`); } });
def("Floral Healing", { noEffects: true, onTarget: (c, t) => { if (!heal(c.ctx, t, maxHpOf(c.state, t.mon) * (terrainOf(c.field) === "grassy" ? 2 / 3 : 1 / 2), "Floral Healing")) return false; c.say(`${nameOf(t.mon)} regained health!`); } });
def("Purify", { noEffects: true, onTarget: (c, t) => {
  if (!hasStatus(t.mon)) return false;
  t.mon.status = "None"; c.say(`${nameOf(t.mon)} was cured of its status!`);
  heal(c.ctx, c.actor, maxHpOf(c.state, c.actor.mon) / 2, "Purify");
} });
def("Pain Split", { noEffects: true, onTarget: (c, t) => {
  const a = c.actor, ha = hpOf(c.state, a.mon), ht = hpOf(c.state, t.mon), avg = Math.floor((ha + ht) / 2);
  a.mon.currentHp = Math.min(maxHpOf(c.state, a.mon), avg); t.mon.currentHp = Math.min(maxHpOf(c.state, t.mon), avg);
  c.say("The battlers shared their pain!");
} });
def("Parabolic Charge", { after: (c) => { if (c.total > 0) heal(c.ctx, c.actor, c.total / 2, "Parabolic Charge"); } });
def("Pollen Puff", { allyEffect: (c, t) => { if (heal(c.ctx, t, maxHpOf(c.state, t.mon) / 2, "Pollen Puff")) c.say(`${nameOf(t.mon)} regained health!`); } });
def("Present", {
  replaceHit: (c, t) => {
    const r = c.rng(); S(c).present = r < 0.4 ? 40 : r < 0.7 ? 80 : r < 0.8 ? 120 : 0;
    if (S(c).present) return false;
    if (!heal(c.ctx, t, maxHpOf(c.state, t.mon) / 4, "Present")) c.say(`${nameOf(t.mon)}'s HP is full!`); else c.say(`${nameOf(t.mon)} regained health!`);
    return true;
  },
  power: (c) => S(c).present || 40,
});
def("Rest", { pre: (c) => { const m = c.actor.mon; return hpOf(c.state, m) >= maxHpOf(c.state, m) || m.status === "Sleep" || sleepBlocked(c.ctx, c.actor) ? "But it failed!" : null; }, after: (c) => { if (c.actor.mon.status === "Sleep") bstate(c.actor.mon).sleepLeft = 2; } });
// ---- moves that rearrange stat stages
def("Haze", { selfOnly: true, onUse: (c) => { for (const x of everyone(c)) x.mon.stages = {}; c.say("All stat changes were eliminated!"); } });
def("Clear Smog", { onHit: (c, t) => { t.mon.stages = {}; c.say(`${nameOf(t.mon)}'s stat changes were removed!`); } });
def("Psych Up", { onTarget: (c, t) => { c.actor.mon.stages = { ...(t.mon.stages || {}) }; c.say(`${nameOf(c.actor.mon)} copied ${nameOf(t.mon)}'s stat changes!`); } });
def("Heart Swap", { onTarget: (c, t) => { const s = c.actor.mon.stages; c.actor.mon.stages = { ...(t.mon.stages || {}) }; t.mon.stages = { ...(s || {}) }; c.say("The two switched stat changes!"); } });
const swapKeys = (keys) => (c, t) => { const a = c.actor.mon, b = t.mon; a.stages = { ...(a.stages || {}) }; b.stages = { ...(b.stages || {}) }; for (const k of keys) { const v = a.stages[k] || 0; a.stages[k] = b.stages[k] || 0; b.stages[k] = v; } c.say("The two switched stat changes!"); };
def("Power Swap", { onTarget: swapKeys(["atk", "spa"]) });
def("Guard Swap", { onTarget: swapKeys(["def", "spd"]) });
def("Topsy Turvy", { onTarget: (c, t) => { const s = {}; for (const [k, v] of Object.entries(t.mon.stages || {})) s[k] = -v; t.mon.stages = s; c.say(`${nameOf(t.mon)}'s stat changes were turned upside down!`); } });
def("Spectral Thief", { preHit: (c, t) => { const gain = {}; for (const [k, v] of Object.entries(t.mon.stages || {})) if (v > 0) { gain[k] = v; t.mon.stages[k] = 0; } if (Object.keys(gain).length) { const m = c.actor.mon; m.stages = { ...(m.stages || {}) }; for (const [k, v] of Object.entries(gain)) m.stages[k] = clamp6((m.stages[k] || 0) + v); c.say(`${nameOf(c.actor.mon)} stole ${nameOf(t.mon)}'s stat boosts!`); } } });
def("Acupressure", { selfOnly: true, onUse: (c) => boost(c, c.actor.mon, pickOne(c, ["atk", "def", "spa", "spd", "spe"]), 2) });
def("Rototiller", { selfOnly: true, noEffects: true, onUse: (c) => { let any = false; for (const x of everyone(c)) if (types(c, x).includes("Grass") && isGrounded(c.state, c.field, x.mon)) { boost(c, x.mon, "atk", 1, true); boost(c, x.mon, "spa", 1, true); any = true; } if (!any) return false; } });
def("Flower Shield", { selfOnly: true, noEffects: true, onUse: (c) => { let any = false; for (const x of everyone(c)) if (types(c, x).includes("Grass")) { boost(c, x.mon, "def", 1, true); any = true; } if (!any) return false; } });
def("Aromatic Mist", { selfOnly: true, noEffects: true, onUse: (c) => { const ally = c.allies()[0]; if (!ally) return false; boost(c, ally.mon, "spd", 1); } });
// stat swaps are kept as absolute stats in mon.b.stat (read by statsOf and by the damage code)
function setStat(c, x, key, value) { const b = bstate(x.mon); b.stat = { ...(b.stat || {}), [key]: Math.max(1, Math.floor(value)) }; }
def("Power Trick", { selfOnly: true, onUse: (c) => { const s = stat(c, c.actor); const was = bstate(c.actor.mon).stat?.atk; setStat(c, c.actor, "atk", s.def); setStat(c, c.actor, "def", s.atk); c.say(`${nameOf(c.actor.mon)} switched its Attack and Defense!`); void was; } });
def("Speed Swap", { onTarget: (c, t) => { const a = stat(c, c.actor), b = stat(c, t); setStat(c, c.actor, "spe", b.spe); setStat(c, t, "spe", a.spe); c.say("The two switched Speed!"); } });
def("Guard Split", { onTarget: (c, t) => { const a = stat(c, c.actor), b = stat(c, t); for (const k of ["def", "spd"]) { const v = (a[k] + b[k]) / 2; setStat(c, c.actor, k, v); setStat(c, t, k, v); } c.say("The two shared their guard!"); } });
def("Power Split", { onTarget: (c, t) => { const a = stat(c, c.actor), b = stat(c, t); for (const k of ["atk", "spa"]) { const v = (a[k] + b[k]) / 2; setStat(c, c.actor, k, v); setStat(c, t, k, v); } c.say("The two shared their power!"); } });
// ---- power that depends on something the app tracks
const ratio = (c, x) => hpOf(c.state, x.mon) / Math.max(1, maxHpOf(c.state, x.mon));
def("Facade", { ignoreBurn: true, power: (c) => (hasStatus(c.actor.mon) && !["Sleep", "Freeze"].includes(c.actor.mon.status) ? 140 : 70) });
def("Hex", { power: (c) => (hasStatus(c.target.mon) ? 130 : 65) });
def("Venoshock", { power: (c) => (c.target.mon.status === "Poison" ? 130 : 65) });
def("Brine", { power: (c) => (ratio(c, c.target) < 0.5 ? 130 : 65) });
def("Smelling Salts", { power: (c) => (c.target.mon.status === "Paralysis" ? 140 : 70), onHit: (c, t) => { if (t.mon.status === "Paralysis") { t.mon.status = "None"; c.say(`${nameOf(t.mon)} was cured of paralysis!`); } } });
def("Wake Up Slap", { power: (c) => (c.target.mon.status === "Sleep" ? 140 : 70), onHit: (c, t) => { if (t.mon.status === "Sleep") { t.mon.status = "None"; delete bstate(t.mon).sleepLeft; c.say(`${nameOf(t.mon)} woke up!`); } } });
def("Eruption|Water Spout", { power: (c) => Math.max(1, Math.floor(150 * ratio(c, c.actor))) });
const flailPower = (c) => { const r = Math.floor(48 * ratio(c, c.actor)); return r <= 1 ? 200 : r <= 4 ? 150 : r <= 9 ? 100 : r <= 16 ? 80 : r <= 32 ? 40 : 20; };
def("Flail|Reversal", { power: flailPower });
def("Wring Out|Crush Grip", { power: (c) => Math.max(1, Math.floor(1 + 120 * ratio(c, c.target))) });
def("Stored Power|Power Trip", { power: (c) => 20 + 20 * sumPositive(c.actor.mon) });
def("Punishment", { power: (c) => Math.min(200, 60 + 20 * sumPositive(c.target.mon)) });
def("Acrobatics", { power: (c) => (c.actor.mon.item ? 55 : 110) });
def("Gyro Ball", { power: (c) => Math.min(150, Math.floor(1 + 25 * speedOf(c.state, c.field, c.target) / Math.max(1, speedOf(c.state, c.field, c.actor)))) });
def("Electro Ball", { power: (c) => { const r = speedOf(c.state, c.field, c.actor) / Math.max(1, speedOf(c.state, c.field, c.target)); return r >= 4 ? 150 : r >= 3 ? 120 : r >= 2 ? 80 : r >= 1 ? 60 : 40; } });
def("Pluck|Bug Bite", { power: (c) => (isBerry(c.target.mon.item) ? 120 : 60), onHit: (c, t) => { if (isBerry(t.mon.item) && !(t.mon.b?.substitute > 0)) { c.say(`${nameOf(c.actor.mon)} ate ${nameOf(t.mon)}'s ${t.mon.item}!`); bstate(t.mon).lastItem = t.mon.item; t.mon.item = ""; bstate(c.actor.mon).ateBerry = true; } } });
def("Knock Off", { damageMult: (c) => (c.target.mon.item ? 1.5 : 1), onHit: (c, t) => { if (t.mon.item && t.mon.ability !== "Sticky Hold") { c.say(`${nameOf(c.actor.mon)} knocked off ${nameOf(t.mon)}'s ${t.mon.item}!`); bstate(t.mon).lastItem = t.mon.item; t.mon.item = ""; } } });
const TYPE_LIST = ["Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel", "Fire", "Water", "Grass", "Electric", "Psychic", "Ice", "Dragon", "Dark"];
const hashOf = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
def("Hidden Power", { type: (c) => TYPE_LIST[hashOf(c.actor.mon.id || c.actor.mon.name) % TYPE_LIST.length] });   // a steady type per Pokémon: the app has no IVs
def("Return", { power: (c) => Math.max(1, Math.min(102, Math.floor(friendshipOf(c.actor.mon) / 2.5))) });   // friendship / 2.5 (js/pokemon/friendship.js)
def("Frustration", { power: (c) => Math.max(1, Math.min(102, Math.floor((255 - friendshipOf(c.actor.mon)) / 2.5))) });
def("Magnitude", { power: (c) => { if (!S(c).mag) { const r = c.rng(); const [m, p] = r < 0.05 ? [4, 10] : r < 0.15 ? [5, 30] : r < 0.35 ? [6, 50] : r < 0.65 ? [7, 70] : r < 0.85 ? [8, 90] : r < 0.95 ? [9, 110] : [10, 150]; S(c).mag = p; c.say(`Magnitude ${m}!`); } return S(c).mag; } });
// ---- damage worked out differently
def("Psyshock|Psystrike|Secret Sword", { calc: { defStat: "def" } });
def("Foul Play", { calc: { atkFrom: "target" } });
def("Chip Away|Sacred Sword|Darkest Lariat", { calc: { ignoreTargetStages: true } });
def("Light That Burns The Sky", { calc: { higherAtk: true }, ignoreAbility: true });
def("Sunsteel Strike|Moongeist Beam|Searing Sunraze Smash|Menacing Moonraze Maelstrom", { ignoreAbility: true });
def("Core Enforcer", { onHit: (c, t) => { if (c.field.round.moved.includes(t.id)) { bstate(t.mon).noAbility = true; c.say(`${nameOf(t.mon)}'s ability was suppressed!`); } } });
// ---- curing conditions
const cure = (mon, c) => { if (hasStatus(mon)) { mon.status = "None"; delete bstate(mon).sleepLeft; delete bstate(mon).toxic; return true; } return false; };
def("Refresh", { selfOnly: true, noEffects: true, onUse: (c) => { if (!["Burn", "Poison", "Paralysis"].includes(c.actor.mon.status)) return false; cure(c.actor.mon, c); c.say(`${nameOf(c.actor.mon)} soothed its status!`); } });
def("Psycho Shift", { noEffects: true, onTarget: (c, t) => { const s = c.actor.mon.status; if (!hasStatus(c.actor.mon) || hasStatus(t.mon)) return false; t.mon.status = s; cure(c.actor.mon, c); c.say(`${nameOf(t.mon)} took on the status!`); } });
def("Sparkling Aria", { onHit: (c, t) => { if (t.mon.status === "Burn") { t.mon.status = "None"; c.say(`${nameOf(t.mon)}'s burn was cured!`); } } });
const healParty = (c) => { let n = 0; for (const x of party(c)) if (cure(x.mon, c)) n++; c.say("A soothing bell chimed. The party's status problems were cured!"); if (!n) return false; };
def("Heal Bell|Aromatherapy", { selfOnly: true, onUse: healParty });
def("Stuff Cheeks", { selfOnly: true, onUse: healParty });
def("Healing Wish|Lunar Dance", { selfOnly: true, onUse: (c) => { c.field.sides[sideOf(c.actor)].wishHeal = true; c.say(`${nameOf(c.actor.mon)} is sacrificing itself for its replacement!`); } });

// =====================================================================================================================
// TIER 3
// ---- two-turn moves
def("Razor Wind", { twoTurn: { msg: "whipped up a whirlwind!" } });
def("Solar Beam|Solar Blade", { twoTurn: { msg: "absorbed light!", skipIn: "sun" } });
def("Skull Bash", { twoTurn: { msg: "tucked in its head!", onCharge: (c) => boost(c, c.actor.mon, "def", 1) } });
def("Sky Attack", { twoTurn: { msg: "became cloaked in a harsh light!" } });
def("Freeze Shock", { twoTurn: { msg: "became cloaked in a freezing light!" } });
def("Ice Burn", { twoTurn: { msg: "became cloaked in freezing air!" } });
def("Geomancy", { selfOnly: true, twoTurn: { msg: "is absorbing power!" } });
// ---- two-turn moves that vanish
def("Fly|Bounce", { twoTurn: { msg: "flew up high!", vanish: "air" } });
def("Dig", { twoTurn: { msg: "burrowed its way under the ground!", vanish: "ground" } });
def("Dive", { twoTurn: { msg: "hid underwater!", vanish: "water" } });
def("Shadow Force|Phantom Force", { twoTurn: { msg: "vanished instantly!", vanish: "shadow" }, ignoreProtect: true, hitsVanished: true });
def("Sky Drop", { twoTurn: { msg: "took the target into the sky!", vanish: "air", onCharge: (c) => { const t = firstTarget(c); if (t && !c.field.round.moved.includes(t.id)) bstate(t.mon).flinch = true; } } });
// ---- resting after the attack
def("Hyper Beam|Blast Burn|Hydro Cannon|Frenzy Plant|Giga Impact|Rock Wrecker|Roar Of Time|Prismatic Laser|Meteor Assault|Eternabeam", { recharge: true });
// ---- trapping
const trapMove = (name, frac) => def(name, { onHit: (c, t) => { const b = bstate(t.mon); if (b.trap || types(c, t).includes("Ghost")) return; b.trap = { n: 2 + Math.floor(c.rng() * 4), frac, by: c.actor.id, name: c.move.name }; c.say(`${nameOf(t.mon)} was trapped by ${c.move.name}!`); } });
for (const n of ["Bind", "Wrap", "Fire Spin", "Clamp", "Sand Tomb", "Magma Storm", "Infestation", "Snap Trap"]) trapMove(n, 1 / 8);
trapMove("Whirlpool", 1 / 16);
const noEscape = (c, t) => { if (types(c, t).includes("Ghost")) return false; bstate(t.mon).noEscape = true; c.say(`${nameOf(t.mon)} can no longer escape!`); };
def("Mean Look|Spider Web|Block", { onTarget: noEscape });
def("Thousand Waves|Spirit Shackle|Anchor Shot", { onHit: (c, t) => noEscape(c, t) });
def("Fairy Lock", { selfOnly: true, onUse: (c) => { for (const x of everyone(c)) bstate(x.mon).noEscape = 1; c.say("No one will be able to run away during the next turn!"); } });
def("No Retreat", { selfOnly: true, onUse: (c) => { const b = bstate(c.actor.mon); if (b.noRetreat) return false; b.noRetreat = true; b.noEscape = true; } });
// ---- end-of-turn and delayed effects
def("Leech Seed", { onTarget: (c, t) => { const b = bstate(t.mon); if (b.seeded || types(c, t).includes("Grass")) return false; b.seeded = c.actor.id; c.say(`${nameOf(t.mon)} was seeded!`); } });
def("Jaw Lock", { onHit: (c, t) => { const b = bstate(t.mon); if (!b.seeded && !types(c, t).includes("Grass")) { b.seeded = c.actor.id; c.say(`${nameOf(t.mon)} was seeded!`); } } });
def("Nightmare", { onTarget: (c, t) => { if (t.mon.status !== "Sleep" || t.mon.b?.nightmare) return false; bstate(t.mon).nightmare = true; c.say(`${nameOf(t.mon)} began having a nightmare!`); } });
def("Curse", {
  targets: (c) => (types(c, c.actor).includes("Ghost") ? c.targets : [c.actor]), noEffects: true,
  onTarget: (c, t) => {
    const a = c.actor;
    if (types(c, a).includes("Ghost") && t !== a) {
      if (t.mon.b?.curse) return false;
      hurt(c.ctx, a, Math.floor(maxHpOf(c.state, a.mon) / 2), "Curse"); bstate(t.mon).curse = true; c.say(`${nameOf(a.mon)} cut its own HP and laid a curse on ${nameOf(t.mon)}!`);
    } else { boost(c, a.mon, "spe", -1); boost(c, a.mon, "atk", 1); boost(c, a.mon, "def", 1); }
  },
});
def("Ingrain", { selfOnly: true, onUse: (c) => { const b = bstate(c.actor.mon); if (b.ingrain) return false; b.ingrain = true; b.noEscape = true; c.say(`${nameOf(c.actor.mon)} planted its roots!`); } });
def("Aqua Ring", { selfOnly: true, onUse: (c) => { const b = bstate(c.actor.mon); if (b.aquaRing) return false; b.aquaRing = true; c.say(`${nameOf(c.actor.mon)} surrounded itself with a veil of water!`); } });
def("Toxic", { toxic: true });
def("Poison Fang", { toxic: true });
def("Perish Song", { selfOnly: true, onUse: (c) => { for (const x of everyone(c)) { const b = bstate(x.mon); if (!b.perish) b.perish = 4; } c.say("All Pokémon that heard the song will faint in three turns!"); } });
def("Yawn", { onTarget: (c, t) => { const b = bstate(t.mon); if (b.yawn || hasStatus(t.mon) || sleepBlocked(c.ctx, t)) return false; b.yawn = 2; c.say(`${nameOf(t.mon)} grew drowsy!`); } });
def("Wish", { selfOnly: true, onUse: (c) => { const b = bstate(c.actor.mon); if (b.wish) return false; b.wish = { n: 2, hp: Math.floor(maxHpOf(c.state, c.actor.mon) / 2) }; c.say(`${nameOf(c.actor.mon)} made a wish!`); } });
def("Future Sight|Doom Desire", { future: true });
def("Stockpile", { selfOnly: true, onUse: (c) => { const b = bstate(c.actor.mon); if ((b.stockpile || 0) >= 3) return false; b.stockpile = (b.stockpile || 0) + 1; c.say(`${nameOf(c.actor.mon)} stockpiled ${b.stockpile}!`); boost(c, c.actor.mon, "def", 1, true); boost(c, c.actor.mon, "spd", 1, true); } });
const unstock = (c) => { const m = c.actor.mon, b = bstate(m), n = b.stockpile || 0; if (n) { m.stages = { ...(m.stages || {}), def: clamp6((m.stages?.def || 0) - n), spd: clamp6((m.stages?.spd || 0) - n) }; } delete b.stockpile; };
def("Swallow", { selfOnly: true, noEffects: true, onUse: (c) => { const n = bstate(c.actor.mon).stockpile || 0; if (!n) return false; heal(c.ctx, c.actor, maxHpOf(c.state, c.actor.mon) * (n === 1 ? 1 / 4 : n === 2 ? 1 / 2 : 1), "Swallow"); unstock(c); } });
def("Spit Up", { pre: (c) => (c.actor.mon.b?.stockpile ? null : "But it failed!"), power: (c) => 100 * (c.actor.mon.b?.stockpile || 1), after: (c) => unstock(c) });
def("Magnet Rise", { selfOnly: true, onUse: (c) => { const b = bstate(c.actor.mon); if (b.magnetRise) return false; b.magnetRise = 5; c.say(`${nameOf(c.actor.mon)} floated up with electromagnetism!`); } });
// ---- limits on what a Pokémon can do
def("Taunt", { onTarget: (c, t) => { if (t.mon.b?.taunt) return false; bstate(t.mon).taunt = 3; c.say(`${nameOf(t.mon)} fell for the taunt!`); } });
def("Encore", { onTarget: (c, t) => { const last = t.mon.b?.last?.name; if (!last || t.mon.b?.encore) return false; bstate(t.mon).encore = { move: last, n: 2 + Math.floor(c.rng() * 5) }; c.say(`${nameOf(t.mon)} must do an encore of ${last}!`); } });
def("Disable", { onTarget: (c, t) => { const last = t.mon.b?.last?.name; if (!last || t.mon.b?.disable) return false; bstate(t.mon).disable = { move: last, n: 1 + Math.floor(c.rng() * 8) }; c.say(`${nameOf(t.mon)}'s ${last} was disabled!`); } });
def("Torment", { onTarget: (c, t) => { if (t.mon.b?.torment) return false; bstate(t.mon).torment = true; c.say(`${nameOf(t.mon)} was subjected to torment!`); } });
def("Imprison", { selfOnly: true, onUse: (c) => { bstate(c.actor.mon).imprison = true; c.say(`${nameOf(c.actor.mon)} sealed any moves it shares with the opposing Pokémon!`); } });
def("Heal Block", { onTarget: (c, t) => { if (t.mon.b?.healBlock) return false; bstate(t.mon).healBlock = 5; c.say(`${nameOf(t.mon)} was prevented from healing!`); } });
def("Embargo", { onTarget: (c, t) => { if (t.mon.b?.embargo) return false; bstate(t.mon).embargo = 5; c.say(`${nameOf(t.mon)} can't use items anymore!`); } });
def("Throat Chop", { onHit: (c, t) => { bstate(t.mon).throatChop = 2; c.say(`${nameOf(t.mon)} can't use sound-based moves!`); } });
def("Instruct", { onTarget: (c, t) => { const last = t.mon.b?.last?.name; if (!last || last === "Instruct") return false; c.say(`${nameOf(t.mon)} followed ${nameOf(c.actor.mon)}'s instructions!`); const foes = c.ctx.combatants.filter((x) => !x.benched && sideOf(x) !== sideOf(t) && !isFainted(c.state, x)); c.runAs(t, last, foes.slice(0, 1)); } });
def("Last Resort", { pre: (c) => { const known = (c.actor.mon.moves || []).filter(Boolean); const used = c.actor.mon.b?.used || []; return known.length > 1 && known.filter((m) => m !== "Last Resort").every((m) => used.includes(m)) ? null : "But it failed!"; } });
def("Belch", { pre: (c) => (c.actor.mon.b?.ateBerry ? null : "But it failed!") });
def("Uproar", { onHit: (c) => { const b = bstate(c.actor.mon); if (!b.uproar) { b.uproar = { n: 3 }; } else b.uproar.n -= 1; if (b.uproar.n <= 0) { delete b.uproar; c.say(`${nameOf(c.actor.mon)} calmed down.`); } else c.say(`${nameOf(c.actor.mon)} is making an uproar!`); } });
def("Attract", { onTarget: (c, t) => { if (t.mon.b?.attract || t === c.actor) return false; bstate(t.mon).attract = c.actor.id; c.say(`${nameOf(t.mon)} fell in love with ${nameOf(c.actor.mon)}!`); } });
def("Powder", { onTarget: (c, t) => { bstate(t.mon).powder = true; c.say(`${nameOf(t.mon)} is covered in powder!`); } });
// ---- protection
def("Protect|Detect", { selfOnly: true, protectSelf: "protect" });
def("Max Guard", { selfOnly: true, protectSelf: "max" });
def("Endure", { selfOnly: true, protectSelf: "endure" });
def("Spiky Shield", { selfOnly: true, protectSelf: "spiky" });
def("Kings Shield", { selfOnly: true, protectSelf: "king" });
def("Baneful Bunker", { selfOnly: true, protectSelf: "baneful" });
def("Mat Block", { selfOnly: true, protectSelf: "mat", pre: (c) => ((c.actor.mon.b?.turnsOut || 0) === 0 ? null : "But it failed!") });
def("Quick Guard", { selfOnly: true, protectSelf: "quick" });
def("Wide Guard", { selfOnly: true, protectSelf: "wide" });
def("Crafty Shield", { selfOnly: true, protectSelf: "crafty" });
def("Feint", { ignoreProtect: true, onHit: (c, t) => { if (t.mon.b?.protect) { delete t.mon.b.protect; c.say(`${nameOf(t.mon)} fell for the feint!`); } } });
def("Hyperspace Hole|Hyperspace Fury", { ignoreProtect: true, onHit: (c, t) => { if (t.mon.b?.protect) { delete t.mon.b.protect; c.say(`${nameOf(t.mon)}'s protection was broken!`); } } });
def("Magic Coat", { selfOnly: true, onUse: (c) => { bstate(c.actor.mon).magicCoat = true; c.say(`${nameOf(c.actor.mon)} shrouded itself with Magic Coat!`); } });
def("Beak Blast", { twoTurn: { msg: "started heating up its beak!", onCharge: (c) => { bstate(c.actor.mon).beakBlast = true; } }, after: (c) => { delete bstate(c.actor.mon).beakBlast; } });
def("Substitute", { selfOnly: true, onUse: (c) => { const m = c.actor.mon, q = Math.floor(maxHpOf(c.state, m) / 4); if (m.b?.substitute > 0 || hpOf(c.state, m) <= q) return false; hurt(c.ctx, c.actor, q, "Substitute"); bstate(m).substitute = q; c.say(`${nameOf(m)} put in a substitute!`); } });
def("Destiny Bond", { selfOnly: true, onUse: (c) => { bstate(c.actor.mon).destinyBond = true; c.say(`${nameOf(c.actor.mon)} is trying to take its foe down with it!`); } });
// ---- items and abilities (changes last for the battle: the battle's copy of the Pokémon is thrown away afterwards)
const swapItems = (c, t) => { if (!c.actor.mon.item && !t.mon.item) return false; if (t.mon.ability === "Sticky Hold") return false; const a = c.actor.mon.item || ""; c.actor.mon.item = t.mon.item || ""; t.mon.item = a; c.say(`${nameOf(c.actor.mon)} switched items with its target!`); };
def("Trick|Switcheroo", { onTarget: swapItems });
const steal = (c, t) => { if (!t.mon.item || c.actor.mon.item || t.mon.ability === "Sticky Hold" || t.mon.b?.substitute > 0) return; c.actor.mon.item = t.mon.item; t.mon.item = ""; c.say(`${nameOf(c.actor.mon)} stole ${nameOf(t.mon)}'s ${c.actor.mon.item}!`); };
def("Thief|Covet", { onHit: steal });
def("Bestow", { onTarget: (c, t) => { if (!c.actor.mon.item || t.mon.item) return false; t.mon.item = c.actor.mon.item; c.actor.mon.item = ""; c.say(`${nameOf(t.mon)} received ${t.mon.item}!`); } });
def("Recycle", { selfOnly: true, onUse: (c) => { const b = c.actor.mon.b; if (!b?.lastItem || c.actor.mon.item) return false; c.actor.mon.item = b.lastItem; delete b.lastItem; c.say(`${nameOf(c.actor.mon)} found one ${c.actor.mon.item}!`); } });
def("Incinerate", { onHit: (c, t) => { if (isBerry(t.mon.item) && !(t.mon.b?.substitute > 0)) { c.say(`${nameOf(t.mon)}'s ${t.mon.item} was burned up!`); t.mon.item = ""; } } });
def("Skill Swap", { onTarget: (c, t) => { const a = c.actor.mon.ability; c.actor.mon.ability = t.mon.ability; t.mon.ability = a; c.say(`${nameOf(c.actor.mon)} swapped abilities with its target!`); } });
def("Role Play", { onTarget: (c, t) => { c.actor.mon.ability = t.mon.ability; c.say(`${nameOf(c.actor.mon)} copied ${nameOf(t.mon)}'s ${t.mon.ability || "ability"}!`); } });
def("Worry Seed", { onTarget: (c, t) => { t.mon.ability = "Insomnia"; c.say(`${nameOf(t.mon)} acquired Insomnia!`); } });
def("Simple Beam", { onTarget: (c, t) => { t.mon.ability = "Simple"; c.say(`${nameOf(t.mon)} acquired Simple!`); } });
def("Entrainment", { onTarget: (c, t) => { t.mon.ability = c.actor.mon.ability; c.say(`${nameOf(t.mon)} acquired ${t.mon.ability || "the ability"}!`); } });
def("Gastro Acid", { onTarget: (c, t) => { bstate(t.mon).noAbility = true; c.say(`${nameOf(t.mon)}'s ability was suppressed!`); } });
// ---- type changes
const setTypes = (x, list) => { bstate(x.mon).types = list; };
const addType = (c, x, type) => { const cur = types(c, x); if (cur.includes(type)) return false; setTypes(x, cur.length >= 2 ? [cur[0], type] : [...cur, type]); };
const TERRAIN_TYPE = { grassy: "Grass", electric: "Electric", misty: "Fairy", psychic: "Psychic" };
def("Soak", { onTarget: (c, t) => { setTypes(t, ["Water"]); c.say(`${nameOf(t.mon)} transformed into the Water type!`); } });
def("Conversion", { selfOnly: true, onUse: (c) => {
  const ts = [...new Set((c.actor.mon.moves || []).map((n) => c.state.moves[c.state.moveByName.get(n)]?.type).filter(Boolean))].filter((x) => !types(c, c.actor).includes(x));
  if (!ts.length) return false; const t = pickOne(c, ts); setTypes(c.actor, [t]); c.say(`${nameOf(c.actor.mon)} transformed into the ${t} type!`);
} });
def("Conversion 2", { selfOnly: true, onUse: (c) => {
  const hit = lastHit(c.actor.mon); const m = hit && c.state.moves[c.state.moveByName.get(hit.move)]; if (!m?.type) return false;
  const opts = TYPE_LIST.concat(["Normal", "Fairy"]).filter((t) => c.state.typeEffectiveness(m.type, t) < 1);
  if (!opts.length) return false; const t = pickOne(c, opts); setTypes(c.actor, [t]); c.say(`${nameOf(c.actor.mon)} transformed into the ${t} type!`);
} });
def("Camouflage", { selfOnly: true, onUse: (c) => { const t = TERRAIN_TYPE[terrainOf(c.field)] || "Normal"; setTypes(c.actor, [t]); c.say(`${nameOf(c.actor.mon)} transformed into the ${t} type!`); } });
def("Reflect Type", { onTarget: (c, t) => { setTypes(c.actor, types(c, t)); c.say(`${nameOf(c.actor.mon)}'s type changed to match ${nameOf(t.mon)}'s!`); } });
def("Trick Or Treat", { onTarget: (c, t) => { if (addType(c, t, "Ghost") === false) return false; c.say(`${nameOf(t.mon)} was given the Ghost type!`); } });
def("Forests Curse", { onTarget: (c, t) => { if (addType(c, t, "Grass") === false) return false; c.say(`${nameOf(t.mon)} was given the Grass type!`); } });
// ---- what happens to the next move
def("Mind Reader|Lock On", { onTarget: (c, t) => { bstate(c.actor.mon).lockOn = t.id; c.say(`${nameOf(c.actor.mon)} took aim at ${nameOf(t.mon)}!`); } });
def("Telekinesis", { onTarget: (c, t) => { if (t.mon.b?.telekinesis) return false; const b = bstate(t.mon); b.telekinesis = 3; b.magnetRise = Math.max(b.magnetRise || 0, 3); c.say(`${nameOf(t.mon)} was hurled into the air!`); } });
def("Foresight|Odor Sleuth", { onTarget: (c, t) => { bstate(t.mon).foresight = true; c.say(`${nameOf(t.mon)} was identified!`); } });
def("Miracle Eye", { onTarget: (c, t) => { bstate(t.mon).miracleEye = true; c.say(`${nameOf(t.mon)} was identified!`); } });
def("Charge", { selfOnly: true, onUse: (c) => { bstate(c.actor.mon).charged = true; c.say(`${nameOf(c.actor.mon)} began charging power!`); } });
def("Mist", { selfOnly: true, noEffects: true, onUse: (c) => setSideTimer(c.ctx, sideOf(c.actor), "mist", 5) ? undefined : false });
// ---- a move's type or what it is effective against
const WEATHER_TYPE = { rain: "Water", sun: "Fire", sand: "Rock", hail: "Ice" };
def("Weather Ball", { type: (c) => WEATHER_TYPE[weatherOf(c.field)] || "Normal", power: (c) => (weatherOf(c.field) ? 100 : 50) });
const ITEM_TYPE = { "Draco Plate": "Dragon", "Dread Plate": "Dark", "Earth Plate": "Ground", "Fist Plate": "Fighting", "Flame Plate": "Fire", "Icicle Plate": "Ice", "Insect Plate": "Bug", "Iron Plate": "Steel", "Meadow Plate": "Grass", "Mind Plate": "Psychic", "Pixie Plate": "Fairy", "Sky Plate": "Flying", "Splash Plate": "Water", "Spooky Plate": "Ghost", "Stone Plate": "Rock", "Toxic Plate": "Poison", "Zap Plate": "Electric", "Burn Drive": "Fire", "Chill Drive": "Ice", "Douse Drive": "Water", "Shock Drive": "Electric" };
export const itemType = (item) => ITEM_TYPE[item] || (/^(\w+) Memory$/.exec(item || "")?.[1]) || null;
def("Judgment|Techno Blast|Multi Attack", { type: (c) => itemType(c.actor.mon.item) || "Normal" });
def("Revelation Dance", { type: (c) => types(c, c.actor)[0] || "Normal" });
def("Freeze Dry", { superVs: ["Water"] });
def("Flying Press", { alsoType: "Flying" });
def("Synchronoise", { targets: (c) => { const mine = types(c, c.actor); return c.targets.filter((t) => types(c, t).some((x) => mine.includes(x))); } });
def("Thousand Arrows", { hitsFlying: true, onHit: (c, t) => { bstate(t.mon).smackedDown = true; if (t.mon.b.vanish === "air") delete t.mon.b.vanish; c.say(`${nameOf(t.mon)} fell straight down!`); } });
def("Smack Down", { onHit: (c, t) => { bstate(t.mon).smackedDown = true; delete t.mon.b.magnetRise; if (t.mon.b.vanish === "air") delete t.mon.b.vanish; c.say(`${nameOf(t.mon)} fell straight down!`); } });
def("Burn Up", { pre: (c) => (types(c, c.actor).includes("Fire") ? null : "But it failed!"), after: (c) => { setTypes(c.actor, types(c, c.actor).filter((x) => x !== "Fire")); c.say(`${nameOf(c.actor.mon)} burned itself out!`); } });
const TERRAIN_MOVE = { grassy: "Energy Ball", electric: "Thunderbolt", misty: "Moonblast", psychic: "Psychic" };
def("Natures Power|Nature Power", { noEffects: true, onUse: (c) => { const m = TERRAIN_MOVE[terrainOf(c.field)] || "Tri Attack"; c.say(`${c.move.name} turned into ${m}!`); c.run(m, c.targets, { nested: true }); } });
def("Secret Power", { onHit: (c, t) => {
  if (c.rng() >= 0.3 || t.mon.b?.substitute > 0) return;
  const tr = terrainOf(c.field);
  if (tr === "misty") boost(c, t.mon, "spa", -1); else if (tr === "psychic") boost(c, t.mon, "spe", -1);
  else if (!hasStatus(t.mon)) { t.mon.status = tr === "grassy" ? "Sleep" : "Paralysis"; c.say(`${nameOf(t.mon)} ${tr === "grassy" ? "fell asleep" : "is paralyzed"}!`); }
} });
// ---- power from items and berries
const FLING = { "Iron Ball": 130, "Hard Stone": 100, "Stone Plate": 90, "Light Ball": 30, "Razor Claw": 80, "Rare Bone": 100, "King's Rock": 30, "Shell Bell": 30, "Poison Barb": 70, "Quick Claw": 80, "Flame Orb": 30, "Toxic Orb": 30, "Sharp Beak": 50, "Deep Sea Tooth": 90, "Dragon Fang": 70, "Hard stone": 100, "Metal Coat": 30, "Leftovers": 10, "Big Root": 10 };
def("Fling", { pre: (c) => (c.actor.mon.item ? null : "But it failed!"), power: (c) => FLING[c.actor.mon.item] || (isBerry(c.actor.mon.item) ? 10 : 30), after: (c) => { bstate(c.actor.mon).lastItem = c.actor.mon.item; c.actor.mon.item = ""; } });
const BERRY_TYPE = { Cheri: "Fire", Chesto: "Water", Pecha: "Electric", Rawst: "Grass", Aspear: "Ice", Leppa: "Fighting", Oran: "Poison", Persim: "Ground", Lum: "Flying", Sitrus: "Psychic", Figy: "Bug", Wiki: "Rock", Mago: "Ghost", Aguav: "Dragon", Iapapa: "Dark", Occa: "Fire", Passho: "Water", Wacan: "Electric", Rindo: "Grass", Yache: "Ice", Chople: "Fighting", Kebia: "Poison", Shuca: "Ground", Coba: "Flying", Payapa: "Psychic", Tanga: "Bug", Charti: "Rock", Kasib: "Ghost", Haban: "Dragon", Colbur: "Dark", Babiri: "Steel", Chilan: "Normal", Liechi: "Grass", Ganlon: "Ice", Salac: "Fighting", Petaya: "Poison", Apicot: "Ground", Lansat: "Flying", Starf: "Psychic", Enigma: "Bug", Micle: "Rock", Custap: "Ghost", Jaboca: "Dragon", Rowap: "Dark" };
const berryName = (item) => (/^(\w+) Berry$/.exec(item || "")?.[1]);
def("Natural Gift", { pre: (c) => (BERRY_TYPE[berryName(c.actor.mon.item)] ? null : "But it failed!"), type: (c) => BERRY_TYPE[berryName(c.actor.mon.item)] || "Normal", power: () => 80, after: (c) => { bstate(c.actor.mon).lastItem = c.actor.mon.item; c.actor.mon.item = ""; } });

// =====================================================================================================================
// TIER 4
// ---- what happened earlier this turn or battle
const moved = (c, x) => c.field.round.moved.includes(x.id);
def("Counter", { targets: (c) => { const h = lastHit(c.actor.mon, "Physical"); const t = h && c.find(h.by); return t && !isFainted(c.state, t) ? [t] : []; }, fixedDamage: (c) => { const h = lastHit(c.actor.mon, "Physical"); return h ? h.dmg * 2 : 0; } });
def("Mirror Coat", { targets: (c) => { const h = lastHit(c.actor.mon, "Special"); const t = h && c.find(h.by); return t && !isFainted(c.state, t) ? [t] : []; }, fixedDamage: (c) => { const h = lastHit(c.actor.mon, "Special"); return h ? h.dmg * 2 : 0; } });
def("Metal Burst", { targets: (c) => { const h = lastHit(c.actor.mon); const t = h && c.find(h.by); return t && !isFainted(c.state, t) ? [t] : []; }, fixedDamage: (c) => { const h = lastHit(c.actor.mon); return h ? Math.floor(h.dmg * 1.5) : 0; } });
def("Bide", {
  pre: (c) => null,
  fixedDamage: (c) => { const b = c.actor.mon.b; return b?.bide ? b.bide.total * 2 : 0; },
  targets: (c) => { const b = c.actor.mon.b; const h = lastHit(c.actor.mon); const t = h && c.find(h.by); return b?.bide && b.bide.n <= 0 && t ? [t] : c.targets; },
  onUse: (c) => {
    const b = bstate(c.actor.mon);
    if (!b.bide) { b.bide = { n: 2, total: 0 }; c.say(`${nameOf(c.actor.mon)} is storing energy!`); c.res.bideStoring = true; return; }
    b.bide.n -= 1;
    if (b.bide.n > 0) { c.say(`${nameOf(c.actor.mon)} is storing energy!`); c.res.bideStoring = true; return; }
  },
  accuracy: () => 100,
  after: (c) => { if (c.actor.mon.b?.bide?.n <= 0) { c.say(`${nameOf(c.actor.mon)} unleashed energy!`); delete c.actor.mon.b.bide; } },
});
def("Revenge|Avalanche", { power: (c) => (c.actor.mon.b?.hitBy?.length ? c.move.power * 2 : c.move.power) });
def("Assurance", { power: (c) => (c.target.mon.b?.hitBy?.length ? 120 : 60) });
def("Payback", { power: (c) => (moved(c, c.target) ? 100 : 50) });
def("Stomping Tantrum", { power: (c) => (c.prevFailed ? 150 : 75) });
def("Retaliate", { power: (c) => (c.ctx.combatants.some((x) => sideOf(x) === sideOf(c.actor) && x !== c.actor && !x.benched && isFainted(c.state, x)) ? 140 : 70) });
// Rollout, Ice Ball and Fury Cutter: the power doubles with each hit in a row. Rollout and Ice Ball also lock the user in (see
// lockedMoveFor) for five turns, and Defense Curl first doubles them again. A miss, a move that fails or is blocked, a
// protected or immune target, or the user being stopped (asleep, flinched, ...) ends the streak; the engine clears it when
// the user is stopped or uses something else (battleEngine.js).
const streakRule = (key, max, lock) => ({
  power: (c) => c.move.power * Math.pow(2, Math.min(max, c.actor.mon.b?.[key]?.n || 0)) * (lock && c.actor.mon.b?.curled ? 2 : 1),
  onMiss: (c) => { delete bstate(c.actor.mon)[key]; },
  after: (c) => {
    const b = bstate(c.actor.mon), cur = b[key];
    if (!(c.dealt || []).some((d) => !d.protectedBy && d.damage > 0)) { delete b[key]; return; }
    const n = (cur?.move === c.move.name ? cur.n : 0) + 1;
    if (lock && n >= 5) delete b[key]; else b[key] = { move: c.move.name, n };
  },
});
def("Rollout|Ice Ball", streakRule("roll", 4, true));
def("Fury Cutter", streakRule("cutter", 4, false));
def("Defense Curl", { after: (c) => { bstate(c.actor.mon).curled = true; } });
def("Echoed Voice", { power: (c) => { const e = c.field.sides[sideOf(c.actor)].echo; return Math.min(200, 40 * Math.min(5, e && e.round >= (c.field.n || 0) - 1 ? e.n + 1 : 1)); }, after: (c) => { const s = c.field.sides[sideOf(c.actor)]; const e = s.echo; s.echo = { n: e && e.round >= (c.field.n || 0) - 1 ? e.n + 1 : 1, round: c.field.n || 0 }; } });
def("Round", { power: (c) => ((c.field.round.rounds || 0) > 0 ? 120 : 60), after: (c) => { c.field.round.rounds = (c.field.round.rounds || 0) + 1; } });
def("First Impression|Fake Out", { pre: (c) => ((c.actor.mon.b?.turnsOut || 0) === 0 ? null : "But it failed!") });
// Low Kick and Grass Knot hit harder the heavier the target; Heavy Slam and Heat Crash the lighter the target is next to the user
const byTargetWeight = (c) => { const kg = weightOf(c.state, c.target.mon); return kg < 10 ? 20 : kg < 25 ? 40 : kg < 50 ? 60 : kg < 100 ? 80 : kg < 200 ? 100 : 120; };
const byWeightRatio = (c) => { const r = weightOf(c.state, c.target.mon) / weightOf(c.state, c.actor.mon); return r <= 0.2 ? 120 : r <= 0.25 ? 100 : r <= 1 / 3 ? 80 : r <= 0.5 ? 60 : 40; };
def("Low Kick|Grass Knot", { power: byTargetWeight });
def("Heavy Slam|Heat Crash", { power: byWeightRatio });
def("Pursuit", { power: (c) => (c.target.cameInFor ? 80 : 40) });
def("Sucker Punch", { pre: (c) => { const t = firstTarget(c); return t && moved(c, t) ? "But it failed!" : null; } });
def("Focus Punch", { pre: (c) => (c.actor.mon.b?.hitBy?.length ? `${nameOf(c.actor.mon)} lost its focus and couldn't move!` : null) });
def("Shell Trap", { pre: (c) => ((c.actor.mon.b?.hitBy || []).some((h) => h.cat === "Physical") ? null : "But it failed!") });
def("Rage", { onHit: (c) => { bstate(c.actor.mon).rage = true; } });
// ---- weather and terrain
def("Rain Dance", { selfOnly: true, onUse: (c) => setWeather(c.ctx, "rain") || false });
def("Sunny Day", { selfOnly: true, onUse: (c) => setWeather(c.ctx, "sun") || false });
def("Sandstorm", { selfOnly: true, onUse: (c) => setWeather(c.ctx, "sand") || false });
def("Hail", { selfOnly: true, onUse: (c) => setWeather(c.ctx, "hail") || false });
def("Aurora Veil", { selfOnly: true, onUse: (c) => (weatherOf(c.field) === "hail" ? setSideTimer(c.ctx, sideOf(c.actor), "auroraVeil", 5) || false : false) });
def("Grassy Terrain", { selfOnly: true, onUse: (c) => setTerrain(c.ctx, "grassy") || false });
def("Electric Terrain", { selfOnly: true, onUse: (c) => setTerrain(c.ctx, "electric") || false });
def("Misty Terrain", { selfOnly: true, onUse: (c) => setTerrain(c.ctx, "misty") || false });
def("Psychic Terrain", { selfOnly: true, onUse: (c) => setTerrain(c.ctx, "psychic") || false });
def("Genesis Supernova", { after: (c) => { setTerrain(c.ctx, "psychic"); } });
def("Splintered Stormshards", { after: (c) => { if (c.field.terrain) { c.field.terrain = null; c.say("The terrain disappeared!"); } } });
// ---- screens, hazards and other conditions of one side
const sideMove = (names, key, turns) => def(names, { selfOnly: true, onUse: (c) => setSideTimer(c.ctx, sideOf(c.actor), key, turns) || false });
sideMove("Reflect", "reflect", 5); sideMove("Light Screen", "lightScreen", 5); sideMove("Safeguard", "safeguard", 5); sideMove("Tailwind", "tailwind", 4); sideMove("Lucky Chant", "luckyChant", 5);
const hazard = (name, key, max, text) => def(name, { selfOnly: true, onUse: (c) => { const foe = sideOf(c.actor) === "A" ? "B" : "A", s = c.field.sides[foe]; if ((s[key] || 0) >= max) return false; s[key] = max === 1 ? true : (s[key] || 0) + 1; c.say(text); c.note(`${name} on side ${foe}`); } });
hazard("Spikes", "spikes", 3, "Spikes were scattered on the opposing side!");
hazard("Toxic Spikes", "toxicSpikes", 2, "Poison spikes were scattered on the opposing side!");
hazard("Stealth Rock", "rocks", 1, "Pointed stones float in the air around the opposing side!");
hazard("Sticky Web", "web", 1, "A sticky web spread out on the opposing side!");
const PLEDGES = { "Water Pledge": "water", "Fire Pledge": "fire", "Grass Pledge": "grass" };
const pledge = (name) => def(name, { onHit: (c, t) => {
  const mine = PLEDGES[name], seen = c.field.round.pledge;
  if (seen && seen.by !== c.actor.id && seen.type !== mine && sideOf(c.find(seen.by) || c.actor) === sideOf(c.actor)) {
    const pair = [seen.type, mine].sort().join("+"), foe = sideOf(t);
    const key = { "fire+water": "rainbow", "fire+grass": "fire", "grass+water": "swamp" }[pair];
    const own = key === "rainbow" ? sideOf(c.actor) : foe;
    c.field.sides[own][key] = 4; c.say(`The two Pledge moves combined: ${key === "rainbow" ? "a rainbow appeared!" : key === "fire" ? "a sea of fire surrounded the opposing side!" : "a swamp enveloped the opposing side!"}`);
    c.field.round.pledge = null;
  } else c.field.round.pledge = { type: mine, by: c.actor.id };
} });
for (const n of Object.keys(PLEDGES)) pledge(n);
def("Brick Break|Psychic Fangs", { breaksScreens: true, preHit: (c, t) => { const s = c.field.sides[sideOf(t)]; if (s.reflect || s.lightScreen || s.auroraVeil) { delete s.reflect; delete s.lightScreen; delete s.auroraVeil; c.say("The screens were shattered!"); } } });
def("Rapid Spin", { onHit: (c) => { const a = c.actor, s = c.field.sides[sideOf(a)]; const b = bstate(a.mon); delete b.trap; delete b.seeded; delete s.spikes; delete s.toxicSpikes; delete s.rocks; delete s.web; boost(c, a.mon, "spe", 1, true); } });
def("Dynamax Cannon", { after: (c) => { setSideTimer(c.ctx, sideOf(c.actor), "lightScreen", 5); } });
def("Snipe Shot", { after: (c) => { setSideTimer(c.ctx, sideOf(c.actor), "reflect", 5); } });
// ---- rooms and other rules of the whole field
const roomMove = (name, key, text) => def(name, { selfOnly: true, onUse: (c) => { if (c.field.rooms[key] > 0) { if (key === "trick") { delete c.field.rooms[key]; c.say("The twisted dimensions returned to normal!"); return; } return false; } c.field.rooms[key] = 5; c.say(text); c.note(`${name} for 5 turns`); if (key === "gravity") for (const x of everyone(c)) { if (x.mon.b) { delete x.mon.b.magnetRise; delete x.mon.b.telekinesis; if (x.mon.b.vanish === "air") { delete x.mon.b.vanish; delete x.mon.b.charge; } } } } });
roomMove("Trick Room", "trick", "The dimensions were twisted! Slower Pokémon move first."); roomMove("Gravity", "gravity", "Gravity intensified!"); roomMove("Wonder Room", "wonder", "Defense and Sp. Def were swapped!");
roomMove("Magic Room", "magic", "Held items lost their effects!"); roomMove("Mud Sport", "mudSport", "Electricity's power was weakened!"); roomMove("Water Sport", "waterSport", "Fire's power was weakened!");
def("Ion Deluge", { selfOnly: true, onUse: (c) => { c.field.round.flags.ionDeluge = true; c.say("A deluge of ions showers the battlefield!"); } });
def("Electrify", { onTarget: (c, t) => { if (moved(c, t)) return false; bstate(t.mon).electrified = true; c.say(`${nameOf(t.mon)}'s moves have been electrified!`); } });
def("Lets Snuggle Forever", { after: (c) => { c.field.round.flags.ionDeluge = true; c.say("A deluge of ions showers the battlefield!"); } });
// ---- switching
def("Whirlwind|Roar", { onTarget: (c, t) => c.forceOut(t) });
def("Circle Throw|Dragon Tail", { onHit: (c, t) => { if (hpOf(c.state, t.mon) > 0 && !(t.mon.b?.substitute > 0)) c.forceOut(t); } });
def("Teleport", { selfOnly: true, onUse: (c) => { if (c.actor.sourceKind === "wild") { c.say(`${nameOf(c.actor.mon)} fled!`); c.res.endsBattle = true; c.actor.benched = true; return; } if (!c.swapOut(c.actor)) return false; } });
def("U Turn|Volt Switch", { after: (c) => { if (hpOf(c.state, c.actor.mon) > 0) c.swapOut(c.actor); } });
def("Baton Pass", { selfOnly: true, onUse: (c) => { if (!c.swapOut(c.actor, { keepEffects: true })) return false; } });
def("Parting Shot", { after: (c) => { if (hpOf(c.state, c.actor.mon) > 0) c.swapOut(c.actor); } });
// ---- friends in a double battle
def("Helping Hand", { onTarget: (c, t) => { if (t === c.actor || moved(c, t)) return false; bstate(t.mon).helpingHand = true; c.say(`${nameOf(c.actor.mon)} is ready to help ${nameOf(t.mon)}!`); } });
def("Follow Me|Rage Powder|Spotlight", { selfOnly: true, onUse: (c) => { bstate(c.actor.mon).redirect = true; c.say(`${nameOf(c.actor.mon)} became the center of attention!`); } });
def("Flame Burst", { onHit: (c, t) => { for (const x of c.ctx.combatants) if (x !== t && !x.benched && sideOf(x) === sideOf(t) && hpOf(c.state, x.mon) > 0) { c.say(`The bursting flame hit ${nameOf(x.mon)}!`); hurt(c.ctx, x, maxHpOf(c.state, x.mon) / 16, "Flame Burst"); } } });
const fusion = (name, other) => def(name, { damageMult: (c) => (c.field.round.used?.includes(other) ? 2 : 1) });
fusion("Fusion Flare", "Fusion Bolt"); fusion("Fusion Bolt", "Fusion Flare");
def("Clangorous Soulblaze", { targets: (c) => c.foes() });

// =====================================================================================================================
// TIER 5
const BANNED = new Set(["Metronome", "Struggle", "Assist", "Copycat", "Mirror Move", "Me First", "Sleep Talk", "Sketch", "Transform", "Mimic", "Nature Power", "Natures Power", "Counter", "Mirror Coat", "Metal Burst", "Bide", "Protect", "Detect", "Endure", "Focus Punch", "Shell Trap", "Beak Blast", "Instruct", "Snatch", "Magic Coat", "Destiny Bond", "Fake Out", "First Impression", "Last Resort", "Belch", "Spit Up", "Swallow", "Spiky Shield", "Kings Shield", "Baneful Bunker", "Mat Block", "Max Guard", "Quick Guard", "Wide Guard", "Crafty Shield", "Whirlwind", "Roar", "Teleport"]);
const runnable = (c, names, banned = BANNED) => names.filter((n) => !banned.has(n) && c.state.moveByName.has(n));
const defaultTargets = (c) => (c.targets.find((t) => t !== c.actor) ? c.targets : c.foes().slice(0, 1));
def("Metronome", { selfOnly: true, noEffects: true, onUse: (c) => { const all = runnable(c, c.state.moves.map((m) => m.name)); const n = pickOne(c, all); c.say(`Metronome picked ${n}!`); c.run(n, defaultTargets(c)); } });
def("Mirror Move", { onTarget: (c, t) => { const last = t.mon.b?.last?.name; if (!last || BANNED.has(last)) return false; c.say(`${nameOf(c.actor.mon)} copied ${last}!`); c.run(last, [t]); } });
def("Copycat", { selfOnly: true, noEffects: true, onUse: (c) => { const last = c.field.prevAny; if (!last || BANNED.has(last) || last === "Copycat") return false; c.say(`${nameOf(c.actor.mon)} copied ${last}!`); c.run(last, defaultTargets(c)); } });
def("Assist", { selfOnly: true, noEffects: true, onUse: (c) => { const names = []; for (const x of party(c)) if (x !== c.actor) for (const n of x.mon.moves || []) if (n) names.push(n); const opts = runnable(c, names); if (!opts.length) return false; const n = pickOne(c, opts); c.say(`Assist picked ${n}!`); c.run(n, defaultTargets(c)); } });
def("Sleep Talk", { selfOnly: true, noEffects: true, whileAsleep: true, pre: (c) => (c.actor.mon.status === "Sleep" ? null : "But it failed!"), onUse: (c) => { const opts = runnable(c, (c.actor.mon.moves || []).filter(Boolean).filter((n) => n !== "Sleep Talk")); if (!opts.length) return false; const n = pickOne(c, opts); c.say(`${nameOf(c.actor.mon)} used ${n} in its sleep!`); c.run(n, defaultTargets(c), { asleep: true }); } });
def("Mimic", { onTarget: (c, t) => { const last = t.mon.b?.last?.name; if (!last || BANNED.has(last) || (c.actor.mon.moves || []).includes(last)) return false; const m = (c.actor.mon.moves || []).slice(); const i = m.indexOf("Mimic"); if (i < 0) return false; m[i] = last; c.actor.mon.moves = m; c.say(`${nameOf(c.actor.mon)} learned ${last}!`); } });
def("Sketch", { onTarget: (c, t) => { const last = t.mon.b?.last?.name; if (!last || BANNED.has(last)) return false; const m = (c.actor.mon.moves || []).slice(); const i = m.indexOf("Sketch"); if (i < 0) return false; m[i] = last; c.actor.mon.moves = m; c.say(`${nameOf(c.actor.mon)} sketched ${last}!`); } });
def("Transform", { onTarget: (c, t) => { const a = c.actor.mon, b = bstate(a); if (b.transform || t.mon.b?.transform || t.mon.b?.substitute > 0) return false; b.origMoves = a.moves; b.origAbility = a.ability; b.transform = { name: t.mon.name }; a.moves = [...(t.mon.moves || [])]; a.ability = t.mon.ability; a.stages = { ...(t.mon.stages || {}) }; b.types = null; delete b.types; c.say(`${nameOf(a)} transformed into ${nameOf(t.mon)}!`); } });
def("After You", { onTarget: (c, t) => { if (moved(c, t) || t === c.actor) return false; c.field.round.next = t.id; c.say(`${nameOf(t.mon)} took the kind offer!`); } });
def("Quash", { onTarget: (c, t) => { if (moved(c, t)) return false; c.field.round.quashed = [...(c.field.round.quashed || []), t.id]; c.say(`${nameOf(t.mon)}'s move was postponed!`); } });
