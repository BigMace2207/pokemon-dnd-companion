import test from "node:test";
import assert from "node:assert/strict";
import { gendersFor, rollGender, ensureGender, validGender } from "../../js/pokemon/gender.js";
import { friendshipOf, changeFriendship, friendshipForLevels, friendshipForTrade, friendshipAfterBattle, friendshipLabel } from "../../js/pokemon/friendship.js";

test("gender: genderless, single-gender and ordinary species", () => {
  assert.deepEqual(gendersFor("Magnemite"), [""]);
  assert.deepEqual(gendersFor("Chansey"), ["F"]);
  assert.deepEqual(gendersFor("Hitmonlee"), ["M"]);
  assert.deepEqual(gendersFor("Pikachu"), ["M", "F"]);
  assert.equal(rollGender("Magnemite"), "");
  assert.equal(rollGender("Chansey"), "F");
  assert.equal(rollGender("Pikachu", () => 0.1), "M");
  assert.equal(rollGender("Pikachu", () => 0.9), "F");
  assert.equal(rollGender("Charizard", () => 0.8), "M", "7 in 8 male");
  const seen = new Set(Array.from({ length: 60 }, () => rollGender("Eevee")));
  assert.ok(seen.has("M") && seen.has("F") && seen.size === 2);
  assert.ok(validGender("Pikachu", "F") && !validGender("Chansey", "M") && validGender("Magnemite", ""));
});

test("gender: a Pokémon with none recorded gets one, a chosen one is kept", () => {
  const a = { name: "Pikachu" }; assert.equal(ensureGender(a), true); assert.ok(["M", "F"].includes(a.gender));
  const b = { name: "Pikachu", gender: "F" }; assert.equal(ensureGender(b), false); assert.equal(b.gender, "F");
  const c = { name: "Ditto" }; ensureGender(c); assert.equal(c.gender, "");
  assert.equal(ensureGender({ name: "" }), false, "no species yet");
});

test("friendship: starts at 70, rises with levels, falls when traded, stays in 0..255", () => {
  const m = { name: "Pikachu" };
  assert.equal(friendshipOf(m), 70);
  assert.equal(friendshipForLevels(m, 5, 6), 3); assert.equal(m.friendship, 73);
  assert.equal(friendshipForLevels(m, 5, 30), 15, "five levels' worth at most");
  assert.equal(friendshipForLevels(m, 7, 7), 0);
  assert.equal(friendshipForTrade(m), -10); assert.equal(m.friendship, 78);
  changeFriendship(m, 999); assert.equal(m.friendship, 255);
  changeFriendship(m, -999); assert.equal(m.friendship, 0);
  assert.ok(friendshipLabel(255) !== friendshipLabel(0));
});

test("friendship: fighting raises it; five battles in the box in a row lowers it, and fighting resets the count", () => {
  const save = { party: [{ id: "p1", name: "Pikachu" }, { id: "p2", name: "Eevee" }], pc: [{ id: "x1", name: "Mew" }, { id: "x2", name: "Ditto", boxBattles: 0 }] };
  let lines = friendshipAfterBattle(save, ["p1"]);
  assert.equal(save.party[0].friendship, 71); assert.equal(save.party[1].friendship, undefined, "benched in the party: no change");
  assert.equal(lines.length, 1);
  for (let i = 0; i < 3; i++) friendshipAfterBattle(save, ["p1"]);
  assert.equal(save.pc[0].boxBattles, 4); assert.equal(friendshipOf(save.pc[0]), 70, "four battles: nothing yet");
  lines = friendshipAfterBattle(save, ["p1"]);
  assert.equal(save.pc[0].boxBattles, 5); assert.equal(friendshipOf(save.pc[0]), 68, "the fifth costs 2");
  assert.ok(lines.some((l) => /misses you/.test(l)));
  friendshipAfterBattle(save, ["p1"]); assert.equal(friendshipOf(save.pc[0]), 66);
  friendshipAfterBattle(save, ["x1"]);
  assert.equal(save.pc[0].boxBattles, 0, "it fought, so the count starts over"); assert.equal(friendshipOf(save.pc[0]), 67);
  friendshipAfterBattle(save, []);
  assert.equal(save.pc[0].boxBattles, 1);
  save.party.push(save.pc.shift());   // taken out of the box: the count clears at the next battle
  friendshipAfterBattle(save, []); assert.equal(save.party[2].boxBattles, 0);
});
