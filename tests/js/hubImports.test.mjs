// js/views/hub.js runs in the browser only, so a name it imports from a DOM-free module that the module doesn't export
// would only show up as a crash in the middle of a drag. This checks those imports against the real exports.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const HUB = readFileSync(new URL("../../js/views/hub.js", import.meta.url), "utf8");

for (const mod of ["../hubKits/paper.js"]) {
  test(`hub.js only imports names that ${mod} exports`, async () => {
    const end = HUB.indexOf(`} from "${mod}"`);
    const m = end > 0 ? [null, HUB.slice(HUB.lastIndexOf("import {", end) + "import {".length, end)] : null;
    assert.ok(m, "the import is there");
    const names = m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean);
    const exported = await import(new URL(`../../js/views/${mod}`, import.meta.url));
    const missing = names.filter((n) => !(n in exported));
    assert.deepEqual(missing, [], `not exported: ${missing.join(", ")}`);
  });
}
