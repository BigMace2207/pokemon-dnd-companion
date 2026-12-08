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
const raw = (name) => JSON.parse(fs.readFileSync(dataDir + name, "utf8"));

test("moves that are only a name (stubs with no description) are not on the site", async () => {
  const state = await loadData();
  const all = raw("moves.json");
  const stubs = all.filter((m) => m.stub && !String(m.effect || "").trim());
  assert.ok(stubs.length > 50, "there are name-only moves in the data to hide");
  assert.equal(state.moves.length, all.length - stubs.length);
  assert.equal(state.moves.filter((m) => m.stub).length, 0, "no stub is left in the list");
  for (const s of stubs) assert.equal(state.moveByName.has(s.name), false, `${s.name} is hidden`);
  // every move that stays has a type, a category and a description
  for (const m of state.moves) assert.ok(m.type && m.category && String(m.effect || "").trim(), `${m.name} is complete`);
});

test("the movesets still point at the right moves after the list shrinks", async () => {
  const state = await loadData();
  const all = raw("moves.json");
  const rows = raw("movesets.json");
  let kept = 0;
  for (const [dex, oldIdx] of rows) {
    const old = all[oldIdx];
    const learners = state.movesetsByDex.get(dex) || [];
    if (old.stub) continue;
    kept++;
    assert.ok(learners.some((l) => state.moves[l.moveIdx].name === old.name), `${dex} still learns ${old.name}`);
  }
  assert.ok(kept > 1000);
  // and nothing points at a missing move
  for (const [, list] of state.movesetsByDex) for (const l of list) assert.ok(state.moves[l.moveIdx], "every moveset entry has a move");
  const stubIdx = new Set(all.map((m, i) => (m.stub ? i : -1)).filter((i) => i >= 0));
  assert.ok(rows.some((r) => stubIdx.has(r[1])), "(the data does list stub moves on some Pokémon: they simply don't show)");
  assert.equal([...state.movesetsByDex.values()].flat().length, rows.filter((r) => !all[r[1]].stub).length);
});
