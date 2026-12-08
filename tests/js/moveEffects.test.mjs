import test from "node:test";
import assert from "node:assert/strict";
import { computeDamage, rollMultiplier } from "../../js/pokemon/calc.js";
import fs from "node:fs";
import { effectsOf, applyMoveEffects, stageMult, lockedMove } from "../../js/pokemon/moveEffects.js";
import { isConfused, startConfusion, confusionCheck, clearVolatile } from "../../js/pokemon/statusEffects.js";
import { confusionHitDamage, resolveConfusion } from "../../js/pokemon/moveResolution.js";

const neutral = () => 1;
const mon = (o) => ({ type1: "Normal", type2: null, level: 5, atk: 10, def: 10, spa: 10, spd: 10, ...o });

test("the d20 multiplies damage: 1 is 10%, 10 is 100%, 20 is 200%", () => {
  assert.equal(rollMultiplier(1), 0.1);
  assert.equal(rollMultiplier(10), 1);
  assert.equal(rollMultiplier(20), 2);
  assert.equal(rollMultiplier(99), 2);   // clamped
});

test("damage is the games' formula times the roll (the rulebook's Scratch example)", () => {
  const scratch = { name: "Scratch", type: "Normal", category: "Physical", power: 40 };
  const attacker = mon({ type1: "Fire" }), defender = mon({ type1: "Grass" });
  // base = floor(floor(floor(2*5/5+2) * 40 * 10/10) / 50) + 2 = 5
  assert.equal(computeDamage({ attacker, defender, move: scratch, typeEffectiveness: neutral, roll: 10 }).damage, 5);
  assert.equal(computeDamage({ attacker, defender, move: scratch, typeEffectiveness: neutral, roll: 12 }).damage, 6);
  assert.equal(computeDamage({ attacker, defender, move: scratch, typeEffectiveness: neutral, roll: 20 }).damage, 10);
  assert.equal(computeDamage({ attacker, defender, move: scratch, typeEffectiveness: neutral, roll: 1 }).damage, 1);   // at least 1
  assert.equal(computeDamage({ attacker, defender, move: scratch, typeEffectiveness: () => 0, roll: 20 }).damage, 0);   // immune
  assert.ok(computeDamage({ attacker, defender, move: { ...scratch, category: "Status" }, typeEffectiveness: neutral, roll: 5 }).status);
});

test("STAB and type effectiveness still multiply", () => {
  const ember = { name: "Ember", type: "Fire", category: "Special", power: 40 };
  const r = computeDamage({ attacker: mon({ type1: "Fire" }), defender: mon({ type1: "Grass" }), move: ember, typeEffectiveness: (a, d) => (a === "Fire" && d === "Grass" ? 2 : 1), roll: 10 });
  assert.equal(r.damage, Math.floor(5 * 1.5 * 2));
});

test("effects are read from the move's description", () => {
  assert.equal(effectsOf({ name: "Absorb", category: "Special", effect: "Drains half the damage inflicted to heal the user." }).drain, 0.5);
  assert.equal(effectsOf({ name: "Draining Kiss", category: "Special", effect: "Drains 75% of the damage inflicted to heal the user." }).drain, 0.75);
  assert.deepEqual(effectsOf({ name: "Swords Dance", category: "Status", effect: "Raises the user's Attack by two stages." }).self, { atk: 2 });
  assert.deepEqual(effectsOf({ name: "Growl", category: "Status", effect: "Lowers the target's Attack by one stage." }).target, { atk: -1 });
  const thread = effectsOf({ name: "Toxic Thread", category: "Status", effect: "Poisons the target and lowers its Speed by one stage." });
  assert.deepEqual([thread.status, thread.target], ["Poison", { spe: -1 }]);
  const ember = effectsOf({ name: "Ember", category: "Special", effect: "Has a 10% chance to burn the target." });
  assert.deepEqual([ember.status, ember.statusChance], ["Burn", 0.1]);
  assert.equal(effectsOf({ name: "Recover", category: "Status", effect: "Heals the user by half its max HP." }).heal, 0.5);
  assert.ok(effectsOf({ name: "Spite", category: "Status", effect: "Lowers the PP of the target's last used move by 4." }).note, "a move the engine has no rule for still goes to the DM");
  assert.equal(effectsOf({ name: "Trick Room", category: "Status", effect: "For five turns, slower Pokémon will act before faster Pokémon." }).note, "", "one the engine handles no longer does");
});

test("applying effects: drain heals, a status lands (unless immune), stages stack and cap", () => {
  const absorb = { name: "Absorb", category: "Special", effect: "Drains half the damage inflicted to heal the user." };
  const user = { mon: { name: "Oddish", currentHp: 10 }, species: { type1: "Grass" }, maxHp: 30 };
  applyMoveEffects({ move: absorb, attacker: user, hits: [{ mon: { name: "Rattata", currentHp: 5 }, species: { type1: "Normal" }, maxHp: 20, damage: 8 }] });
  assert.equal(user.mon.currentHp, 14);

  const wave = { name: "Thunder Wave", category: "Status", effect: "Paralyzes the target." };
  const target = { mon: { name: "Pidgey", currentHp: 20, status: "None" }, species: { type1: "Normal" }, maxHp: 20, damage: 0 };
  applyMoveEffects({ move: wave, attacker: user, hits: [target], rng: () => 0 });
  assert.equal(target.mon.status, "Paralysis");
  const pika = { mon: { name: "Pikachu", currentHp: 20, status: "None" }, species: { type1: "Electric" }, maxHp: 20, damage: 0 };
  applyMoveEffects({ move: wave, attacker: user, hits: [pika], rng: () => 0 });
  assert.equal(pika.mon.status, "None");   // Electric types can't be paralysed

  const dance = { name: "Swords Dance", category: "Status", effect: "Raises the user's Attack by two stages." };
  for (let i = 0; i < 4; i++) applyMoveEffects({ move: dance, attacker: user, hits: [] });
  assert.equal(user.mon.stages.atk, 6);
  assert.equal(stageMult(2), 2);
  assert.equal(stageMult(-2), 0.5);
});

// ---------------------------------------------------------------------------------------------------------------------
// Status conditions: which moves inflict one, and Confusion as the games have it
const MOVES = JSON.parse(fs.readFileSync(new URL("../../data/moves.json", import.meta.url), "utf8"));
const move = (name) => ({ ...MOVES.find((m) => m.name === name) });
const side = (o = {}) => ({ mon: { name: "Mon", currentHp: 40, status: "None", ...o.mon }, species: { type1: "Normal", ...o.species }, maxHp: 40, damage: o.damage ?? 5 });
const seq = (...v) => { let i = 0; return () => v[Math.min(i++, v.length - 1)]; };   // a rng that hands back these numbers in turn

test("moves that only MENTION a condition don't inflict it (Facade, Refresh, Uproar, Venoshock, the contact moves ...)", () => {
  for (const name of ["Facade", "Refresh", "Uproar", "Venoshock", "Venom Drench", "Baneful Bunker", "Beak Blast", "Smelling Salts", "Wake Up Slap",
    "Sparkling Aria", "Nightmare", "Toxic Spikes", "Safeguard", "Misty Terrain", "Heal Bell", "Aromatherapy"]) {
    const fx = effectsOf(move(name));
    assert.equal(fx.status, undefined, `${name} must not inflict a status`);
    const a = { mon: { name: "A", currentHp: 40 }, species: { type1: "Water" }, maxHp: 40 };
    const t = side({ damage: move(name).category === "Status" ? 0 : 5 });
    applyMoveEffects({ move: move(name), attacker: a, hits: [t], rng: () => 0 });
    assert.equal(t.mon.status, "None", `${name} left the target's status alone`);
    assert.ok(!t.mon.confused, `${name} did not confuse the target`);
    assert.equal(a.mon.status ?? "None", "None", `${name} left the user's status alone`);
  }
});

test("Venom Drench only lowers the stats of a poisoned target", () => {
  const healthy = side({ damage: 0 }), poisoned = side({ mon: { status: "Poison" }, damage: 0 });
  const user = { mon: { name: "A", currentHp: 40 }, species: { type1: "Water" }, maxHp: 40 };
  applyMoveEffects({ move: move("Venom Drench"), attacker: user, hits: [healthy, poisoned] });
  assert.equal(healthy.mon.stages, undefined);
  assert.deepEqual(poisoned.mon.stages, { atk: -1, spa: -1, spe: -1 });
});

test("No Retreat raises the user's stats (the data row's text was wrong)", () => {
  assert.deepEqual(effectsOf(move("No Retreat")).self, { atk: 1, def: 1, spa: 1, spd: 1, spe: 1 });
  assert.equal(effectsOf(move("No Retreat")).flinchChance, undefined);
});

test("the moves that do inflict a status still do, at their own chance", () => {
  const cases = [["Ember", "Burn", 0.1], ["Thunder Wave", "Paralysis", 1], ["Sleep Powder", "Sleep", 1], ["Ice Beam", "Freeze", 0.1], ["Toxic", "Poison", 1], ["Poison Fang", "Poison", 0.5], ["Will O Wisp", "Burn", 1], ["Lick", "Paralysis", 0.3]];
  for (const [name, status, chance] of cases) {
    const fx = effectsOf(move(name));
    assert.equal(fx.status, status, name);
    assert.equal(fx.statusChance, chance, name);
  }
  const hit = side({ damage: 0 });
  applyMoveEffects({ move: move("Thunder Wave"), attacker: side().mon && { mon: { name: "A", currentHp: 40 }, species: { type1: "Water" }, maxHp: 40 }, hits: [hit], rng: () => 0.99 });
  assert.equal(hit.mon.status, "Paralysis", "a guaranteed status lands whatever the roll");
  const ember = side();
  applyMoveEffects({ move: move("Ember"), attacker: { mon: { name: "A", currentHp: 40 }, species: { type1: "Fire" }, maxHp: 40 }, hits: [ember], rng: () => 0.5 });
  assert.equal(ember.mon.status, "None", "a 10% status does not land on a .5");
});

test("a move that names several conditions gives one of them at random (Tri Attack)", () => {
  const fx = effectsOf(move("Tri Attack"));
  assert.deepEqual(fx.statusOptions, ["Burn", "Paralysis", "Freeze"]);
  const user = { mon: { name: "A", currentHp: 40 }, species: { type1: "Normal" }, maxHp: 40 };
  const got = [0, 0.4, 0.99].map((pick) => { const t = side(); applyMoveEffects({ move: move("Tri Attack"), attacker: user, hits: [t], rng: seq(0, pick) }); return t.mon.status; });
  assert.deepEqual(got, ["Burn", "Paralysis", "Freeze"]);
});

test("the Fangs have two separate chances: a status and a flinch", () => {
  for (const [name, status] of [["Fire Fang", "Burn"], ["Ice Fang", "Freeze"], ["Thunder Fang", "Paralysis"]]) {
    const fx = effectsOf(move(name));
    assert.deepEqual([fx.status, fx.statusChance, fx.flinchChance], [status, 0.1, 0.1], name);
  }
  const t = side();
  const r = applyMoveEffects({ move: move("Fire Fang"), attacker: { mon: { name: "A", currentHp: 40 }, species: { type1: "Fire" }, maxHp: 40 }, hits: [t], rng: () => 0 });
  assert.equal(t.mon.status, "Burn");
  assert.ok(r.messages.some((m) => /flinched/.test(m)));
});

test("Chatter's 'higher chance to confuse' is a chance, not a certainty", () => {
  assert.equal(effectsOf(move("Chatter")).statusChance, 0.3);
});

test("'User faints.' moves make the user faint after the rest of the move (Explosion, Memento), but Destiny Bond does not", () => {
  const boom = { mon: { name: "A", currentHp: 40 }, species: { type1: "Normal" }, maxHp: 40 };
  applyMoveEffects({ move: move("Explosion"), attacker: boom, hits: [side()] });
  assert.equal(boom.mon.currentHp, 0);
  const memento = { mon: { name: "A", currentHp: 40 }, species: { type1: "Dark" }, maxHp: 40 };
  const t = side({ damage: 0 });
  applyMoveEffects({ move: move("Memento"), attacker: memento, hits: [t] });
  assert.deepEqual([memento.mon.currentHp, t.mon.stages], [0, { spa: -2, atk: -2 }]);
  const bond = { mon: { name: "A", currentHp: 40 }, species: { type1: "Ghost" }, maxHp: 40 };
  applyMoveEffects({ move: move("Destiny Bond"), attacker: bond, hits: [side({ damage: 0 })] });
  assert.equal(bond.mon.currentHp, 40);
});

test("abilities and types that block a condition do (Own Tempo, Limber, Insomnia ...)", () => {
  const user = { mon: { name: "A", currentHp: 40 }, species: { type1: "Water" }, maxHp: 40 };
  for (const [name, ability] of [["Confuse Ray", "Own Tempo"], ["Thunder Wave", "Limber"], ["Hypnosis", "Insomnia"], ["Will O Wisp", "Water Veil"], ["Toxic", "Immunity"]]) {
    const t = side({ mon: { ability }, damage: 0 });
    applyMoveEffects({ move: move(name), attacker: user, hits: [t], rng: () => 0 });
    assert.equal(t.mon.status, "None", name);
    assert.ok(!t.mon.confused, name);
  }
});

// ---- Confusion
test("Confusion is its own condition: it lasts 2 to 5 turns and can be on top of a burn", () => {
  assert.equal(effectsOf(move("Confuse Ray")).status, "Confusion");
  const user = { mon: { name: "A", currentHp: 40 }, species: { type1: "Ghost" }, maxHp: 40 };
  const burned = side({ mon: { status: "Burn" }, damage: 0 });
  applyMoveEffects({ move: move("Confuse Ray"), attacker: user, hits: [burned], rng: () => 0 });
  assert.equal(burned.mon.status, "Burn", "the major status is untouched");
  assert.equal(burned.mon.confused, 2, "rng 0 is the shortest confusion");
  assert.ok(isConfused(burned.mon));
  const long = { name: "B" }; startConfusion(long, () => 0.99);
  assert.equal(long.confused, 5, "and rng .99 the longest");
  assert.equal(startConfusion(long), false, "already confused");
  const again = side({ mon: { confused: 3 }, damage: 0 });
  const r = applyMoveEffects({ move: move("Confuse Ray"), attacker: user, hits: [again], rng: () => 0 });
  assert.equal(again.mon.confused, 3);
  assert.ok(r.messages.some((m) => /already confused/.test(m)));
});

test("Swagger and Flatter raise a stat and confuse", () => {
  const user = { mon: { name: "A", currentHp: 40 }, species: { type1: "Normal" }, maxHp: 40 };
  const t = side({ damage: 0 });
  applyMoveEffects({ move: move("Swagger"), attacker: user, hits: [t], rng: () => 0 });
  assert.deepEqual(t.mon.stages, { atk: 2 });
  assert.ok(t.mon.confused >= 2);
});

test("a confused Pokémon counts its turns down, and snaps out when they run out", () => {
  const mon = { name: "A", confused: 3 };
  assert.deepEqual(confusionCheck(mon, () => 0.99), { snapped: false, selfHit: false, turnsLeft: 2 });
  assert.equal(mon.confused, 2);
  assert.equal(confusionCheck(mon, () => 0.99).turnsLeft, 1);
  const last = confusionCheck(mon, () => 0);
  assert.deepEqual(last, { snapped: true, selfHit: false, turnsLeft: 0 }, "on the last turn it snaps out, whatever the roll");
  assert.equal(isConfused(mon), false);
});

test("each confused turn there is a 1 in 3 chance of hitting itself", () => {
  const hits = (roll) => confusionCheck({ name: "A", confused: 5 }, () => roll).selfHit;
  assert.equal(hits(0), true);
  assert.equal(hits(0.33), true);
  assert.equal(hits(0.34), false);
  assert.equal(hits(0.99), false);
  const n = 30000; let selfHits = 0, r = 1;
  for (let i = 0; i < n; i++) { r = (r * 16807) % 2147483647; if (confusionCheck({ confused: 9 }, () => r / 2147483647).selfHit) selfHits++; }
  assert.ok(Math.abs(selfHits / n - 1 / 3) < 0.02, `about a third (${selfHits / n})`);
});

test("an old 'Confusion' status label counts as confusion, and moves to the counter on its first turn", () => {
  const mon = { name: "A", status: "Confusion" };
  assert.ok(isConfused(mon));
  confusionCheck(mon, () => 0.99);
  assert.equal(mon.status, "None");
  assert.ok(mon.confused >= 1 && mon.confused <= 4);
});

test("the self-hit is a typeless 40-power physical hit with its own Attack and Defense, times the d20", () => {
  // every base stat 50: its Attack equals its Defense, so the formula reduces to floor(floor(22 * 40) / 50) + 2 at level 50
  const species = { type1: "Fire", type2: null, hp: 50, atk: 50, def: 50, spa: 50, spd: 50, spe: 50 };
  const mon = { name: "A", level: 50 };
  const base = confusionHitDamage({ species, mon, roll: 10 });
  assert.equal(base, Math.floor(Math.floor(Math.floor(2 * 50 / 5 + 2) * 40 * 1) / 50) + 2);
  assert.equal(confusionHitDamage({ species, mon, roll: 20 }), base * 2, "the d20 multiplies it like any hit");
  assert.equal(confusionHitDamage({ species, mon: { ...mon, status: "Burn" }, roll: 10 }), Math.floor(base * 0.5), "Burn halves it");
  assert.ok(confusionHitDamage({ species, mon: { ...mon, stages: { atk: 2 } }, roll: 10 }) > base, "Attack stages count");
  assert.ok(confusionHitDamage({ species, mon: { ...mon, stages: { def: 2 } }, roll: 10 }) < base, "so do Defense stages");
  const fire = confusionHitDamage({ species: { ...species, type1: "Normal" }, mon, roll: 10 });
  assert.equal(fire, base, "no STAB whatever its type");
});

test("a confused Pokémon about to act: snap out, act anyway, or hurt itself and lose the move", () => {
  const species = { type1: "Normal", type2: null, hp: 50, atk: 50, def: 50, spa: 50, spd: 50, spe: 50 };
  const mk = (confused) => ({ name: "Mon", level: 50, currentHp: 100, confused });
  // acts anyway
  let m = mk(4), r = resolveConfusion({ species, mon: m, maxHp: 100, rng: () => 0.99, roll: 10 });
  assert.deepEqual([r.blocked, r.damage, m.currentHp, m.confused], [false, 0, 100, 3]);
  assert.match(r.messages[0], /is confused!/);
  // hurts itself
  m = mk(4); r = resolveConfusion({ species, mon: m, maxHp: 100, rng: () => 0, roll: 10 });
  assert.equal(r.blocked, true);
  assert.ok(r.damage > 0 && m.currentHp === 100 - r.damage);
  assert.deepEqual(r.messages.slice(0, 2), ["Mon is confused!", "It hurt itself in its confusion!"]);
  // can faint itself
  m = mk(4); m.currentHp = 1; r = resolveConfusion({ species, mon: m, maxHp: 100, rng: () => 0, roll: 10 });
  assert.equal(m.currentHp, 0);
  assert.ok(r.messages.includes("Mon fainted!"));
  // snaps out and acts
  m = mk(1); r = resolveConfusion({ species, mon: m, maxHp: 100, rng: () => 0, roll: 10 });
  assert.deepEqual([r.blocked, m.confused, m.currentHp], [false, undefined, 100]);
  assert.match(r.messages[0], /snapped out/);
});

test("Thrash, Outrage and Petal Dance lock the user in for 2 or 3 turns, then confuse it", () => {
  for (const name of ["Thrash", "Outrage", "Petal Dance"]) {
    const fx = effectsOf(move(name));
    assert.deepEqual(fx.rampage, [2, 3], name);
    assert.equal(fx.status, undefined, `${name} does not confuse at once`);
  }
  const user = { mon: { name: "A", currentHp: 40 }, species: { type1: "Normal" }, maxHp: 40 };
  const use = (rng) => applyMoveEffects({ move: move("Thrash"), attacker: user, hits: [side()], rng });
  // the shortest rampage: two turns
  use(() => 0);
  assert.equal(lockedMove(user.mon), "Thrash");
  assert.equal(isConfused(user.mon), false);
  const last = use(() => 0);
  assert.equal(lockedMove(user.mon), null);
  assert.ok(isConfused(user.mon), "confused when it ends");
  assert.ok(last.messages.some((m) => /fatigue/.test(m)));
  // the longest: three turns
  const other = { mon: { name: "B", currentHp: 40 }, species: { type1: "Normal" }, maxHp: 40 };
  const go = () => applyMoveEffects({ move: move("Outrage"), attacker: other, hits: [side()], rng: () => 0.99 });
  go(); go();
  assert.equal(lockedMove(other.mon), "Outrage");
  assert.equal(isConfused(other.mon), false);
  go();
  assert.equal(isConfused(other.mon), true);
});

test("leaving the field ends confusion and a rampage", () => {
  const mon = { name: "A", confused: 3, rampage: { move: "Thrash", left: 1 }, status: "Burn" };
  clearVolatile(mon);
  assert.deepEqual(mon, { name: "A", status: "Burn" });
  assert.equal(lockedMove(mon), null);
});
