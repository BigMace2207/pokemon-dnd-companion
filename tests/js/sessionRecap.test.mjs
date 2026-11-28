// js/hub/sessionRecap.js: the Session recap widget's summary.
import test from "node:test";
import assert from "node:assert/strict";
import { buildRecap } from "../../js/hub/sessionRecap.js";

const H = 3600;
test("an empty log has no recap", () => {
  assert.equal(buildRecap([]), null);
  assert.equal(buildRecap(null), null);
});

test("the session is the latest run of entries without a three-hour gap", () => {
  const log = [
    { fromName: "Old", text: "last week's fight was won", ts: 1000 },
    { fromName: "Rowan", text: "Ember uses Flame Wheel", ts: 1000 + 30 * H },
    { fromName: "Isla", text: "Gible fainted!", ts: 1000 + 31 * H },
    { fromName: "Rowan", text: "Caught a Gible", ts: 1000 + 32 * H },
  ];
  const r = buildRecap(log, 1000 + 33 * H);
  assert.equal(r.count, 3);
  assert.deepEqual(r.players, ["Rowan", "Isla"]);
  assert.equal(r.highlights.length, 2);   // the faint and the catch, not the move
  assert.equal(r.recent, true);
  assert.match(r.text, /Gible fainted/);
  assert.doesNotMatch(r.text, /last week/);
  assert.match(r.text, /Rowan and Isla/);
});

test("without big moments it retells the last few entries, and old sessions are not 'recent'", () => {
  const log = [{ fromName: "A", text: "rolls 12", ts: 10 }, { fromName: "B", text: "rolls 7", ts: 20 }];
  const r = buildRecap(log, 10 * 86400);
  assert.equal(r.highlights.length, 0);
  assert.equal(r.shown.length, 2);
  assert.equal(r.recent, false);
  assert.match(r.text, /The last of it/);
});

test("a line that already starts with the speaker's name doesn't repeat it", () => {
  const r = buildRecap([{ fromName: "Rowan Hale", text: "Rowan Hale: Ember fainted", ts: 5 }], 10);
  assert.equal(r.shown[0].text, "Ember fainted");
  assert.match(r.text, /• Rowan Hale: Ember fainted/);
});
