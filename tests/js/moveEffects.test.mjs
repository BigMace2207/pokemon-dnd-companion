import test from "node:test";
import assert from "node:assert/strict";
import { computeDamage, rollMultiplier } from "../../js/pokemon/calc.js";
import { effectsOf, applyMoveEffects, stageMult } from "../../js/pokemon/moveEffects.js";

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
  assert.ok(effectsOf({ name: "Trick Room", category: "Status", effect: "For five turns, slower Pokémon will act before faster Pokémon." }).note);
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
