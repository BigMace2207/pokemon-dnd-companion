// Resolving one move in a battle, whole: the checks before it (recharging, sleep, freeze, flinching, confusion, paralysis,
// restrictions like Taunt), charging, protection, accuracy, how many hits, the damage of each with the weather, terrain,
// screens, critical hits and the move's own rule, then everything it does besides (js/pokemon/moveEffects.js and the rule's
// hooks). Both battle screens call this one function, so a trainer playing their move and the DM running an NPC's get
// exactly the same result. It changes the combatants and the field it is given (the screens pass working copies) and returns
// what to show and log.
//
// The rules for individual moves are in js/pokemon/moveRules.js; the state that lives between moves (weather, screens, hazards,
// each Pokémon's conditions) and what happens when a round ends is in js/pokemon/battleField.js.
//
// A move rule (moveRules.js) may have these parts, all optional; each hook gets one argument c:
//   pre(c)            return a reason to make the move fail before it starts
//   twoTurn           {msg, vanish, skipIn, onCharge}: charge this turn, hit next turn
//   protectSelf       "protect"|"king"|"spiky"|"baneful"|"mat"|"quick"|"wide"|"crafty"|"max"|"endure"
//   targets(c)        choose the targets
//   onUse(c)          changes that don't need a hit (weather, screens, the user's own costs); return false to fail
//   onTarget(c, t)    what a status move does to one target once it lands
//   hits, hitPower    several hits, and each hit's power         crit  critical-hit stage ("always" for a sure one)
//   neverMiss, accuracy(c), sureIf(c)                            power(c), type(c), category(c), damageMult(c), calc {...}
//   floor1, ignoreProtect, ignoreAbility, breaksScreens, hitsFlying, getsPastSub, noEffects, toxic, recharge, crashOnMiss
//   onHit(c, t, dmg) after a target is hit, after(c) when it is all over, onMiss(c)
// c = { ctx, state, field, rng, actor, targets, move, res, rule, target, damage, dealt, run(name, targets), ... }

import { computeBattleDamage } from "./battleMath.js";
import { applyMoveEffects, effectsOf, stageMult } from "./moveEffects.js";
import { resolveConfusion } from "./moveResolution.js";
import { isConfused, clearVolatile } from "./statusEffects.js";
import { d20Roll, checkHit } from "./calc.js";
import {
  normField, bstate, nameOf, sideOf, speciesOf, maxHpOf, hpOf, levelOf, typesOf, isFainted, isGrounded,
  hurt, weatherOf, terrainOf, lockedMoveFor, moveBlockedReason, enterField, endOfRound, newField,
} from "./battleField.js";
import { ruleFor } from "./moveRules.js";
import { targetKindForMove } from "./moveTargeting.js";

/** The rule for a move (always an object): its own, or one read from its text. */
export const ruleOf = ruleFor;

const find = (ctx, id) => ctx.combatants.find((c) => c.id === id);
const alive = (ctx, c) => !!c && !c.benched && !isFainted(ctx.state, c);
export const foesOf = (ctx, c) => ctx.combatants.filter((x) => !x.benched && sideOf(x) !== sideOf(c));
export const alliesOf = (ctx, c) => ctx.combatants.filter((x) => !x.benched && x !== c && sideOf(x) === sideOf(c));
const ownerKey = (c) => `${c.sourceKind}:${c.sourceId}`;
const THAWERS = new Set(["Flame Wheel", "Sacred Fire", "Scald", "Steam Eruption", "Flare Blitz", "Fusion Flare", "Burn Up", "Pyro Ball", "Scorching Sands"]);
const CRIT_CHANCE = [0, 1 / 8, 1 / 2, 1];   // a normal move never crits here (the d20 already swings the damage); a raised ratio does
const SOUND_BYPASS = new Set(["Hyper Voice", "Boomburst", "Sing", "Screech", "Growl", "Roar", "Supersonic", "Snore", "Uproar", "Sparkling Aria", "Perish Song", "Round", "Echoed Voice", "Disarming Voice", "Chatter", "Relic Song", "Bug Buzz", "Clanging Scales", "Noble Roar", "Metal Sound", "Grass Whistle"]);

function makeC(ctx, actor, targets, move, res, extra = {}) {
  const c = {
    ctx, state: ctx.state, field: ctx.field, rng: ctx.rng, actor, targets, move, res, rule: ruleOf(move), ...extra,
    foes: () => foesOf(ctx, actor), allies: () => alliesOf(ctx, actor), find: (id) => find(ctx, id), alive: (x) => alive(ctx, x),
    say: (m) => ctx.msgs.push(m), note: (m) => ctx.log.push(m),
    run: (name, ts, opts = {}) => runNested(ctx, actor, name, ts, opts),
    runAs: (other, name, ts, opts = {}) => runNested(ctx, other, name, ts, opts),
    forceOut: (t) => forceOut(c, t), swapOut: (x, opts) => swapOut(ctx, x, opts),
    prevFailed: !!ctx.prevFailed,
  };
  return c;
}

/** Runs another move as part of this one (Metronome, Copycat, Instruct, Nature Power ...). */
function runNested(ctx, actor, name, targets, opts) {
  const m = ctx.state.moves[ctx.state.moveByName.get(name)];
  if (!m) { ctx.msgs.push("But it failed!"); return null; }
  const r = resolveAction({ state: ctx.state, combatants: ctx.combatants, field: ctx.field, actor, move: m, targets, rng: ctx.rng, nested: true, ...opts });
  ctx.msgs.push(...r.messages.filter((x) => !ctx.msgs.includes(x))); ctx.log.push(...r.log);
  return r;
}

// ---------------------------------------------------------------------------------------------------------------------
// before the move
function fail(ctx, a, text = "But it failed!") {
  if (ctx.msgs[ctx.msgs.length - 1] !== text) ctx.msgs.push(text); ctx.field.round.failed.push(a.id); bstate(a.mon).lastFailed = true;
  return { blocked: text };
}

/** Everything that can stop a Pokémon acting. Returns { blocked } or { ok: true }. */
export function preMove(ctx, a, move, targets = []) {
  const { state, field, rng } = ctx;
  const am = a.mon, b = bstate(am), n = nameOf(am), rule = ruleOf(move);
  const stop = (text, why) => { ctx.msgs.push(text); return { blocked: why || text }; };
  if (b.recharge) { delete b.recharge; return stop(`${n} must recharge!`, "recharge"); }
  if (am.status === "Sleep") {
    if (b.sleepLeft === undefined) b.sleepLeft = 1 + Math.floor(rng() * 3);
    if (b.sleepLeft > 0) {
      b.sleepLeft -= 1;
      ctx.msgs.push(`${n} is fast asleep.`);
      if (!rule.whileAsleep) return { blocked: "asleep" };
    } else { am.status = "None"; delete b.sleepLeft; delete b.nightmare; ctx.msgs.push(`${n} woke up!`); }
  }
  if (am.status === "Freeze") {
    if (THAWERS.has(move.name) || rng() < 0.2) { am.status = "None"; ctx.msgs.push(`${n} thawed out!`); }
    else return stop(`${n} is frozen solid!`, "frozen");
  }
  if (b.flinch) { delete b.flinch; return stop(`${n} flinched and couldn't move!`, "flinch"); }
  if (b.powder && move.type === "Fire") { delete b.powder; ctx.msgs.push(`${n}'s Fire move set off the powder!`); hurt(ctx, a, maxHpOf(state, am) / 4, "powder"); return { blocked: "powder" }; }
  if (isConfused(am)) {
    const conf = resolveConfusion({ species: speciesOf(state, am), mon: am, maxHp: maxHpOf(state, am), rng });
    ctx.msgs.push(...conf.messages);
    if (conf.log) ctx.log.push(conf.log);
    if (conf.blocked) return { blocked: "confused" };
  }
  if (am.status === "Paralysis" && rng() < 0.25) return stop(`${n} is fully paralyzed!`, "paralyzed");
  if (b.attract) {
    const lover = find(ctx, b.attract);
    if (lover && alive(ctx, lover)) { ctx.msgs.push(`${n} is in love with ${nameOf(lover.mon)}!`); if (rng() < 0.5) return stop(`${n} is immobilized by love!`, "love"); } else delete b.attract;
  }
  field.__foes = foesOf(ctx, a);
  const why = moveBlockedReason(state, field, a, move);
  delete field.__foes;
  if (why) return stop(`${n} can't use ${move.name}: ${why}.`, "restricted");
  const preFail = rule.pre?.(makeC(ctx, a, targets, move, {}));
  if (preFail) return fail(ctx, a, typeof preFail === "string" && preFail.length > 1 ? preFail : "But it failed!");
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------------------------------
function effectivenessFn(ctx, t, move, rule) {
  const { state, field } = ctx;
  const grounded = isGrounded(state, field, t.mon) || t.mon.b?.smackedDown;
  return (atk, def) => {
    let v = state.typeEffectiveness(atk, def);
    if (atk === "Ground" && def === "Flying" && (grounded || rule.hitsFlying)) v = 1;
    if (t.mon.b?.foresight && def === "Ghost" && (atk === "Normal" || atk === "Fighting")) v = Math.max(v, 1);
    if (t.mon.b?.miracleEye && def === "Dark" && atk === "Psychic") v = Math.max(v, 1);
    if (rule.superVs && rule.superVs.includes(def)) v = 2;
    if (rule.alsoType && atk === move.type) v *= state.typeEffectiveness(rule.alsoType, def);
    return v;
  };
}
function critStage(a, rule) {
  const b = a.mon.b || {};
  let stage = rule.crit === "always" ? 9 : (rule.crit || 0);
  if (b.focusEnergy) stage += 2;
  if (b.laserFocus) stage = 9;
  return stage;
}
function hitCount(c) {
  let h = c.rule.hits;
  if (typeof h === "function") h = h(c);
  if (Array.isArray(h)) { const r = c.rng(); return r < 0.35 ? 2 : r < 0.7 ? 3 : r < 0.85 ? 4 : 5; }
  return h || 1;
}
function vanishHitBy(move, vanish) {
  const n = move.name;
  if (vanish === "ground") return ["Earthquake", "Magnitude", "Fissure"].includes(n);
  if (vanish === "water") return ["Surf", "Whirlpool"].includes(n);
  if (vanish === "air") return ["Gust", "Twister", "Thunder", "Sky Uppercut", "Hurricane", "Smack Down", "Thousand Arrows"].includes(n);
  return false;
}

// ---------------------------------------------------------------------------------------------------------------------
/**
 * Resolves a move. Returns { move, moved, blocked, charging, missed, d20, hits:[{target, damage, before, after, eff, crit, count,
 * protectedBy, substitute}], messages, log, switchOut, endsBattle, forcedOut }. A nested call (Metronome ...) passes nested: true.
 */
export function resolveAction({ state, combatants, field: field0, actor, move: move0, targets: targets0 = [], rng = Math.random, roll, nested = false }) {
  const field = normField(field0);
  const ctx = { state, combatants, field, rng, msgs: [], log: [] };
  const a = actor, am = a.mon, ab = bstate(am), n = nameOf(am);
  const res = { move: move0, moved: false, blocked: "", charging: false, missed: false, d20: null, hits: [], messages: ctx.msgs, log: ctx.log, endsBattle: false, forcedOut: [], field };
  Object.defineProperty(res, "swapped", { get: () => !!ctx.swapped, enumerable: true });   // somebody was switched in or out: the roster's bench changed
  let move = move0;
  if (!nested) {
    const forced = lockedMoveFor(am);
    if (forced && forced !== move.name) {
      const m = state.moves[state.moveByName.get(forced)];
      if (m) { ctx.msgs.push(`${n} must use ${forced}!`); move = m; res.move = m; }
    }
  }
  const rule = ruleOf(move);
  let targets = targets0.filter((t) => t && !t.benched);
  if (ab.charge && ab.charge.move === move.name) { const t = find(ctx, ab.charge.target); if (t && alive(ctx, t)) targets = [t]; }
  const markMoved = () => { if (!field.round.moved.includes(a.id)) field.round.moved.push(a.id); };

  if (!nested) {
    const gate = preMove(ctx, a, move, targets);
    if (gate.blocked) { res.blocked = gate.blocked; delete ab.roll; delete ab.cutter; markMoved(); return res; }   // a streak (Rollout, Fury Cutter) ends when the user is stopped
  }
  res.moved = true;
  ctx.msgs.push(`${n} used ${move.name}!`);
  ctx.prevFailed = !!ab.lastFailed;
  delete ab.lastFailed;
  if (!nested) {
    markMoved(); ab.last = { name: move.name, round: field.n || 0 }; field.round.last = { by: a.id, name: move.name };
    (field.round.used ||= []).push(move.name); field.prevAny = field.lastAny; field.lastAny = move.name;
    if (move.name !== "Rage") delete ab.rage;
    if (ab.cutter && ab.cutter.move !== move.name) delete ab.cutter;   // Fury Cutter only counts uses in a row
    delete ab.torment0;
  }
  if (!ab.used) ab.used = [];
  if (!ab.used.includes(move.name)) ab.used.push(move.name);

  let c = makeC(ctx, a, targets, move, res);

  // ---- two-turn moves: this turn only charges
  const tt = rule.twoTurn;
  if (tt) {
    if (!(ab.charge && ab.charge.move === move.name)) {
      if (!(tt.skipIn && weatherOf(field) === tt.skipIn)) {
        ab.charge = { move: move.name, target: targets[0]?.id || null };
        if (tt.vanish) ab.vanish = tt.vanish;
        ctx.msgs.push(`${n} ${tt.msg || "is charging up!"}`);
        tt.onCharge?.(c);
        res.charging = true;
        return res;
      }
    } else { delete ab.charge; delete ab.vanish; }
  }
  if (rule.protectSelf) { protectMove(c); return res; }

  if (rule.selfOnly) { targets = [a]; c.targets = targets; }
  if (rule.targets) { targets = rule.targets(c) || targets; c.targets = targets; }
  if (move.category !== "Status" && !targets.length && !rule.selfOnly) { ctx.msgs.push("But there was no target!"); return res; }

  // ---- redirection (Follow Me, Rage Powder, Spotlight)
  if (targets.length === 1 && !rule.selfOnly && !rule.ownSide && !rule.ignoreRedirect && sideOf(targets[0]) !== sideOf(a)) {
    const t0 = targets[0];
    const r = foesOf(ctx, a).find((x) => x.mon.b?.redirect && alive(ctx, x) && sideOf(x) === sideOf(t0));
    if (r && r !== t0) { targets = [r]; c.targets = targets; ctx.msgs.push(`${nameOf(r.mon)} became the center of attention!`); }
  }

  // ---- the move's own start: field changes, costs, the user's own effects
  if (rule.noop) ctx.msgs.push("But nothing happened!");
  if (rule.onUse && rule.onUse(c) === false) { fail(ctx, a); return res; }
  if (res.bideStoring) return res;

  // ---- accuracy
  const d20 = roll ?? d20Roll();
  res.d20 = d20;
  const t0 = targets.find((t) => t !== a);
  const sure = rule.neverMiss || move.accuracy == null || (t0 && (ab.lockOn === t0.id || ab.mindReader === t0.id || t0.mon.b?.telekinesis > 0))
    || (move.name === "Blizzard" && weatherOf(field) === "hail") || ((move.name === "Thunder" || move.name === "Hurricane") && weatherOf(field) === "rain")
    || (rule.sureIf && rule.sureIf(c));
  delete ab.lockOn; delete ab.mindReader;
  let acc = move.accuracy || 100;
  if ((move.name === "Thunder" || move.name === "Hurricane") && weatherOf(field) === "sun") acc = 50;
  if (rule.accuracy) acc = rule.accuracy(c) ?? acc;
  const ignoreEva = t0?.mon.b?.foresight || t0?.mon.b?.miracleEye;
  acc = Math.min(100, acc * stageMult((am.stages?.acc || 0) - (ignoreEva ? 0 : (t0?.mon.stages?.eva || 0)), "acc") * ((field.rooms.gravity || 0) > 0 ? 5 / 3 : 1));
  const reachable = targets.filter((t) => t === a || !t.mon.b?.vanish || rule.hitsVanished === true || vanishHitBy(move, t.mon.b.vanish));
  if (t0) {
    if (!reachable.length || (!sure && !checkHit(acc, d20).hit)) {
      res.missed = true;
      ctx.msgs.push(`${n}'s attack missed!`);
      rule.onMiss?.(c);
      if (rule.crashOnMiss) { ctx.msgs.push(`${n} kept going and crashed!`); hurt(ctx, a, Math.max(1, maxHpOf(state, am) * rule.crashOnMiss), move.name); }
      return res;
    }
  }
  targets = reachable; c.targets = targets;

  // ---- hit each target
  const dealt = [];
  for (const t of targets) {
    if (t !== a && blockedByProtect(ctx, a, t, move, rule, res, targets.length > 1 || targetKindForMove(move.name) !== "single")) { dealt.push({ t, damage: 0, protectedBy: true }); continue; }
    if (move.category === "Status") {
      if (t !== a && t.mon.b?.magicCoat && !rule.noReflect) {
        ctx.msgs.push(`${nameOf(t.mon)} bounced the ${move.name} back!`); delete t.mon.b.magicCoat;
        dealt.push({ t: a, damage: 0, reflectedBy: t }); continue;
      }
      if (t !== a && t.mon.b?.substitute > 0 && !rule.getsPastSub && rule.onTarget && !rule.selfOnly) { ctx.msgs.push("But it failed!"); dealt.push({ t, damage: 0, protectedBy: true }); continue; }
      const ok = rule.onTarget ? rule.onTarget(makeC(ctx, a, targets, move, res, { target: t }), t) : true;
      if (ok === false) { fail(ctx, a); dealt.push({ t, damage: 0, protectedBy: true }); continue; }
      dealt.push({ t, damage: 0 });
    } else if (rule.allyEffect && t !== a && sideOf(t) === sideOf(a)) {
      rule.allyEffect(makeC(ctx, a, targets, move, res, { target: t }), t);
      dealt.push({ t, damage: 0, protectedBy: true });
    } else if (rule.replaceHit && rule.replaceHit(makeC(ctx, a, targets, move, res, { target: t }), t)) {
      dealt.push({ t, damage: 0, protectedBy: true });
    } else {
      rule.preHit?.(makeC(ctx, a, targets, move, res, { target: t }), t);
      dealt.push(hitTarget(c, t, d20));
    }
  }
  c.dealt = dealt;
  runEffects(c, dealt);
  if (move.category !== "Status") {
    for (const d of dealt) if (!d.protectedBy) rule.onHit?.(makeC(ctx, a, targets, move, res, { target: d.t, damage: d.damage, hit: d.hit, dealt }), d.t, d.damage);
    c.total = dealt.reduce((s, d) => s + (d.damage || 0), 0);
    if (rule.recharge && dealt.some((d) => !d.protectedBy)) ab.recharge = true;
  }
  if (move.category !== "Status") delete ab.laserFocus;
  delete am.b?.electrified;
  rule.after?.(c);
  return res;
}

// ---------------------------------------------------------------------------------------------------------------------
function protectMove(c) {
  const { ctx, actor, rule } = c, ab = bstate(actor.mon), rnd = ctx.field.n || 0;
  const streak = ab.protectStreak && ab.protectStreak.round === rnd - 1 ? ab.protectStreak.n : 0;
  ab.protectStreak = { n: streak + 1, round: rnd };
  if (streak > 0 && ctx.rng() >= 1 / Math.pow(3, streak)) { ctx.msgs.push("But it failed!"); ab.protectStreak.n = 0; return; }
  const kind = rule.protectSelf;
  if (kind === "endure") { ab.endure = true; ctx.msgs.push(`${nameOf(actor.mon)} braced itself!`); return; }
  const group = ["mat", "wide", "quick", "crafty"].includes(kind) ? [actor, ...alliesOf(ctx, actor)] : [actor];
  for (const t of group) bstate(t.mon).protect = kind;
  ctx.msgs.push(`${nameOf(actor.mon)} protected itself!`);
}

const PRIORITY_MOVES = new Set(["Quick Attack", "Extreme Speed", "Aqua Jet", "Mach Punch", "Bullet Punch", "Ice Shard", "Shadow Sneak", "Vacuum Wave", "Water Shuriken", "Accelerock", "Fake Out", "First Impression", "Sucker Punch", "Grassy Glide"]);
function blockedByProtect(ctx, a, t, move, rule, res, spread = false) {
  const p = t.mon.b?.protect;
  if (!p || rule.ignoreProtect) return false;
  const damaging = move.category !== "Status";
  const stops = { protect: true, max: true, king: damaging, spiky: damaging, baneful: damaging, mat: damaging, crafty: !damaging, wide: spread || !!rule.spread, quick: PRIORITY_MOVES.has(move.name) };
  if (!stops[p]) return false;
  ctx.msgs.push(`${nameOf(t.mon)} protected itself!`);
  if (move.category === "Physical") {
    if (p === "king") { a.mon.stages = { ...(a.mon.stages || {}), atk: Math.max(-6, (a.mon.stages?.atk || 0) - 2) }; ctx.msgs.push(`${nameOf(a.mon)}'s Attack harshly fell!`); }
    if (p === "spiky") { ctx.msgs.push(`${nameOf(a.mon)} was hurt by the spikes!`); hurt(ctx, a, maxHpOf(ctx.state, a.mon) / 8, "Spiky Shield"); }
    if (p === "baneful" && (!a.mon.status || a.mon.status === "None") && !typesOf(speciesOf(ctx.state, a.mon)).some((x) => x === "Poison" || x === "Steel")) { a.mon.status = "Poison"; ctx.msgs.push(`${nameOf(a.mon)} was poisoned!`); }
  }
  const hp = hpOf(ctx.state, t.mon);
  res.hits.push({ target: t, damage: 0, before: hp, after: hp, eff: 1, protectedBy: true });
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
function hitTarget(c, t, d20) {
  const { ctx, actor: a, move, rule, state, field, rng } = c;
  const am = a.mon, tm = t.mon;
  const before = hpOf(state, tm);
  const count = hitCount(c);
  const atkSpecies = speciesOf(state, am), defSpecies = speciesOf(state, tm);
  let total = 0, lastEff = 1, crit = false, done = 0, subTook = false;
  for (let i = 0; i < count; i++) {
    if (hpOf(state, tm) <= 0) break;
    const hc = makeC(ctx, a, c.targets, move, c.res, { target: t, hitIndex: i, hitCount: count });
    const hp = typeof rule.hitPower === "function" ? rule.hitPower(hc) : rule.hitPower;
    let power = hp ? hp[Math.min(i, hp.length - 1)] : (move.power || 0);
    if (rule.power) power = rule.power(hc) ?? power;
    let type = move.type;
    if (rule.type) type = rule.type(hc) || type;
    if (field.round.flags.ionDeluge && type === "Normal") type = "Electric";
    if (am.b?.electrified) type = "Electric";
    let category = move.category;
    if (rule.category) category = rule.category(hc) || category;
    const mv = { ...move, power, type, category };
    const stage = critStage(a, rule);
    const chance = stage >= 9 ? 1 : CRIT_CHANCE[Math.min(3, stage)];
    const sd = field.sides[sideOf(t)];
    const shielded = (sd.luckyChant || 0) > 0 || ["Battle Armor", "Shell Armor"].includes(tm.ability);
    const isCrit = !shielded && chance > 0 && rng() < chance;
    let atkSt = am.stages ? { ...am.stages } : null, defSt = tm.stages ? { ...tm.stages } : null;
    if (isCrit && atkSt) { atkSt.atk = Math.max(0, atkSt.atk || 0); atkSt.spa = Math.max(0, atkSt.spa || 0); }
    if (isCrit && defSt) { defSt.def = Math.min(0, defSt.def || 0); defSt.spd = Math.min(0, defSt.spd || 0); }
    const calc = rule.calc || {};
    if (calc.ignoreTargetStages) defSt = null;
    const mods = [];
    if (isCrit) mods.push({ label: "Critical hit", mult: 1.5 });
    const w = weatherOf(field), tr = terrainOf(field), gA = isGrounded(state, field, am), gT = isGrounded(state, field, tm);
    if (w === "rain") { if (type === "Water") mods.push({ label: "Rain", mult: 1.5 }); if (type === "Fire") mods.push({ label: "Rain", mult: 0.5 }); }
    if (w === "sun") { if (type === "Fire") mods.push({ label: "Harsh sun", mult: 1.5 }); if (type === "Water") mods.push({ label: "Harsh sun", mult: 0.5 }); }
    if (tr === "grassy" && type === "Grass" && gA) mods.push({ label: "Grassy Terrain", mult: 1.5 });
    if (tr === "electric" && type === "Electric" && gA) mods.push({ label: "Electric Terrain", mult: 1.5 });
    if (tr === "psychic" && type === "Psychic" && gA) mods.push({ label: "Psychic Terrain", mult: 1.5 });
    if (tr === "misty" && type === "Dragon" && gT) mods.push({ label: "Misty Terrain", mult: 0.5 });
    if (field.rooms.mudSport > 0 && type === "Electric") mods.push({ label: "Mud Sport", mult: 0.5 });
    if (field.rooms.waterSport > 0 && type === "Fire") mods.push({ label: "Water Sport", mult: 0.5 });
    if (!isCrit && !rule.breaksScreens) {
      if (category === "Physical" && (sd.reflect > 0 || sd.auroraVeil > 0)) mods.push({ label: "Reflect", mult: 0.5 });
      if (category === "Special" && (sd.lightScreen > 0 || sd.auroraVeil > 0)) mods.push({ label: "Light Screen", mult: 0.5 });
    }
    if (am.b?.helpingHand) mods.push({ label: "Helping Hand", mult: 1.5 });
    if (am.b?.charged && type === "Electric") { mods.push({ label: "Charge", mult: 2 }); delete am.b.charged; }
    if (rule.damageMult) { const m = rule.damageMult(hc); if (m && m !== 1) mods.push({ label: move.name, mult: m }); }
    const wonder = (field.rooms.wonder || 0) > 0;
    const tweak = (atk, def) => {
      if (am.b?.stat) Object.assign(atk, am.b.stat);
      if (tm.b?.stat) Object.assign(def, tm.b.stat);
      if (wonder) { const d = def.def; def.def = def.spd; def.spd = d; }
      if (calc.defStat === "def") def.spd = def.def;
      if (calc.atkFrom === "target") atk.atk = def.atk;
      if (calc.higherAtk) mv.category = atk.atk >= atk.spa ? "Physical" : "Special";
      if (w === "sand" && typesOf(defSpecies).includes("Rock") && mv.category === "Special") def.spd = Math.floor(def.spd * 1.5);
    };
    if (calc.higherAtk) mv.category = "Physical";
    const noAbility = rule.ignoreAbility || tm.b?.noAbility || (tm.ability === "Levitate" && ((field.rooms.gravity || 0) > 0 || tm.b?.smackedDown));
    const noItem = (field.rooms.magic || 0) > 0 || tm.b?.embargo > 0;
    const { result } = computeBattleDamage({
      state: { typeEffectiveness: effectivenessFn(ctx, t, mv, rule) }, move: mv,
      attackerSpecies: atkSpecies, attackerLevel: levelOf(am), attackerAbility: am.ability, attackerItem: noItem ? "" : am.item, attackerStatus: rule.ignoreBurn && am.status === "Burn" ? "None" : am.status, attackerCurrentHp: hpOf(state, am),
      defenderSpecies: defSpecies, defenderLevel: levelOf(tm), defenderAbility: noAbility ? "" : tm.ability, defenderItem: noItem ? "" : tm.item, defenderStatus: tm.status, defenderCurrentHp: hpOf(state, tm),
      attackerStages: atkSt, defenderStages: defSt, roll: i === 0 ? d20 : d20Roll(), extraMods: mods, tweak,
    });
    let dmg = result.damage;
    lastEff = result.eff;
    if (rule.fixedDamage) dmg = rule.fixedDamage(hc, dmg, result);
    if (!Number.isFinite(dmg)) dmg = 0;
    if (rule.future) {   // Future Sight, Doom Desire: the damage is worked out now and lands two turns later
      const sd2 = field.sides[sideOf(t)];
      if ((sd2.future || []).some((f) => f.target === t.id)) { ctx.msgs.push("But it failed!"); break; }
      (sd2.future ||= []).push({ n: 2, target: t.id, damage: dmg, name: move.name });
      ctx.msgs.push(`${nameOf(am)} foresaw an attack!`);
      done += 1;
      break;
    }
    if (tm.b?.substitute > 0 && !rule.getsPastSub && !SOUND_BYPASS.has(move.name)) {
      const take = Math.min(tm.b.substitute, dmg);
      tm.b.substitute -= take;
      ctx.msgs.push(tm.b.substitute > 0 ? `The substitute took damage for ${nameOf(tm)}!` : `${nameOf(tm)}'s substitute faded!`);
      if (tm.b.substitute <= 0) delete tm.b.substitute;
      subTook = true; done += 1;
      continue;
    }
    const floor = rule.floor1 || tm.b?.endure ? 1 : 0;
    const cur = hpOf(state, tm);
    const applied = Math.min(dmg, Math.max(0, cur - floor));
    tm.currentHp = cur - applied;
    if (tm.b?.endure && tm.currentHp === 1 && dmg > applied) ctx.msgs.push(`${nameOf(tm)} endured the hit!`);
    total += applied; done += 1; crit = crit || isCrit;
    const tb = bstate(tm);
    (tb.hitBy ||= []).push({ by: a.id, dmg: applied, cat: category, move: move.name });
    if (tb.bide) tb.bide.total += applied;
    if (tb.rage) tm.stages = { ...(tm.stages || {}), atk: Math.min(6, (tm.stages?.atk || 0) + 1) };
    if (tb.beakBlast && category === "Physical" && (!am.status || am.status === "None")) { am.status = "Burn"; ctx.msgs.push(`${nameOf(am)} was burned!`); }
    if (isCrit) ctx.msgs.push("A critical hit!");
    rule.eachHit?.(hc, t, applied);
  }
  if (count > 1 && done > 0) ctx.msgs.push(`Hit ${done} time${done === 1 ? "" : "s"}!`);
  const after = hpOf(state, tm);
  if (before > 0 && after === 0) {
    ctx.msgs.push(`${nameOf(tm)} fainted!`);
    if (tm.b?.destinyBond && sideOf(t) !== sideOf(a)) { ctx.msgs.push(`${nameOf(am)} was taken down with it!`); am.currentHp = 0; }
  }
  const who = c.targets.length > 1 ? ` on ${nameOf(tm)}` : "";
  if (done > 0 && !subTook) { if (lastEff === 0) ctx.msgs.push(`It doesn't affect ${nameOf(tm)}...`); else if (lastEff > 1) ctx.msgs.push(`It was super effective${who}!`); else if (lastEff < 1) ctx.msgs.push(`It was not very effective${who}...`); }
  const entry = { target: t, damage: total, before, after, eff: lastEff, crit, count: done, substitute: subTook && total === 0 };
  c.res.hits.push(entry);
  return { t, damage: total, hit: entry };
}

/** What the move's text adds to its damage (js/pokemon/moveEffects.js): statuses, stat changes, drain, recoil, healing, the faint of the user. */
function runEffects(c, dealt) {
  const { ctx, actor: a, move, rule, state, field } = c;
  if (rule.noEffects) return;
  const fx0 = effectsOf(move);
  const actors = new Map();   // a reflected status move is applied by whoever reflected it
  for (const d of dealt) { const by = d.reflectedBy || a; if (!actors.has(by)) actors.set(by, []); actors.get(by).push(d); }
  for (const [by, list] of actors) {
    const hits = list.filter((d) => !d.protectedBy).map((d) => {
      const t = d.t, side = field.sides[sideOf(t)];
      const subbed = t.mon.b?.substitute > 0 || d.hit?.substitute;
      const foe = sideOf(t) !== sideOf(by);
      const grounded = isGrounded(state, field, t.mon);
      return {
        mon: t.mon, species: speciesOf(state, t.mon), maxHp: maxHpOf(state, t.mon), damage: d.damage || 0,
        noStatus: foe && (subbed || (side.safeguard || 0) > 0 || (terrainOf(field) === "misty" && grounded) || (terrainOf(field) === "electric" && grounded && fx0.status === "Sleep")),
        noDrops: foe && (subbed || (side.mist || 0) > 0 || ["Clear Body", "White Smoke", "Full Metal Body"].includes(t.mon.ability)),
        canFlinch: !field.round.moved.includes(t.id) && !subbed,
      };
    });
    const before = new Map(hits.map((h) => [h.mon, h.mon.status || "None"]));
    const fx = applyMoveEffects({ move, attacker: { mon: by.mon, species: speciesOf(state, by.mon), maxHp: maxHpOf(state, by.mon) }, hits: hits.filter((h) => h.mon !== by.mon), rng: ctx.rng });
    ctx.msgs.push(...fx.messages); ctx.log.push(...fx.log);
    if (rule.toxic) for (const h of hits) if (h.mon.status === "Poison" && before.get(h.mon) !== "Poison") bstate(h.mon).toxic = 1;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// switching, for the moves that force or make one
/** The Pokémon sent out in its place: the same owner's first benched one that isn't fainted. */
export function replacementFor(ctx, c) {
  return ctx.combatants.find((x) => x.benched && ownerKey(x) === ownerKey(c) && x !== c && !isFainted(ctx.state, x));
}
/** Swaps c out for its replacement (hazards apply to the newcomer). Returns the newcomer, or null if there is none. */
export function swapOut(ctx, c, { keepEffects = false } = {}) {
  const r = replacementFor(ctx, c);
  if (!r) return null;
  const carry = keepEffects ? { stages: c.mon.stages, b: pick(c.mon.b, ["seeded", "ingrain", "aquaRing", "substitute", "focusEnergy", "lockOn", "perish", "magnetRise", "taunt", "encore", "disable", "healBlock", "embargo", "curse", "nightmare", "yawn"]) } : null;
  clearVolatile(c.mon); delete c.mon.b;
  ctx.swapped = true;
  c.benched = true; r.benched = false; r.cameInFor = c.id;
  if (carry) { r.mon.stages = { ...(carry.stages || {}) }; r.mon.b = { ...(r.mon.b || {}), ...carry.b }; }
  ctx.msgs.push(`${r.sourceLabel || "A trainer"} sent out ${nameOf(r.mon)}!`);
  ctx.log.push(`${c.sourceLabel || "A trainer"} withdrew ${nameOf(c.mon)} and sent out ${nameOf(r.mon)}`);
  enterField(ctx, r);
  return r;
}
function pick(o, keys) { const out = {}; for (const k of keys) if (o && o[k] !== undefined) out[k] = o[k]; return out; }

/** A target forced out (Whirlwind, Roar, Dragon Tail, Circle Throw): swapped for its owner's next Pokémon; in a wild battle the fight ends. */
export function forceOut(c, t) {
  const { ctx } = c;
  if (t.sourceKind === "wild") { ctx.swapped = true; ctx.msgs.push(`${nameOf(t.mon)} was blown away!`); c.res.endsBattle = true; c.res.forcedOut.push(t.id); t.benched = true; return true; }
  const r = swapOut(ctx, t);
  if (!r) { ctx.msgs.push("But it failed!"); return false; }
  c.res.forcedOut.push(t.id);
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// what the battle screens need around a move
/** A deep copy of the roster and the field, to work on and then save (or throw away). */
export function cloneBattle(combatants, field) {
  return { combatants: JSON.parse(JSON.stringify(combatants || [])), field: normField(field ? JSON.parse(JSON.stringify(field)) : newField()) };
}
/** Held in place: charging, a locked-in rampage, Encore, Bide, a rolling Rollout. */
export { lockedMoveFor, moveBlockedReason };
/** Can't run or switch out (bound, rooted, held, or told "no escape"). */
export const isTrapped = (mon) => !!(mon?.b?.trap || mon?.b?.noEscape || mon?.b?.ingrain);

/** One line for the Battle Log. label(c) names a combatant. */
export function describeResult(res, actorLabel, label) {
  const m = res.move?.name || "a move";
  let head = `${actorLabel} used ${m}`;
  if (res.blocked) head = `${actorLabel} couldn't move (${res.blocked})`;
  else if (res.charging) head += " and is charging up";
  else if (res.missed) head += " — MISSED";
  else if (res.hits.length) head += " on " + res.hits.map((h) => (h.protectedBy ? `${label(h.target)}: protected` : `${label(h.target)}: ${h.damage} dmg (${h.before}→${h.after})${h.crit ? ", critical hit" : ""}${h.count > 1 ? `, ${h.count} hits` : ""}`)).join("; ");
  return head + (res.log.length ? ". " + res.log.join(". ") : "");
}

/** The end of a round (burn, poison, binding, Leech Seed, weather, timers): the screens call this when the round number goes up. */
export function tickRound({ state, combatants, field, rng = Math.random }) {
  const ctx = { state, combatants, field: normField(field), rng, msgs: [], log: [] };
  endOfRound(ctx);
  for (const c of combatants) delete c.plan;   // the moves picked for the round (priority brackets) are used up
  return { messages: ctx.msgs, log: ctx.log };
}

/** Pokémon that came onto the field (a switch, a replacement) take the hazards waiting on their side, once. */
export function enterNewcomers({ state, combatants, field, rng = Math.random }) {
  const ctx = { state, combatants, field: normField(field), rng, msgs: [], log: [] };
  for (const c of combatants) if (!c.benched && c.cameInFor && !c.mon.b?.entered && !isFainted(state, c)) enterField(ctx, c);
  return { messages: ctx.msgs, log: ctx.log, changed: ctx.msgs.length > 0 };
}
