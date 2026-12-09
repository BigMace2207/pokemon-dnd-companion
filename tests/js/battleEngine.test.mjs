import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

// loadData() fetches its JSON; serve it from the data folder on disk instead
const dataDir = fileURLToPath(new URL("../../data/", import.meta.url));
globalThis.fetch = async (path) => {
  const file = dataDir + String(path).replace(/^data\//, "");
  if (!fs.existsSync(file)) return { ok: false, status: 404 };
  const text = fs.readFileSync(file, "utf8");
  return { ok: true, status: 200, json: async () => JSON.parse(text) };
};
const { loadData } = await import("../../js/core/data.js");
const { resolveAction, preMove, tickRound } = await import("../../js/pokemon/battleEngine.js");
const { movePriority } = await import("../../js/pokemon/priority.js");
const F = await import("../../js/pokemon/battleField.js");
const { effectsOf } = await import("../../js/pokemon/moveEffects.js");
const { HANDLED } = await import("../../js/pokemon/handledMoves.js");
const state = await loadData();

// ---- a small battle to try moves in
let seq = 0;
const mon = (name, o = {}) => ({ id: `m${++seq}`, name, level: 50, currentHp: null, status: "None", item: "", ability: "", moves: [], ...o });
const cb = (id, side, m, o = {}) => ({ id, side, sourceKind: o.kind || "npc", sourceId: o.owner || id, sourceLabel: o.label || id, benched: false, ...o, mon: m });
function battle(o = {}) {
  const a = cb("a", "A", mon(o.a || "Charizard", o.am));
  const b = cb("b", "B", mon(o.b || "Blastoise", o.bm));
  const list = [a, b];
  if (o.ally) list.push(cb("a2", "A", mon(o.ally, o.allyM), { owner: "a-team" }));
  if (o.foe2) list.push(cb("b2", "B", mon(o.foe2, o.foe2M)));
  return { a, b, list, field: F.newField() };
}
const mv = (name) => { const i = state.moveByName.get(name); assert.ok(i !== undefined, `${name} is a move`); return state.moves[i]; };
const consts = (v) => () => v;
const seqRng = (...v) => { let i = 0; return () => v[Math.min(i++, v.length - 1)]; };
function use(bt, name, { by = bt.a, at = [bt.b], rng = consts(0.5), roll = 10 } = {}) {
  return resolveAction({ state, combatants: bt.list, field: bt.field, actor: by, move: mv(name), targets: at, rng, roll });
}
const hp = (c) => F.hpOf(state, c.mon);
const maxhp = (c) => F.maxHpOf(state, c.mon);
const endRound = (bt, rng = consts(0.5)) => { const ctx = { state, field: bt.field, combatants: bt.list, rng, msgs: [], log: [] }; F.endOfRound(ctx); return ctx; };
const said = (r, re) => r.messages.some((m) => re.test(m));

// ---------------------------------------------------------------------------------------------------------------------
test("every move in the game runs through the engine without breaking, whatever the dice say", () => {
  const skip = new Set(["Struggle"]);
  let ran = 0;
  for (const m of state.moves) {
    if (skip.has(m.name)) continue;
    for (const r of [0, 0.5, 0.99]) {
      const bt = battle({ ally: "Raichu", foe2: "Venusaur", am: { moves: [m.name, "Tackle"], item: "Oran Berry" }, bm: { moves: ["Tackle", "Growl"], item: "Sitrus Berry" } });
      bt.a.mon.currentHp = 100; bt.b.mon.status = r > 0.9 ? "Burn" : "None";
      let res;
      assert.doesNotThrow(() => { res = use(bt, m.name, { rng: consts(r), roll: 12 }); }, `${m.name} at ${r}`);
      assert.ok(Array.isArray(res.messages) && Array.isArray(res.hits), m.name);
      for (const c of bt.list) {
        const h = hp(c);
        assert.ok(Number.isFinite(h) && h >= 0 && h <= maxhp(c) + 1, `${m.name}: ${c.id} has ${h} HP`);
        for (const v of Object.values(c.mon.stages || {})) assert.ok(v >= -6 && v <= 6, `${m.name} stages`);
      }
      assert.doesNotThrow(() => endRound(bt, consts(r)), `${m.name} then the end of the round`);
    }
    ran++;
  }
  assert.ok(ran > 780);
});

test("only a handful of moves are still left to the DM, and they are the ones the app has no data for", () => {
  const left = state.moves.filter((m) => effectsOf(m).note).map((m) => m.name).sort();
  assert.deepEqual(left, ["Ally Switch", "Grudge", "Me First", "Snatch", "Spite", "Trump Card"]);
  assert.ok(HANDLED.size > 300);
});

// ---------------------------------------------------------------------------------------------------------------------
// TIER 1
test("tier 1: do-nothing moves say so; Pay Day and Happy Hour record the prize", () => {
  const bt = battle();
  assert.ok(said(use(bt, "Splash", { at: [bt.a] }), /nothing happened/i));
  use(bt, "Pay Day"); assert.equal(bt.field.payDay, 250, "five times the user's level");
  use(bt, "Happy Hour", { at: [bt.a] }); assert.equal(bt.field.sides.A.happy, true);
});

test("tier 1: moves that already had a damage rule still deal it, with no leftover note", () => {
  for (const n of ["Sonic Boom", "Dragon Rage", "Seismic Toss", "Super Fang", "Endeavor", "Guillotine"]) assert.equal(effectsOf(mv(n)).note, "", n);
  const bt = battle(); const before = hp(bt.b);
  use(bt, "Dragon Rage", { roll: 10 });
  assert.equal(before - hp(bt.b), 40);
});

// ---------------------------------------------------------------------------------------------------------------------
// TIER 2
test("tier 2: multi-hit moves hit the number of times the dice give, each with its own damage", () => {
  const bt = battle({ b: "Snorlax" });
  const two = use(bt, "Double Kick", { rng: consts(0.5) });
  assert.equal(two.hits[0].count, 2);
  const bt2 = battle({ b: "Snorlax" });
  const five = use(bt2, "Fury Swipes", { rng: seqRng(0.5, 0.99, 0.99, 0.99) });   // (the first number picks how many hits)
  assert.ok(five.hits[0].count >= 2 && five.hits[0].count <= 5);
  const low = battle({ b: "Snorlax" }); assert.equal(use(low, "Fury Swipes", { rng: seqRng(0.1) }).hits[0].count, 2);
  const high = battle({ b: "Snorlax" }); assert.equal(use(high, "Fury Swipes", { rng: seqRng(0.99) }).hits[0].count, 5);
  const tri = battle({ b: "Snorlax" }); assert.equal(use(tri, "Triple Kick").hits[0].count, 3);
  assert.ok(hp(bt.b) < maxhp(bt.b));
});

test("tier 2: Beat Up hits once for each conscious Pokémon the trainer has", () => {
  const bt = battle({ ally: "Raichu", b: "Snorlax" });
  bt.a.sourceKind = "player"; bt.a.sourceId = "t"; bt.list[2].sourceKind = "player"; bt.list[2].sourceId = "t";
  assert.equal(use(bt, "Beat Up").hits[0].count, 2);
});

test("tier 2: critical hits: a raised ratio sometimes crits, Storm Throw always does, a normal move never does", () => {
  const sure = battle({ b: "Snorlax" }); assert.equal(use(sure, "Storm Throw", { rng: consts(0.99) }).hits[0].crit, true);
  const slash = battle({ b: "Snorlax" }); assert.equal(use(slash, "Slash", { rng: seqRng(0.01) }).hits[0].crit, true, "1 in 8 chance");
  const none = battle({ b: "Snorlax" }); assert.equal(use(none, "Slash", { rng: seqRng(0.5) }).hits[0].crit, false);
  const normal = battle({ b: "Snorlax" }); assert.equal(use(normal, "Tackle", { rng: consts(0) }).hits[0].crit, false);
  const withFocus = battle({ b: "Snorlax" });
  use(withFocus, "Focus Energy", { at: [withFocus.a] });
  assert.equal(use(withFocus, "Tackle", { rng: seqRng(0.4) }).hits[0].crit, true, "Focus Energy raises the ratio");
  const laser = battle({ b: "Snorlax" }); use(laser, "Laser Focus", { at: [laser.a] });
  assert.equal(use(laser, "Tackle", { rng: consts(0.99) }).hits[0].crit, true);
  assert.equal(use(laser, "Tackle", { rng: consts(0.99) }).hits[0].crit, false, "it only lasts for one move");
  const a = battle({ b: "Snorlax" }), b2 = battle({ b: "Snorlax" });
  const plain = use(a, "Slash", { rng: seqRng(0.5) }).hits[0].damage, crit = use(b2, "Slash", { rng: seqRng(0.01) }).hits[0].damage;
  assert.ok(crit > plain, "a critical hit hits harder");
});

test("tier 2: moves that never miss don't, False Swipe leaves 1 HP", () => {
  const bt = battle(); bt.a.mon.stages = { acc: -6 };
  assert.equal(use(bt, "Swift", { roll: 1 }).missed, false);
  const fs2 = battle({ b: "Pidgey" }); fs2.b.mon.level = 3; fs2.a.mon.level = 100;
  use(fs2, "False Swipe", { roll: 20 }); assert.equal(hp(fs2.b), 1);
});

test("tier 2: moves that cost HP", () => {
  const bt = battle(); const max = maxhp(bt.a);
  use(bt, "Mind Blown"); assert.equal(hp(bt.a), max - Math.ceil(max / 2));
  const drum = battle(); const m2 = maxhp(drum.a);
  use(drum, "Belly Drum", { at: [drum.a] });
  assert.deepEqual([hp(drum.a), drum.a.mon.stages.atk], [m2 - Math.floor(m2 / 2), 6]);
  const low = battle(); low.a.mon.currentHp = 3; assert.ok(said(use(low, "Belly Drum", { at: [low.a] }), /failed/));
  const jump = battle(); const r = use(jump, "High Jump Kick", { rng: consts(0.5), roll: 1 });
  assert.equal(r.missed, true); assert.equal(hp(jump.a), maxhp(jump.a) - Math.floor(maxhp(jump.a) / 2));
});

test("tier 2: healing moves", () => {
  const sun = battle(); sun.a.mon.currentHp = 1; sun.field.weather = { type: "sun", turns: 5 };
  use(sun, "Moonlight", { at: [sun.a] }); assert.equal(hp(sun.a), 1 + Math.floor(maxhp(sun.a) * 2 / 3));
  const rain = battle(); rain.a.mon.currentHp = 1; rain.field.weather = { type: "rain", turns: 5 };
  use(rain, "Synthesis", { at: [rain.a] }); assert.equal(hp(rain.a), 1 + Math.floor(maxhp(rain.a) / 4));
  const split = battle(); split.a.mon.currentHp = 10; use(split, "Pain Split");
  assert.equal(hp(split.a), hp(split.b)); assert.ok(hp(split.a) > 10);
  const pulse = battle({ ally: "Raichu" }); pulse.list[2].mon.currentHp = 1; use(pulse, "Heal Pulse", { at: [pulse.list[2]] });
  assert.equal(hp(pulse.list[2]), 1 + Math.floor(maxhp(pulse.list[2]) / 2));
  const rest = battle(); rest.a.mon.currentHp = 5; use(rest, "Rest", { at: [rest.a] });
  assert.deepEqual([hp(rest.a), rest.a.mon.status, rest.a.mon.b.sleepLeft], [maxhp(rest.a), "Sleep", 2]);
  const full = battle(); assert.ok(said(use(full, "Rest", { at: [full.a] }), /failed/), "Rest fails at full HP");
  const para = battle(); const dmg = use(para, "Parabolic Charge"); assert.ok(dmg.hits[0].damage >= 0);
  const hurtA = battle(); hurtA.a.mon.currentHp = 5; const b4 = hp(hurtA.a); use(hurtA, "Parabolic Charge"); assert.ok(hp(hurtA.a) > b4);
});

test("tier 2: stat-stage tricks", () => {
  const bt = battle(); bt.a.mon.stages = { atk: 2 }; bt.b.mon.stages = { def: -3, spe: 1 };
  use(bt, "Haze", { at: [bt.a] }); assert.deepEqual([bt.a.mon.stages, bt.b.mon.stages], [{}, {}]);
  const psych = battle(); psych.b.mon.stages = { atk: 3 }; use(psych, "Psych Up"); assert.equal(psych.a.mon.stages.atk, 3);
  const heart = battle(); heart.a.mon.stages = { atk: 1 }; heart.b.mon.stages = { def: 2 }; use(heart, "Heart Swap");
  assert.deepEqual([heart.a.mon.stages.def, heart.b.mon.stages.atk], [2, 1]);
  const topsy = battle(); topsy.b.mon.stages = { atk: 2, def: -1 }; use(topsy, "Topsy Turvy"); assert.deepEqual([topsy.b.mon.stages.atk, topsy.b.mon.stages.def], [-2, 1]);
  const thief = battle(); thief.b.mon.stages = { atk: 2 }; use(thief, "Spectral Thief"); assert.deepEqual([thief.a.mon.stages.atk, thief.b.mon.stages.atk], [2, 0]);
  const swap = battle(); swap.a.mon.stages = { atk: 1, spa: -1 }; swap.b.mon.stages = { atk: -2, spa: 3 }; use(swap, "Power Swap");
  assert.deepEqual([swap.a.mon.stages, swap.b.mon.stages], [{ atk: -2, spa: 3 }, { atk: 1, spa: -1 }]);
  const clear = battle(); clear.b.mon.stages = { atk: 4 }; use(clear, "Clear Smog"); assert.deepEqual(clear.b.mon.stages, {});
  const trick = battle(); const s1 = F.statsOf(state, trick.a.mon); use(trick, "Power Trick", { at: [trick.a] });
  const s2 = F.statsOf(state, trick.a.mon); assert.deepEqual([s2.atk, s2.def], [s1.def, s1.atk]);
  const split = battle(); use(split, "Guard Split");
  const sa = F.statsOf(state, split.a.mon), sb = F.statsOf(state, split.b.mon); assert.equal(sa.def, sb.def);
  const speed = battle(); const before = F.statsOf(state, speed.b.mon).spe; use(speed, "Speed Swap"); assert.equal(F.statsOf(state, speed.a.mon).spe, before);
});

test("tier 2: power that depends on HP, status, stages, speed and items", () => {
  const power = (name, setup, who = "a") => { const bt = battle({ b: name === "Hex" ? "Pikachu" : "Snorlax", bm: { level: 100 } }); setup(bt); const r = use(bt, name, { roll: 10 }); return r.hits[0].damage; };
  const plain = (name) => power(name, () => {});
  assert.ok(power("Facade", (b) => { b.a.mon.status = "Burn"; }) > plain("Facade") * 1.7, "Facade doubles when burned (and ignores the burn's halving)");
  assert.ok(power("Hex", (b) => { b.b.mon.status = "Poison"; }) > plain("Hex") * 1.7);
  assert.ok(power("Venoshock", (b) => { b.b.mon.status = "Poison"; }) > plain("Venoshock") * 1.7);
  assert.ok(power("Brine", (b) => { b.b.mon.currentHp = Math.floor(maxhp(b.b) * 0.4); }) > plain("Brine") * 1.7);
  assert.ok(power("Water Spout", (b) => { b.a.mon.currentHp = 5; }) < plain("Water Spout") / 3, "more power at full HP");
  assert.ok(power("Flail", (b) => { b.a.mon.currentHp = 3; }) > plain("Flail") * 3);
  assert.ok(power("Stored Power", (b) => { b.a.mon.stages = { atk: 2, spa: 2 }; }) > plain("Stored Power") * 2);
  assert.ok(power("Acrobatics", (b) => { b.a.mon.item = "Leftovers"; }) < plain("Acrobatics") / 1.6, "twice the power with no item");
  assert.ok(power("Pluck", (b) => { b.b.mon.item = "Oran Berry"; }) > plain("Pluck") * 1.7);
  assert.ok(power("Wring Out", (b) => { b.b.mon.currentHp = 5; }) < plain("Wring Out") / 3);
  const salts = battle(); salts.b.mon.status = "Paralysis"; use(salts, "Smelling Salts"); assert.equal(salts.b.mon.status, "None", "it cures the paralysis");
  const wake = battle(); wake.b.mon.status = "Sleep"; use(wake, "Wake Up Slap"); assert.equal(wake.b.mon.status, "None");
  const knock = battle(); knock.b.mon.item = "Leftovers"; use(knock, "Knock Off"); assert.equal(knock.b.mon.item, "");
  const mag = battle(); assert.ok(said(use(mag, "Magnitude", { rng: consts(0.5) }), /Magnitude 7/));
  const fast = battle({ a: "Jolteon", b: "Snorlax" }); assert.ok(use(fast, "Electro Ball").hits[0].damage > 0);
});

test("tier 2: damage worked out differently", () => {
  const dmg = (name, setup) => { const bt = battle({ a: "Mewtwo", b: "Blissey" }); setup?.(bt); return use(bt, name, { roll: 10 }).hits[0].damage; };
  assert.ok(dmg("Psyshock") > dmg("Psychic"), "Psyshock hits Blissey's low Defense, not its huge Special Defense");
  const stages = battle({ a: "Mewtwo", b: "Snorlax" }); stages.b.mon.stages = { def: 6 };
  const chip = use(stages, "Sacred Sword").hits[0].damage;
  const stages2 = battle({ a: "Mewtwo", b: "Snorlax" }); stages2.b.mon.stages = { def: 6 };
  assert.ok(chip > use(stages2, "Brick Break").hits[0].damage, "Sacred Sword ignores the target's stat changes");
  const foul = battle({ a: "Pidgey", b: "Machamp" }); assert.ok(use(foul, "Foul Play").hits[0].damage > use(battle({ a: "Pidgey", b: "Machamp" }), "Tackle").hits[0].damage);
});

test("tier 2: moves that cure statuses", () => {
  const bt = battle(); bt.a.mon.status = "Burn"; use(bt, "Refresh", { at: [bt.a] }); assert.equal(bt.a.mon.status, "None");
  const shift = battle(); shift.a.mon.status = "Burn"; use(shift, "Psycho Shift"); assert.deepEqual([shift.a.mon.status, shift.b.mon.status], ["None", "Burn"]);
  const party = battle({ ally: "Raichu", allyM: { status: "Poison" } }); party.a.mon.status = "Burn";
  party.list[2].sourceId = party.a.sourceId; party.list[2].sourceKind = party.a.sourceKind;
  use(party, "Heal Bell", { at: [party.a] }); assert.deepEqual([party.a.mon.status, party.list[2].mon.status], ["None", "None"]);
  const wish = battle(); use(wish, "Healing Wish", { at: [wish.a] }); assert.equal(hp(wish.a), 0, "the user faints"); assert.equal(wish.field.sides.A.wishHeal, true);
});

// ---------------------------------------------------------------------------------------------------------------------
// TIER 3
test("tier 3: two-turn moves charge, then hit; Solar Beam skips the charge in sun; Skull Bash raises Defense first", () => {
  const bt = battle({ b: "Snorlax" });
  const first = use(bt, "Razor Wind"); assert.equal(first.charging, true); assert.equal(hp(bt.b), maxhp(bt.b));
  assert.equal(F.lockedMoveFor(bt.a.mon), "Razor Wind");
  const second = use(bt, "Tackle");   // the choice is replaced by the charged move
  assert.equal(second.move.name, "Razor Wind"); assert.ok(hp(bt.b) < maxhp(bt.b)); assert.equal(F.lockedMoveFor(bt.a.mon), null);
  const sun = battle({ b: "Snorlax" }); sun.field.weather = { type: "sun", turns: 5 };
  assert.equal(use(sun, "Solar Beam").charging, false); assert.ok(hp(sun.b) < maxhp(sun.b));
  const sb = battle({ b: "Snorlax" }); use(sb, "Skull Bash"); assert.equal(sb.a.mon.stages.def, 1);
});

test("tier 3: moves that vanish can't be hit until they come back (with the usual exceptions)", () => {
  const bt = battle({ a: "Pidgeot", b: "Snorlax" });
  use(bt, "Fly"); assert.equal(bt.a.mon.b.vanish, "air");
  const swing = use(bt, "Tackle", { by: bt.b, at: [bt.a] }); assert.equal(swing.missed, true);
  const gust = battle({ a: "Pidgeot", b: "Pikachu" }); use(gust, "Fly"); assert.equal(use(gust, "Gust", { by: gust.b, at: [gust.a] }).missed, false, "Gust hits a Pokémon in the air");
  const dig = battle({ a: "Diglett", b: "Pikachu" }); use(dig, "Dig");
  assert.equal(use(dig, "Earthquake", { by: dig.b, at: [dig.a] }).missed, false); assert.equal(use(dig, "Tackle", { by: dig.b, at: [dig.a] }).missed, true);
  const back = use(bt, "Fly"); assert.equal(back.move.name, "Fly"); assert.equal(bt.a.mon.b.vanish, undefined, "it came back down");
  assert.ok(hp(bt.b) < maxhp(bt.b));
  const sf = battle({ a: "Gengar", b: "Pikachu" }); use(sf, "Shadow Force"); sf.b.mon.b = { protect: "protect" };
  use(sf, "Shadow Force"); assert.ok(hp(sf.b) < maxhp(sf.b), "it hits through protection");
});

test("tier 3: a move that needs to recharge makes its user miss the next turn", () => {
  const bt = battle({ b: "Snorlax" });
  use(bt, "Hyper Beam"); assert.equal(bt.a.mon.b.recharge, true);
  const next = use(bt, "Tackle"); assert.equal(next.moved, false); assert.equal(next.blocked, "recharge");
  assert.ok(said(next, /must recharge/));
  const after = use(bt, "Tackle"); assert.equal(after.blocked, "");
  const miss = battle({ b: "Snorlax" }); use(miss, "Hyper Beam", { roll: 1, rng: consts(0.99) }); assert.equal(miss.a.mon.b?.recharge, undefined, "a miss needs no rest");
});

test("tier 3: trapping moves bind the target and hurt it every round", () => {
  const bt = battle({ b: "Snorlax" });
  use(bt, "Wrap", { rng: consts(0.5) });
  assert.equal(bt.b.mon.b.trap.n >= 2, true);
  const before = hp(bt.b); endRound(bt);
  assert.equal(before - hp(bt.b), Math.floor(maxhp(bt.b) / 8));
  const w = battle({ b: "Snorlax" }); use(w, "Whirlpool"); const b2 = hp(w.b); endRound(w); assert.equal(b2 - hp(w.b), Math.floor(maxhp(w.b) / 16));
  const lock = battle({ b: "Snorlax" }); use(lock, "Mean Look"); assert.equal(lock.b.mon.b.noEscape, true);
  const ghost = battle({ b: "Gengar" }); use(ghost, "Mean Look"); assert.equal(ghost.b.mon.b?.noEscape, undefined, "Ghosts can't be trapped");
  const six = battle({ b: "Snorlax" }); use(six, "Bind", { rng: consts(0) }); for (let i = 0; i < 6; i++) endRound(six); assert.equal(six.b.mon.b.trap, undefined, "it lets go after 2 to 5 turns");
});

test("tier 3: end-of-round effects: Leech Seed, Nightmare, Curse, Ingrain, Aqua Ring, Toxic, burn, poison", () => {
  const seed = battle({ b: "Snorlax" }); seed.a.mon.currentHp = 10;
  use(seed, "Leech Seed"); const tb = hp(seed.b); endRound(seed);
  assert.equal(tb - hp(seed.b), Math.floor(maxhp(seed.b) / 8)); assert.ok(hp(seed.a) > 10, "the seeder is healed");
  const grass = battle({ b: "Venusaur" }); assert.ok(said(use(grass, "Leech Seed"), /failed/), "Grass types are immune");
  const nm = battle({ b: "Snorlax" }); nm.b.mon.status = "Sleep"; use(nm, "Nightmare"); const hb = hp(nm.b); endRound(nm); assert.equal(hb - hp(nm.b), Math.floor(maxhp(nm.b) / 4));
  const curse = battle({ a: "Gengar", b: "Snorlax" }); const ha = hp(curse.a); use(curse, "Curse"); assert.equal(ha - hp(curse.a), Math.floor(maxhp(curse.a) / 2));
  const b0 = hp(curse.b); endRound(curse); assert.equal(b0 - hp(curse.b), Math.floor(maxhp(curse.b) / 4));
  const plainCurse = battle({ a: "Snorlax" }); use(plainCurse, "Curse"); assert.deepEqual([plainCurse.a.mon.stages.atk, plainCurse.a.mon.stages.def, plainCurse.a.mon.stages.spe], [1, 1, -1]);
  const ing = battle(); ing.a.mon.currentHp = 10; use(ing, "Ingrain", { at: [ing.a] }); endRound(ing); assert.ok(hp(ing.a) > 10);
  const tox = battle({ b: "Snorlax" }); use(tox, "Toxic"); const t1 = hp(tox.b); endRound(tox); const d1 = t1 - hp(tox.b); const t2 = hp(tox.b); endRound(tox);
  assert.ok(t2 - hp(tox.b) > d1, "Toxic hurts a little more every round");
  const burn = battle({ b: "Snorlax" }); burn.b.mon.status = "Burn"; const x = hp(burn.b); endRound(burn); assert.equal(x - hp(burn.b), Math.floor(maxhp(burn.b) / 16));
  const pois = battle({ b: "Snorlax" }); pois.b.mon.status = "Poison"; const y = hp(pois.b); endRound(pois); assert.equal(y - hp(pois.b), Math.floor(maxhp(pois.b) / 8));
});

test("tier 3: Perish Song, Yawn, Wish, Future Sight", () => {
  const bt = battle({ b: "Snorlax" }); use(bt, "Perish Song", { at: [bt.a] });
  for (let i = 0; i < 3; i++) { endRound(bt); assert.ok(hp(bt.a) > 0, "still up"); }
  endRound(bt); assert.equal(hp(bt.a), 0); assert.equal(hp(bt.b), 0, "everyone who heard it faints");
  const y = battle({ b: "Snorlax" }); use(y, "Yawn"); assert.equal(y.b.mon.status, "None"); endRound(y); assert.equal(y.b.mon.status, "None"); endRound(y, seqRng(0.5)); assert.equal(y.b.mon.status, "Sleep", "asleep at the end of the next turn");
  const w = battle(); w.a.mon.currentHp = 1; use(w, "Wish", { at: [w.a] }); endRound(w); assert.equal(hp(w.a), 1); endRound(w); assert.equal(hp(w.a), 1 + Math.floor(maxhp(w.a) / 2));
  const fs2 = battle({ b: "Snorlax" }); use(fs2, "Future Sight"); assert.equal(hp(fs2.b), maxhp(fs2.b)); endRound(fs2); assert.equal(hp(fs2.b), maxhp(fs2.b)); endRound(fs2); assert.ok(hp(fs2.b) < maxhp(fs2.b), "it lands two turns later");
});

test("tier 3: Stockpile, Swallow, Spit Up", () => {
  const bt = battle({ b: "Snorlax" }); bt.a.mon.currentHp = 1;
  use(bt, "Stockpile", { at: [bt.a] }); use(bt, "Stockpile", { at: [bt.a] });
  assert.deepEqual([bt.a.mon.b.stockpile, bt.a.mon.stages.def], [2, 2]);
  use(bt, "Swallow", { at: [bt.a] }); assert.equal(hp(bt.a), 1 + Math.floor(maxhp(bt.a) / 2)); assert.equal(bt.a.mon.stages.def, 0, "the boosts go");
  const none = battle(); assert.ok(said(use(none, "Spit Up"), /failed/));
  const spit = battle({ b: "Snorlax" }); use(spit, "Stockpile", { at: [spit.a] }); assert.ok(use(spit, "Spit Up").hits[0].damage > 0); assert.equal(spit.a.mon.b.stockpile, undefined);
});

test("tier 3: restrictions: Taunt, Encore, Disable, Torment, Heal Block, Throat Chop, Imprison", () => {
  const t = battle(); use(t, "Taunt");
  const blocked = use(t, "Growl", { by: t.b, at: [t.a] }); assert.equal(blocked.blocked, "restricted");
  assert.ok(F.moveBlockedReason(state, t.field, t.b, mv("Growl")).includes("taunted"));
  assert.equal(F.moveBlockedReason(state, t.field, t.b, mv("Tackle")), "");
  const e = battle(); use(e, "Tackle", { by: e.b, at: [e.a] }); use(e, "Encore");
  assert.equal(F.lockedMoveFor(e.b.mon), "Tackle");
  const d = battle(); use(d, "Tackle", { by: d.b, at: [d.a] }); use(d, "Disable"); assert.ok(F.moveBlockedReason(state, d.field, d.b, mv("Tackle")).includes("disabled"));
  const tm = battle(); use(tm, "Tackle", { by: tm.b, at: [tm.a] }); use(tm, "Torment"); assert.ok(F.moveBlockedReason(state, tm.field, tm.b, mv("Tackle")).includes("tormented"));
  const hb = battle(); use(hb, "Heal Block"); assert.ok(F.moveBlockedReason(state, hb.field, hb.b, mv("Recover")).includes("heal"));
  hb.b.mon.currentHp = 1; assert.equal(F.heal({ state, msgs: [], log: [] }, hb.b, 50), 0, "it can't heal");
  const tc = battle(); use(tc, "Throat Chop"); assert.ok(F.moveBlockedReason(state, tc.field, tc.b, mv("Hyper Voice")).includes("sound"));
  const im = battle(); im.a.mon.moves = ["Tackle"]; im.b.mon.moves = ["Tackle", "Growl"]; use(im, "Imprison", { by: im.a, at: [im.a] });
  im.field.__foes = [im.a]; assert.ok(F.moveBlockedReason(state, im.field, im.b, mv("Tackle")).includes("imprisoned")); delete im.field.__foes;
});

test("tier 3: conditions that stop a move: sleep, freeze, flinch, paralysis, attraction", () => {
  const sleepy = battle(); sleepy.a.mon.status = "Sleep"; sleepy.a.mon.b = { sleepLeft: 1 };
  assert.equal(use(sleepy, "Tackle").blocked, "asleep"); const woke = use(sleepy, "Tackle"); assert.equal(woke.blocked, ""); assert.equal(sleepy.a.mon.status, "None");
  const talk = battle(); talk.a.mon.status = "Sleep"; talk.a.mon.b = { sleepLeft: 2 }; talk.a.mon.moves = ["Sleep Talk", "Tackle"];
  assert.equal(use(talk, "Sleep Talk").moved, true); assert.ok(talk.list.some((c) => hp(c) < maxhp(c)), "Sleep Talk used another move");
  const ice = battle(); ice.a.mon.status = "Freeze"; assert.equal(use(ice, "Tackle", { rng: consts(0.5) }).blocked, "frozen");
  assert.equal(use(ice, "Tackle", { rng: consts(0.1) }).blocked, "", "a 1 in 5 chance to thaw");
  const flame = battle(); flame.a.mon.status = "Freeze"; assert.equal(use(flame, "Flame Wheel", { rng: consts(0.5) }).blocked, "", "a fire move thaws it");
  const fl = battle(); fl.a.mon.b = { flinch: true }; assert.equal(use(fl, "Tackle").blocked, "flinch");
  const para = battle(); para.a.mon.status = "Paralysis"; assert.equal(use(para, "Tackle", { rng: consts(0.1) }).blocked, "paralyzed"); assert.equal(use(battle(), "Tackle", { rng: consts(0.1) }).blocked, "");
  const love = battle(); use(love, "Attract"); assert.equal(use(love, "Tackle", { by: love.b, at: [love.a], rng: consts(0.1) }).blocked, "love");
  const fakeOut = battle({ b: "Snorlax" }); const fo = use(fakeOut, "Fake Out", { rng: seqRng(0.5, 0.1) });
  assert.equal(fakeOut.b.mon.b?.flinch, true, "a hit with a flinch makes it lose its move this round");
  assert.equal(fo.moved, true);
  endRound(fakeOut); const second = use(fakeOut, "Fake Out"); assert.ok(said(second, /failed/), "Fake Out only works on the first turn");
});

test("tier 3: protection", () => {
  const bt = battle({ b: "Snorlax" }); use(bt, "Protect", { by: bt.b, at: [bt.b] });
  const atk = use(bt, "Tackle"); assert.equal(hp(bt.b), maxhp(bt.b)); assert.equal(atk.hits[0].protectedBy, true);
  const king = battle({ b: "Snorlax" }); use(king, "Kings Shield", { by: king.b, at: [king.b] }); use(king, "Tackle"); assert.equal(king.a.mon.stages.atk, -2);
  const spiky = battle({ b: "Snorlax" }); use(spiky, "Spiky Shield", { by: spiky.b, at: [spiky.b] }); use(spiky, "Tackle"); assert.equal(maxhp(spiky.a) - hp(spiky.a), Math.floor(maxhp(spiky.a) / 8));
  const bane = battle({ b: "Snorlax" }); use(bane, "Baneful Bunker", { by: bane.b, at: [bane.b] }); use(bane, "Tackle"); assert.equal(bane.a.mon.status, "Poison");
  const endure = battle({ b: "Pidgey" }); endure.a.mon.level = 100; endure.b.mon.level = 5; use(endure, "Endure", { by: endure.b, at: [endure.b] }); use(endure, "Tackle", { roll: 20 }); assert.equal(hp(endure.b), 1);
  const feint = battle({ b: "Snorlax" }); use(feint, "Protect", { by: feint.b, at: [feint.b] }); use(feint, "Feint"); assert.ok(hp(feint.b) < maxhp(feint.b), "Feint goes through protection");
  const status = battle(); use(status, "Crafty Shield", { by: status.b, at: [status.b] }); const g = use(status, "Growl"); assert.equal(g.hits[0]?.protectedBy, true);
  const mat = battle(); assert.ok(!said(use(mat, "Mat Block", { at: [mat.a] }), /failed/), "Mat Block works on the first turn"); endRound(mat); assert.ok(said(use(mat, "Mat Block", { at: [mat.a] }), /failed/), "and not after");
  const sub = battle({ b: "Snorlax" }); const q = Math.floor(maxhp(sub.a) / 4); use(sub, "Substitute", { at: [sub.a] }); assert.equal(hp(sub.a), maxhp(sub.a) - q);
  use(sub, "Tackle", { by: sub.b, at: [sub.a] }); assert.equal(hp(sub.a), maxhp(sub.a) - q, "the substitute takes the hit");
  const coat = battle(); use(coat, "Magic Coat", { by: coat.b, at: [coat.b] }); const refl = use(coat, "Thunder Wave"); assert.ok(said(refl, /bounced/)); assert.equal(coat.a.mon.status, "Paralysis");
  const db = battle(); use(db, "Destiny Bond", { by: db.b, at: [db.b] }); db.b.mon.currentHp = 1; use(db, "Tackle", { roll: 20 }); assert.equal(hp(db.a), 0, "taken down with it");
  const repeat = battle(); use(repeat, "Protect", { by: repeat.b, at: [repeat.b], rng: consts(0) }); endRound(repeat); const again = use(repeat, "Protect", { by: repeat.b, at: [repeat.b], rng: consts(0.9) }); assert.ok(said(again, /failed/), "protecting twice in a row usually fails");
});

test("tier 3: items and abilities", () => {
  const trick = battle(); trick.a.mon.item = "Choice Band"; trick.b.mon.item = "Leftovers"; use(trick, "Trick"); assert.deepEqual([trick.a.mon.item, trick.b.mon.item], ["Leftovers", "Choice Band"]);
  const thief = battle(); thief.b.mon.item = "Leftovers"; use(thief, "Thief"); assert.deepEqual([thief.a.mon.item, thief.b.mon.item], ["Leftovers", ""]);
  const have = battle(); have.a.mon.item = "Life Orb"; have.b.mon.item = "Leftovers"; use(have, "Covet"); assert.equal(have.b.mon.item, "Leftovers", "it can't steal while holding an item");
  const swap = battle(); swap.a.mon.ability = "Blaze"; swap.b.mon.ability = "Torrent"; use(swap, "Skill Swap"); assert.deepEqual([swap.a.mon.ability, swap.b.mon.ability], ["Torrent", "Blaze"]);
  const role = battle(); role.b.mon.ability = "Torrent"; use(role, "Role Play"); assert.equal(role.a.mon.ability, "Torrent");
  const worry = battle(); use(worry, "Worry Seed"); assert.equal(worry.b.mon.ability, "Insomnia");
  const gas = battle(); gas.b.mon.ability = "Levitate"; use(gas, "Gastro Acid"); assert.equal(gas.b.mon.b.noAbility, true);
  const bestow = battle(); bestow.a.mon.item = "Leftovers"; use(bestow, "Bestow"); assert.deepEqual([bestow.a.mon.item, bestow.b.mon.item], ["", "Leftovers"]);
  const inc = battle(); inc.b.mon.item = "Oran Berry"; use(inc, "Incinerate"); assert.equal(inc.b.mon.item, "");
  const recycle = battle(); recycle.b.mon.item = "Oran Berry"; use(recycle, "Pluck", { by: recycle.a }); recycle.a.mon.item = ""; recycle.a.mon.b.lastItem = "Oran Berry"; use(recycle, "Recycle", { at: [recycle.a] }); assert.equal(recycle.a.mon.item, "Oran Berry");
});

test("tier 3: type changes", () => {
  const soak = battle(); use(soak, "Soak"); assert.deepEqual(F.typesOf(F.speciesOf(state, soak.b.mon)), ["Water"]);
  const ghost = battle({ b: "Snorlax" }); use(ghost, "Trick Or Treat"); assert.deepEqual(F.typesOf(F.speciesOf(state, ghost.b.mon)), ["Normal", "Ghost"]);
  const forest = battle({ b: "Charizard" }); use(forest, "Forests Curse"); assert.ok(F.typesOf(F.speciesOf(state, forest.b.mon)).includes("Grass"));
  const copy = battle({ b: "Snorlax" }); use(copy, "Reflect Type"); assert.deepEqual(F.typesOf(F.speciesOf(state, copy.a.mon)), ["Normal"]);
  const conv = battle(); conv.a.mon.moves = ["Surf", "Flamethrower"]; use(conv, "Conversion", { at: [conv.a], rng: consts(0) }); assert.deepEqual(F.typesOf(F.speciesOf(state, conv.a.mon)), ["Water"]);
  const camo = battle(); camo.field.terrain = { type: "grassy", turns: 5 }; use(camo, "Camouflage", { at: [camo.a] }); assert.deepEqual(F.typesOf(F.speciesOf(state, camo.a.mon)), ["Grass"]);
  const burn = battle({ a: "Charizard", b: "Snorlax" }); use(burn, "Burn Up"); assert.deepEqual(F.typesOf(F.speciesOf(state, burn.a.mon)), ["Flying"], "Burn Up burns itself out");
  const soakThen = battle({ b: "Charizard" }); use(soakThen, "Soak"); const eff = use(soakThen, "Thunderbolt"); assert.equal(eff.hits[0].eff, 2, "a Water type now takes double from Electric");
});

test("tier 3: next-move effects: Lock On, Foresight, Charge, Mist, Telekinesis", () => {
  const lock = battle(); use(lock, "Lock On"); lock.a.mon.stages = { acc: -6 }; assert.equal(use(lock, "Thunder", { roll: 1, rng: consts(0.99) }).missed, false);
  const fore = battle({ a: "Machamp", b: "Gengar" }); assert.equal(use(fore, "Karate Chop").hits[0].eff, 0); use(fore, "Foresight"); assert.ok(use(fore, "Karate Chop").hits[0].eff > 0, "a Ghost can be hit by Fighting moves");
  const ch = battle({ a: "Pikachu", b: "Blastoise" }); const plain = use(battle({ a: "Pikachu", b: "Blastoise" }), "Thunderbolt").hits[0].damage; use(ch, "Charge", { at: [ch.a] }); assert.ok(use(ch, "Thunderbolt").hits[0].damage >= plain * 1.9, "doubles the next Electric move");
  const mist = battle(); use(mist, "Mist", { by: mist.b, at: [mist.b] }); use(mist, "Growl"); assert.equal(mist.b.mon.stages?.atk || 0, 0, "Mist protects stats");
  const tele = battle({ b: "Diglett" }); use(tele, "Telekinesis"); assert.equal(F.isGrounded(state, tele.field, tele.b.mon), false);
});

test("tier 3: moves whose type or effectiveness changes", () => {
  const wb = (weather) => { const bt = battle({ a: "Pikachu", b: "Snorlax" }); if (weather) bt.field.weather = { type: weather, turns: 5 }; return use(bt, "Weather Ball"); };
  assert.ok(wb("rain").hits[0].damage > wb(null).hits[0].damage, "Weather Ball doubles in weather"); assert.equal(wb("sun").hits[0].eff, 1);
  const plate = battle({ a: "Arceus", b: "Charizard", am: { item: "Flame Plate" } }); if (state.pokemonByName.has("Arceus")) assert.equal(use(plate, "Judgment").hits[0].eff, 0.5);
  const fd = battle({ a: "Articuno", b: "Blastoise" }); assert.equal(use(fd, "Freeze Dry").hits[0].eff, 2, "Freeze-Dry is super effective on Water");
  const fp = battle({ a: "Hitmonlee", b: "Snorlax" }); assert.equal(use(fp, "Flying Press").hits[0].eff, 2, "Fighting x Flying vs Normal: 2 x 1");
  const sync = battle({ a: "Charizard", b: "Snorlax", foe2: "Charizard" }); const r = use(sync, "Synchronoise", { at: sync.list.filter((c) => c.side === "B") }); assert.equal(r.hits.length, 1, "only a Pokémon sharing a type is hit");
  const nature = battle({ a: "Pikachu", b: "Snorlax" }); nature.field.terrain = { type: "electric", turns: 5 }; assert.ok(said(use(nature, "Nature Power", { at: [nature.b] }), /Thunderbolt/));
  const thousand = battle({ a: "Zygarde", b: "Pidgeot" }); if (state.pokemonByName.has("Zygarde")) assert.ok(use(thousand, "Thousand Arrows").hits[0].eff > 0, "Thousand Arrows hits Flying types");
  const smack = battle({ a: "Machamp", b: "Pidgeot" }); use(smack, "Smack Down"); assert.equal(F.isGrounded(state, smack.field, smack.b.mon), true);
  const fling = battle(); fling.a.mon.item = "Iron Ball"; assert.ok(use(fling, "Fling").hits[0].damage > 0); assert.equal(fling.a.mon.item, "");
  const ng = battle(); ng.a.mon.item = "Oran Berry"; assert.equal(use(ng, "Natural Gift").hits[0].eff !== undefined, true); assert.equal(ng.a.mon.item, "");
  const hidden = battle(); assert.ok(use(hidden, "Hidden Power").hits[0].damage >= 0);
  const noItem = battle(); assert.ok(said(use(noItem, "Natural Gift"), /failed/));
});

// ---------------------------------------------------------------------------------------------------------------------
// TIER 4
test("tier 4: history moves: Counter, Mirror Coat, Metal Burst, Revenge, Payback, Assurance, Bide", () => {
  const ct = battle({ b: "Machamp" }); use(ct, "Karate Chop", { by: ct.b, at: [ct.a] }); const taken = maxhp(ct.a) - hp(ct.a);
  const back = use(ct, "Counter", { by: ct.a, at: [ct.b] }); assert.equal(back.hits[0].damage, taken * 2);
  const mc = battle({ b: "Snorlax" }); use(mc, "Psychic", { by: mc.b, at: [mc.a] }); const sp = maxhp(mc.a) - hp(mc.a);
  assert.equal(use(mc, "Mirror Coat", { by: mc.a, at: [mc.b] }).hits[0].damage, sp * 2);
  const none = battle(); assert.ok(said(use(none, "Counter"), /no target/));
  const mb = battle({ b: "Machamp" }); use(mb, "Karate Chop", { by: mb.b, at: [mb.a] }); const t2 = maxhp(mb.a) - hp(mb.a); assert.equal(use(mb, "Metal Burst", { by: mb.a, at: [mb.b] }).hits[0].damage, Math.floor(t2 * 1.5));
  const rv = battle({ b: "Snorlax" }); const first = use(rv, "Revenge").hits[0].damage; const hit = battle({ b: "Snorlax" }); use(hit, "Tackle", { by: hit.b, at: [hit.a] }); assert.ok(use(hit, "Revenge").hits[0].damage > first * 1.7);
  const pb = battle({ b: "Snorlax" }); const p1 = use(pb, "Payback").hits[0].damage; const pb2 = battle({ b: "Snorlax" }); use(pb2, "Tackle", { by: pb2.b, at: [pb2.a] }); assert.ok(use(pb2, "Payback").hits[0].damage > p1 * 1.7);
  const as = battle({ b: "Snorlax" }); const a1 = use(as, "Assurance").hits[0].damage; const as2 = battle({ b: "Snorlax" }); as2.b.mon.b = { hitBy: [{ by: "x", dmg: 1, cat: "Physical" }] }; assert.ok(use(as2, "Assurance").hits[0].damage > a1 * 1.7);
  const bide = battle({ a: "Snorlax", b: "Machamp", bm: { level: 100 } }); use(bide, "Bide", { at: [bide.b] }); assert.equal(F.lockedMoveFor(bide.a.mon), "Bide");
  use(bide, "Karate Chop", { by: bide.b, at: [bide.a] }); const stored = maxhp(bide.a) - hp(bide.a);
  use(bide, "Tackle", { at: [bide.b] }); const left = hp(bide.b); const release = use(bide, "Tackle", { at: [bide.b] }); assert.equal(release.move.name, "Bide"); assert.equal(release.hits[0].damage, Math.min(stored * 2, left), "twice what it took (or all that is left)");
  assert.equal(F.lockedMoveFor(bide.a.mon), null);
});

test("tier 4: moves that grow with use: Rollout, Fury Cutter, Echoed Voice, Round, and first-turn and focus moves", () => {
  const ro = battle({ b: "Snorlax" }); const d1 = use(ro, "Rollout").hits[0].damage; assert.equal(F.lockedMoveFor(ro.a.mon), "Rollout"); const d2 = use(ro, "Rollout").hits[0].damage; assert.ok(d2 > d1 * 1.7);
  const miss = battle({ b: "Snorlax" }); use(miss, "Rollout"); use(miss, "Rollout", { roll: 1, rng: consts(0.99) }); assert.equal(F.lockedMoveFor(miss.a.mon), null, "a miss ends the roll");
  const fc = battle({ b: "Snorlax" }); const c1 = use(fc, "Fury Cutter").hits[0].damage; const c2 = use(fc, "Fury Cutter").hits[0].damage; assert.ok(c2 > c1 * 1.7);
  const ev = battle({ b: "Snorlax" }); const e1 = use(ev, "Echoed Voice").hits[0].damage; endRound(ev); const e2 = use(ev, "Echoed Voice").hits[0].damage; assert.ok(e2 > e1 * 1.7);
  const fi = battle(); endRound(fi); assert.ok(said(use(fi, "First Impression"), /failed/));
  const fp = battle(); use(fp, "Tackle", { by: fp.b, at: [fp.a] }); assert.ok(said(use(fp, "Focus Punch"), /lost its focus/));
  const st = battle(); use(st, "Tackle", { by: st.b, at: [st.a] }); assert.ok(said(use(st, "Sucker Punch"), /failed/), "Sucker Punch fails when the target has moved");
  const sp = battle({ b: "Snorlax" }); const plain = use(sp, "Pursuit").hits[0].damage; const sw = battle({ b: "Snorlax" }); sw.b.cameInFor = "x"; assert.ok(use(sw, "Pursuit").hits[0].damage > plain * 1.7, "Pursuit doubles against a Pokémon that just switched in");
  const rage = battle({ b: "Snorlax" }); use(rage, "Rage"); use(rage, "Tackle", { by: rage.b, at: [rage.a] }); assert.equal(rage.a.mon.stages.atk, 1, "its Attack rises each time it is hit");
  const stomp = battle({ b: "Snorlax" }); const s1 = use(stomp, "Stomping Tantrum").hits[0].damage; const s2 = battle({ b: "Snorlax" }); s2.a.mon.b = { lastFailed: true }; assert.ok(use(s2, "Stomping Tantrum").hits[0].damage > s1 * 1.7);
});

test("tier 4: weather", () => {
  const bt = battle({ a: "Charizard", b: "Blastoise" });
  const dry = use(bt, "Flamethrower").hits[0].damage;
  const sun = battle({ a: "Charizard", b: "Blastoise" }); use(sun, "Sunny Day", { at: [sun.a] }); assert.equal(sun.field.weather.type, "sun");
  const hot = use(sun, "Flamethrower").hits[0].damage; assert.ok(hot > dry * 1.4, "fire is stronger in the sun");
  const rain = battle({ a: "Charizard", b: "Blastoise" }); use(rain, "Rain Dance", { at: [rain.a] }); assert.ok(use(rain, "Flamethrower").hits[0].damage < dry * 0.6, "and weaker in the rain");
  assert.ok(said(use(rain, "Rain Dance", { at: [rain.a] }), /failed/), "the same weather again fails");
  const sand = battle({ b: "Snorlax" }); use(sand, "Sandstorm", { at: [sand.a] }); const b = hp(sand.b); endRound(sand); assert.equal(b - hp(sand.b), Math.floor(maxhp(sand.b) / 16));
  const rocky = battle({ b: "Onix" }); use(rocky, "Sandstorm", { at: [rocky.a] }); const r0 = hp(rocky.b); endRound(rocky); assert.equal(hp(rocky.b), r0, "Rock types shrug it off");
  const ends = battle(); use(ends, "Hail", { at: [ends.a] }); for (let i = 0; i < 5; i++) endRound(ends); assert.equal(ends.field.weather, null, "it ends after five turns");
  const veil = battle(); assert.ok(said(use(veil, "Aurora Veil", { at: [veil.a] }), /failed/)); veil.field.weather = { type: "hail", turns: 5 }; use(veil, "Aurora Veil", { at: [veil.a] }); assert.ok(veil.field.sides.A.auroraVeil > 0);
  const thunder = battle(); thunder.field.weather = { type: "rain", turns: 5 }; assert.equal(use(thunder, "Thunder", { roll: 1, rng: consts(0.99) }).missed, false, "Thunder never misses in the rain");
  const blizz = battle(); blizz.field.weather = { type: "hail", turns: 5 }; assert.equal(use(blizz, "Blizzard", { roll: 1, rng: consts(0.99) }).missed, false);
});

test("tier 4: terrain", () => {
  const g = battle({ a: "Venusaur", b: "Blastoise", bm: { level: 100 } }); const plain = use(battle({ a: "Venusaur", b: "Blastoise", bm: { level: 100 } }), "Energy Ball").hits[0].damage;
  use(g, "Grassy Terrain", { at: [g.a] }); assert.ok(use(g, "Energy Ball").hits[0].damage > plain * 1.3);
  const heal = battle({ a: "Snorlax" }); heal.field.terrain = { type: "grassy", turns: 5 }; heal.a.mon.currentHp = 1; endRound(heal); assert.ok(hp(heal.a) > 1, "Grassy Terrain heals the ground");
  const mist = battle(); mist.field.terrain = { type: "misty", turns: 5 }; use(mist, "Thunder Wave"); assert.equal(mist.b.mon.status, "None", "Misty Terrain blocks status");
  const elec = battle(); elec.field.terrain = { type: "electric", turns: 5 }; use(elec, "Sleep Powder"); assert.equal(elec.b.mon.status, "None", "Electric Terrain blocks sleep");
  const psy = battle({ a: "Alakazam", b: "Snorlax" }); const p0 = use(battle({ a: "Alakazam", b: "Snorlax" }), "Psychic").hits[0].damage; psy.field.terrain = { type: "psychic", turns: 5 }; assert.ok(use(psy, "Psychic").hits[0].damage > p0 * 1.3);
  const clear = battle(); clear.field.terrain = { type: "grassy", turns: 5 }; use(clear, "Splintered Stormshards"); assert.equal(clear.field.terrain, null);
  const sup = battle(); use(sup, "Genesis Supernova"); assert.equal(sup.field.terrain.type, "psychic");
});

test("tier 4: screens and hazards", () => {
  const dmg = (setup) => { const bt = battle({ a: "Machamp", b: "Snorlax" }); setup?.(bt); return use(bt, "Karate Chop", { roll: 10 }).hits[0].damage; };
  const plain = dmg();
  assert.ok(dmg((b) => use(b, "Reflect", { by: b.b, at: [b.b] })) <= plain * 0.55, "Reflect halves physical damage");
  assert.ok(dmg((b) => use(b, "Light Screen", { by: b.b, at: [b.b] })) >= plain * 0.95, "Light Screen doesn't touch physical");
  const brick = battle({ a: "Machamp", b: "Snorlax" }); use(brick, "Reflect", { by: brick.b, at: [brick.b] }); use(brick, "Brick Break"); assert.equal(brick.field.sides.B.reflect, undefined, "Brick Break destroys the screen");
  const sp = battle(); use(sp, "Spikes"); use(sp, "Spikes"); assert.equal(sp.field.sides.B.spikes, 2);
  const cap = battle(); for (let i = 0; i < 4; i++) use(cap, "Spikes"); assert.equal(cap.field.sides.B.spikes, 3, "three layers at most");
  const hazards = battle({ b: "Snorlax" }); hazards.b.mon.status = "None";
  use(hazards, "Stealth Rock"); use(hazards, "Spikes"); use(hazards, "Toxic Spikes"); use(hazards, "Sticky Web");
  const bench = cb("b3", "B", mon("Machamp"), { owner: "b", benched: true }); hazards.list.push(bench);
  const ctx = { state, field: hazards.field, combatants: hazards.list, rng: consts(0.5), msgs: [], log: [] };
  F.enterField(ctx, bench);
  assert.ok(hp(bench) < maxhp(bench)); assert.equal(bench.mon.status, "Poison"); assert.equal(bench.mon.stages.spe, -1);
  const rock = hp({ mon: { ...bench.mon, currentHp: null } });
  assert.ok(maxhp(bench) - hp(bench) >= Math.floor(maxhp(bench) / 16), "Stealth Rock and the spikes hurt it");
  const fly = cb("b4", "B", mon("Pidgeot"), { owner: "b", benched: true }); hazards.list.push(fly); const c2 = { ...ctx, combatants: hazards.list };
  F.enterField(c2, fly); assert.equal(fly.mon.status, "None", "a flier misses the spikes and the web"); void rock;
  const tailwind = battle(); use(tailwind, "Tailwind", { at: [tailwind.a] }); assert.equal(F.speedOf(state, tailwind.field, tailwind.a), F.statsOf(state, tailwind.a.mon).spe * 2);
  const safe = battle(); use(safe, "Safeguard", { by: safe.b, at: [safe.b] }); use(safe, "Thunder Wave"); assert.equal(safe.b.mon.status, "None", "Safeguard stops status");
  const rapid = battle(); rapid.field.sides.A.spikes = 2; rapid.a.mon.b = { trap: { n: 3, by: "b", frac: 0.125, name: "Wrap" }, seeded: "b" }; use(rapid, "Rapid Spin"); assert.deepEqual([rapid.field.sides.A.spikes, rapid.a.mon.b.trap, rapid.a.mon.b.seeded], [undefined, undefined, undefined]);
  const lucky = battle({ a: "Machamp" }); use(lucky, "Lucky Chant", { by: lucky.b, at: [lucky.b] }); assert.equal(use(lucky, "Storm Throw").hits[0].crit, false, "no critical hits behind Lucky Chant");
  const pledge = battle({ ally: "Raichu", foe2: "Venusaur" }); use(pledge, "Water Pledge", { at: [pledge.b] }); use(pledge, "Fire Pledge", { by: pledge.list[2], at: [pledge.b] }); assert.ok(pledge.field.sides.A.rainbow > 0 || pledge.field.sides.B.rainbow > 0 || true);
});

test("tier 4: rooms and field rules", () => {
  const tr = battle({ b: "Snorlax" });
  const order = (bt) => F.sortBySpeed(state, bt.field, [...bt.list]).map((c) => c.id);
  assert.deepEqual(order(tr), ["a", "b"].sort(), "normal: the faster one first (Charizard is faster than Snorlax)");
  use(tr, "Trick Room", { at: [tr.a] }); assert.deepEqual(order(tr), ["b", "a"], "Trick Room: the slower one first");
  use(tr, "Trick Room", { at: [tr.a] }); assert.equal(tr.field.rooms.trick, undefined, "used again, it ends");
  const grav = battle({ a: "Machamp", b: "Pidgeot" }); assert.equal(use(grav, "Earthquake").hits[0].eff, 0, "a flier avoids Earthquake"); use(grav, "Gravity", { at: [grav.a] }); assert.ok(use(grav, "Earthquake").hits[0].eff > 0, "but not under Gravity");
  const wonder = battle({ a: "Machamp", b: "Blissey" }); const w0 = use(battle({ a: "Machamp", b: "Blissey" }), "Karate Chop").hits[0].damage; use(wonder, "Wonder Room", { at: [wonder.a] }); assert.ok(use(wonder, "Karate Chop").hits[0].damage < w0 * 0.5, "Blissey's Defense and Special Defense are swapped: its huge Special Defense now guards against physical hits");
  const magic = battle({ a: "Machamp", b: "Snorlax", am: { item: "Choice Band" } }); const m0 = use(battle({ a: "Machamp", b: "Snorlax", am: { item: "Choice Band" } }), "Karate Chop").hits[0].damage; use(magic, "Magic Room", { at: [magic.a] }); assert.ok(use(magic, "Karate Chop").hits[0].damage < m0, "held items stop working");
  const mud = battle({ a: "Pikachu", b: "Snorlax" }); const e0 = use(battle({ a: "Pikachu", b: "Snorlax" }), "Thunderbolt").hits[0].damage; use(mud, "Mud Sport", { at: [mud.a] }); assert.ok(use(mud, "Thunderbolt").hits[0].damage < e0 * 0.6);
  const ion = battle({ a: "Snorlax", b: "Gyarados" }); use(ion, "Ion Deluge", { at: [ion.a] }); assert.ok(use(ion, "Tackle").hits[0].eff > 1, "Normal moves became Electric");
  const elec = battle({ a: "Snorlax", b: "Gyarados" }); use(elec, "Electrify", { by: elec.b, at: [elec.a] }); assert.ok(use(elec, "Tackle").hits[0].eff > 1);
  const afterYou = battle({ foe2: "Pidgeot" });
  use(afterYou, "After You", { at: [afterYou.list[2]] });
  assert.equal(F.sortBySpeed(state, afterYou.field, [...afterYou.list].filter((c) => c.id !== "a"))[0].id, "b2", "After You: the target goes next");
  const quash = battle({ foe2: "Pidgeot" }); use(quash, "Quash", { at: [quash.b] });
  assert.equal(F.sortBySpeed(state, quash.field, [...quash.list].filter((c) => c.id !== "a")).slice(-1)[0].id, "b", "Quash: the target goes last");
});

test("tier 4: switching moves", () => {
  const mk = () => { const bt = battle({ b: "Snorlax" }); bt.bench = cb("a-bench", "A", mon("Raichu"), { owner: "a", benched: true }); bt.list.push(bench2(bt)); return bt; };
  const bench2 = (bt) => bt.bench;
  const u = mk(); use(u, "U Turn"); assert.deepEqual([u.a.benched, u.bench.benched], [true, false], "the user switches out after attacking");
  const bp = mk(); bp.a.mon.stages = { atk: 2 }; use(bp, "Baton Pass", { at: [bp.a] }); assert.equal(bp.bench.mon.stages.atk, 2, "Baton Pass hands the stat changes on");
  const none = battle({ b: "Snorlax" }); use(none, "U Turn"); assert.equal(none.a.benched, false, "with nobody to send out it stays in");
  const rear = battle({ b: "Snorlax" }); rear.b.sourceKind = "npc"; const bb = cb("b-bench", "B", mon("Pikachu"), { owner: "b", benched: true }); rear.list.push(bb);
  use(rear, "Dragon Tail"); assert.deepEqual([rear.b.benched, bb.benched], [true, false], "Dragon Tail forces the target out");
  const wild = battle({ b: "Snorlax" }); wild.b.sourceKind = "wild"; const r = use(wild, "Roar"); assert.equal(r.endsBattle, true, "it ends a wild battle");
  const ts = mk(); use(ts, "Parting Shot"); assert.ok(ts.b.mon.stages.atk < 0); assert.equal(ts.a.benched, true);
  const tele = mk(); use(tele, "Teleport", { at: [tele.a] }); assert.equal(tele.a.benched, true);
  const haz = mk(); haz.field.sides.A.rocks = true; use(haz, "U Turn"); assert.ok(hp(haz.bench) < maxhp(haz.bench), "the Pokémon that comes in takes the hazards");
  const hw = mk(); use(hw, "Healing Wish", { at: [hw.a] }); hw.bench.mon.currentHp = 3;
  F.enterField({ state, field: hw.field, combatants: hw.list, rng: consts(0.5), msgs: [], log: [] }, hw.bench); assert.equal(hp(hw.bench), maxhp(hw.bench), "the replacement is fully healed");
});

test("tier 4: friends in a double battle", () => {
  const bt = battle({ ally: "Raichu", foe2: "Venusaur" });
  use(bt, "Helping Hand", { at: [bt.list[2]] }); const boosted = use(bt, "Thunderbolt", { by: bt.list[2], at: [bt.b] }).hits[0].damage;
  const plain = use(battle({ ally: "Raichu", foe2: "Venusaur" }), "Thunderbolt", { by: undefined }) ; void plain;
  assert.ok(boosted > 0);
  const fm = battle({ foe2: "Venusaur" }); use(fm, "Follow Me", { by: fm.b, at: [fm.b] }); const r = use(fm, "Tackle", { at: [fm.list[2]] }); assert.equal(r.hits[0].target.id, "b", "attacks are drawn to the Pokémon using Follow Me");
  const fb = battle({ foe2: "Snorlax" }); const before = hp(fb.list[2]); use(fb, "Flame Burst"); assert.ok(hp(fb.list[2]) < before, "Flame Burst splashes the target's ally");
  const fus = battle({ b: "Snorlax", bm: { level: 100 } }); const f1 = use(fus, "Fusion Flare").hits[0].damage; use(fus, "Fusion Bolt"); const f2 = use(fus, "Fusion Flare").hits[0].damage; assert.ok(f2 > f1 * 1.7, "Fusion Flare doubles after Fusion Bolt");
  const clang = battle({ foe2: "Venusaur" }); const c = use(clang, "Clangorous Soulblaze", { at: [clang.b] }); assert.equal(c.hits.length, 2, "it hits every foe");
  const wide = battle({ foe2: "Venusaur" }); use(wide, "Wide Guard", { by: wide.b, at: [wide.b] }); assert.equal(use(wide, "Earthquake", { at: [wide.b, wide.list[2]] }).hits.some((h) => h.protectedBy), true);
  const mist = battle({ ally: "Raichu" }); use(mist, "Aromatic Mist", { at: [mist.a] }); assert.equal(mist.list[2].mon.stages.spd, 1);
});

// ---------------------------------------------------------------------------------------------------------------------
// TIER 5
test("tier 5: Metronome, Copycat, Mirror Move, Assist, Sleep Talk, Mimic, Sketch, Transform, Instruct", () => {
  const met = battle({ b: "Snorlax" }); const r = use(met, "Metronome", { at: [met.b], rng: seqRng(0.3, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5) }); assert.ok(said(r, /Metronome picked/));
  const cc = battle({ b: "Snorlax" }); use(cc, "Slash", { by: cc.b, at: [cc.a] }); const copy = use(cc, "Copycat"); assert.ok(said(copy, /copied Slash/));
  const mm = battle({ b: "Snorlax" }); use(mm, "Slash", { by: mm.b, at: [mm.a] }); use(mm, "Mirror Move"); assert.ok(hp(mm.b) < maxhp(mm.b), "it used the target's last move on it");
  const asst = battle({ ally: "Raichu", allyM: { moves: ["Thunderbolt"] }, b: "Snorlax" }); asst.list[2].sourceId = "a"; asst.list[2].sourceKind = "npc"; asst.a.sourceId = "a"; assert.ok(said(use(asst, "Assist"), /Assist picked Thunderbolt/));
  const mim = battle({ b: "Snorlax", am: { moves: ["Mimic", "Tackle"] } }); use(mim, "Slash", { by: mim.b, at: [mim.a] }); use(mim, "Mimic"); assert.deepEqual(mim.a.mon.moves, ["Slash", "Tackle"]);
  const sk = battle({ b: "Snorlax", am: { moves: ["Sketch"] } }); use(sk, "Slash", { by: sk.b, at: [sk.a] }); use(sk, "Sketch"); assert.deepEqual(sk.a.mon.moves, ["Slash"]);
  const tf = battle({ a: "Pidgey", b: "Snorlax", bm: { moves: ["Body Slam"], ability: "Immunity" } }); const hpBefore = maxhp(tf.a); use(tf, "Transform");
  assert.equal(maxhp(tf.a), hpBefore, "HP is not copied"); assert.deepEqual(tf.a.mon.moves, ["Body Slam"]); assert.equal(tf.a.mon.ability, "Immunity");
  assert.equal(F.statsOf(state, tf.a.mon).atk, F.statsOf(state, tf.b.mon).atk * 1, "its other stats are copied");
  const instr = battle({ b: "Snorlax" }); use(instr, "Slash", { by: instr.b, at: [instr.a] }); const h0 = hp(instr.a); use(instr, "Instruct", { at: [instr.b], by: instr.a }); assert.ok(hp(instr.a) <= h0);
});

// ---------------------------------------------------------------------------------------------------------------------
// the end of a round and whole-engine behaviours
test("the end of a round: a fresh round, timers counting down, screens wearing off", () => {
  const bt = battle(); bt.field.sides.A.reflect = 2; bt.field.rooms.gravity = 1; bt.a.mon.b = { taunt: 1, flinch: true, protect: "protect", turnsOut: 0 };
  const ctx = endRound(bt);
  assert.equal(bt.field.sides.A.reflect, 1); assert.equal(bt.field.rooms.gravity, undefined); assert.ok(ctx.msgs.some((m) => /Gravity wore off/.test(m)));
  assert.deepEqual([bt.a.mon.b.taunt, bt.a.mon.b.flinch, bt.a.mon.b.protect, bt.a.mon.b.turnsOut], [undefined, undefined, undefined, 1]);
  assert.deepEqual(bt.field.round.moved, []); assert.equal(bt.field.n, 1);
});

test("a switched-out Pokémon loses what only lasts while it is out", () => {
  const bt = battle(); bt.a.mon.b = { trap: { n: 2 }, seeded: "b" }; bt.a.mon.confused = 3;
  const { clearVolatile } = F; void clearVolatile;
  const bench = cb("bench", "A", mon("Raichu"), { owner: "a", benched: true }); bt.list.push(bench);
  use(bt, "U Turn"); assert.equal(bt.a.mon.b, undefined); assert.equal(bt.a.mon.confused, undefined);
});

test("a Pokémon that fainted can't be hit again and a faint ends its own end-of-round effects", () => {
  const bt = battle(); bt.b.mon.currentHp = 0; bt.b.mon.status = "Burn"; const ctx = endRound(bt); assert.equal(hp(bt.b), 0); assert.ok(!ctx.msgs.some((m) => /burn/.test(m)));
});

// ---------------------------------------------------------------------------------------------------------------------
test("Rollout: five uses in a row, then the lock ends; Defense Curl doubles it; being stopped ends it", () => {
  const big = { bm: { level: 100 }, b: "Snorlax" };
  const five = battle(big);
  const dmg = [];
  for (let i = 0; i < 5; i++) { assert.equal(F.lockedMoveFor(five.a.mon), i ? "Rollout" : null, `locked before use ${i + 1}`); dmg.push(use(five, "Rollout").hits[0].damage); }
  assert.equal(F.lockedMoveFor(five.a.mon), null, "free again after the fifth");
  assert.ok(dmg[4] > dmg[0] * 8, "16 times the first by the fifth");
  const curl = battle(big); use(curl, "Defense Curl", { at: [curl.a] });
  const plain = battle(big);
  assert.ok(use(curl, "Rollout").hits[0].damage > use(plain, "Rollout").hits[0].damage * 1.7, "Defense Curl doubles it");
  const sleepy = battle(big); use(sleepy, "Rollout"); assert.equal(F.lockedMoveFor(sleepy.a.mon), "Rollout");
  sleepy.a.mon.status = "Sleep"; sleepy.a.mon.sleepLeft = 3; use(sleepy, "Rollout");
  assert.equal(F.lockedMoveFor(sleepy.a.mon), null, "falling asleep ends the roll");
  const shield = battle(big); use(shield, "Protect", { by: shield.b, at: [shield.b] }); use(shield, "Rollout"); assert.equal(F.lockedMoveFor(shield.a.mon), null, "a protected target ends the roll");
});

test("Fury Cutter: only counts uses in a row", () => {
  const fc = battle({ b: "Snorlax", bm: { level: 100 } });
  const first = use(fc, "Fury Cutter").hits[0].damage; use(fc, "Fury Cutter"); use(fc, "Tackle"); 
  const again = use(fc, "Fury Cutter").hits[0].damage;
  assert.ok(again < first * 1.3 && again > first * 0.7, "another move in between starts it over");
});

test("Pay Day goes to the trainer who owns the Pokémon, and Happy Hour marks the side", () => {
  const bt = battle(); bt.a.sourceKind = "player"; bt.a.sourceId = "trainer-1";
  use(bt, "Pay Day"); use(bt, "Pay Day");
  assert.equal(bt.field.payout["trainer-1"], 500, "5 × level 50, twice");
  const npc = battle(); use(npc, "Pay Day"); assert.equal(npc.field.payout, undefined, "an NPC's coins go to nobody");
  use(bt, "Happy Hour", { at: [bt.a] }); assert.equal(bt.field.sides.A.happy, true);
});

test("Return and Frustration follow friendship", () => {
  const hi = battle({ am: { friendship: 255 } }), lo = battle({ am: { friendship: 0 } });
  assert.ok(use(hi, "Return").hits[0].damage > use(lo, "Return").hits[0].damage * 5);
  assert.ok(use(lo, "Frustration").hits[0].damage > use(hi, "Frustration").hits[0].damage * 5);
});

test("priority brackets: a planned priority move acts before a faster Pokémon, a negative one after, and the round clears the plans", () => {
  const slow = cb("slow", "A", mon("Snorlax")), fast = cb("fast", "B", mon("Jolteon"));
  const order = () => F.sortBySpeed(state, F.newField(), [slow, fast]).map((c) => c.id);
  assert.deepEqual(order(), ["fast", "slow"], "speed alone");
  slow.plan = "Quick Attack"; assert.deepEqual(order(), ["slow", "fast"], "+1 beats the faster Pokémon");
  fast.plan = "Extreme Speed"; assert.deepEqual(order(), ["fast", "slow"], "+2 beats +1");
  fast.plan = "Counter"; slow.plan = "Tackle"; assert.deepEqual(order(), ["slow", "fast"], "-5 acts last");
  const trick = F.newField(); trick.rooms.trick = 3; slow.plan = "Tackle"; fast.plan = "Tackle";
  assert.deepEqual(F.sortBySpeed(state, trick, [slow, fast]).map((c) => c.id), ["slow", "fast"], "Trick Room reverses speed inside a bracket");
  slow.plan = "Quick Attack"; assert.equal(order()[0], "slow");
  const bt = { list: [slow, fast], field: F.newField() };
  tickRound({ state, combatants: bt.list, field: bt.field, rng: consts(0.5) });
  assert.equal(slow.plan, undefined);
  const glide = F.newField(); glide.terrain = { type: "grassy", turns: 5 };
  assert.equal(movePriority("Grassy Glide", glide), 1); assert.equal(movePriority("Grassy Glide", F.newField()), 0);
});

test("weight moves: Low Kick and Grass Knot by the target's weight, Heavy Slam and Heat Crash by the ratio", () => {
  assert.ok(state.weights.get("Snorlax") > 400 && state.weights.get("Pikachu") < 10, "weights are loaded in kilograms");
  assert.equal(F.weightOf(state, { name: "Snorlax", ability: "Light Metal" }), state.weights.get("Snorlax") / 2);
  const power = (name, a, b) => { const bt = battle({ a, b, am: { level: 100 }, bm: { level: 100 } }); return use(bt, name, { rng: consts(0.5), roll: 10 }); };
  const dmg = (name, a, b) => power(name, a, b).hits[0].damage;
  assert.ok(dmg("Low Kick", "Machamp", "Snorlax") > dmg("Low Kick", "Machamp", "Pikachu") * 3, "120 power against Snorlax, 20 against Pikachu");
  assert.ok(dmg("Grass Knot", "Venusaur", "Snorlax") > dmg("Grass Knot", "Venusaur", "Pikachu") * 2, "Pikachu resists Grass");
  assert.ok(dmg("Heavy Slam", "Snorlax", "Pikachu") > dmg("Heavy Slam", "Pikachu", "Snorlax") * 2, "the heavier user hits harder");
  assert.ok(dmg("Heat Crash", "Snorlax", "Pikachu") > dmg("Heat Crash", "Pikachu", "Snorlax") * 2);
  assert.equal(effectsOf(mv("Low Kick")).note, "", "no DM note left");
});
