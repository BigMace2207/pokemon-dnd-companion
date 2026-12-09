import test from "node:test";
import assert from "node:assert/strict";
import { randomTargetPool, pickRandomTarget } from "../../js/pokemon/randomTarget.js";

const c = (id, side, o = {}) => ({ id, side, benched: false, hp: 10, ...o });
const dead = (x) => x.hp === 0;

test("random target: only opponents that are out and still standing", () => {
  const me = c("me", "A"), ally = c("ally", "A"), a = c("a", "B"), b = c("b", "B"), down = c("down", "B", { hp: 0 }), bench = c("bench", "B", { benched: true });
  const pool = randomTargetPool([me, ally, a, b, down, bench], me, dead);
  assert.deepEqual(pool.map((x) => x.id), ["a", "b"]);
  assert.equal(pickRandomTarget([me, ally, a, b], me, dead, () => 0).id, "a");
  assert.equal(pickRandomTarget([me, ally, a, b], me, dead, () => 0.99).id, "b");
  assert.equal(pickRandomTarget([me, ally, a, b], me, dead, () => 1).id, "b", "never runs off the end");
  assert.equal(pickRandomTarget([me, ally, down], me, dead), null, "nobody left to pick");
  const seen = new Set(Array.from({ length: 40 }, () => pickRandomTarget([me, a, b], me, dead).id));
  assert.equal(seen.size, 2, "both come up");
});

test("random target: works from side B too", () => {
  const me = c("me", "B"), foe = c("foe", "A"), mate = c("mate", "B");
  assert.deepEqual(randomTargetPool([me, foe, mate], me, dead).map((x) => x.id), ["foe"]);
});
