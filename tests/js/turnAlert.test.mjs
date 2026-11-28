// js/ui/turnOf.js: whose turn it is in a published fight, for the turn alerts (js/ui/turnAlert.js).
import test from "node:test";
import assert from "node:assert/strict";
import { turnOf } from "../../js/ui/turnOf.js";

const dnd = (over = {}) => ({
  phase: "live", round: 2, currentIndex: 1,
  combatants: [
    { id: "m1", kind: "monster", name: "Ankheg" },
    { id: "p1", kind: "pc", name: "Brakka", owner: "me", pcId: "char-1" },
    { id: "p2", kind: "pc", name: "Isla", owner: "someone-else" },
  ],
  ...over,
});

test("no fight, or a fight still being set up, is nobody's turn", () => {
  assert.equal(turnOf(null, "me"), null);
  assert.equal(turnOf({ combatants: [] }, "me"), null);
  assert.equal(turnOf(dnd({ phase: "draft" }), "me"), null);
  assert.equal(turnOf({ phase: "setup", combatants: [{ id: "a", sourceId: "me", mon: { name: "Ember" } }] }, "me"), null);
});

test("a D&D turn is mine when the current pc is owned by me or is my active character", () => {
  const t = turnOf(dnd(), "me");
  assert.deepEqual(t, { key: "2:p1", round: 2, name: "Brakka", mine: true });
  assert.equal(turnOf(dnd(), "not-me").mine, false);
  assert.equal(turnOf(dnd(), "not-me", "char-1").mine, true);
  assert.equal(turnOf(dnd({ currentIndex: 0 }), "me").mine, false);   // the monster's turn
});

test("a Pokémon turn follows turnId and the trainer's sourceId, and names the Pokémon", () => {
  const ft = { phase: "live", round: 3, currentIndex: 0, turnId: "b", combatants: [
    { id: "a", sourceId: "rival", mon: { name: "Gible" } },
    { id: "b", sourceId: "me", mon: { name: "Monferno", nickname: "Ember" } },
  ] };
  assert.deepEqual(turnOf(ft, "me"), { key: "3:b", round: 3, name: "Ember", mine: true });
  assert.equal(turnOf({ ...ft, turnId: "a" }, "me").mine, false);
});

test("the key changes with the round and the combatant, so each turn alerts once", () => {
  const a = turnOf(dnd(), "me").key, b = turnOf(dnd({ round: 3 }), "me").key, c = turnOf(dnd({ currentIndex: 2 }), "me").key;
  assert.notEqual(a, b); assert.notEqual(a, c);
});
