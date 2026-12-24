import * as THREE from "three";

/** The same "random" numbers every visit, so the composition is a composition. */
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

type Spot = [x: number, y: number, z: number, scale: number, turn: number, tilt?: number];

/** Scatters the plants of nature.glb. The water is left clear where the float lands and where the fish jumps. three.js axes: x right, y up, z towards the visitor; the hut fills x -3..3, z -4.4..2.2, the jetty runs to z 4.6. */
export function plant(kit: THREE.Object3D, mats: Record<string, THREE.Material>, dense: number): THREE.Group {
  const out = new THREE.Group(), R = rng(20), around = (a: number, b: number) => a + (b - a) * R();
  const banks = kit.getObjectByName("Banks") as THREE.Mesh;
  banks.material = mats.Ground; banks.receiveShadow = true; banks.updateMatrixWorld(true); out.add(banks);
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3();
  const ground = (x: number, z: number) => { ray.set(from.set(x, 9, z), down); const h = ray.intersectObject(banks, false)[0]; return h ? h.point.y : -.6; };

  const scatter = (name: string, spots: Spot[], shadows: boolean) => {
    if (!spots.length) return;
    const src = kit.getObjectByName(name)!, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    src.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      const inst = new THREE.InstancedMesh(mesh.geometry, mats[(mesh.material as THREE.Material).name] ?? mesh.material, spots.length);
      spots.forEach(([x, y, z, k, turn, tilt = 0], i) => inst.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromEuler(e.set(tilt, turn, tilt * .6)), s.setScalar(k))));
      inst.castShadow = shadows; inst.receiveShadow = true; inst.computeBoundingSphere(); out.add(inst);
    });
  };

  // big trees placed by hand: a dark pair framing the view, others stepping back into the fog
  const hand: [string, number, number, number, number][] = [
    ["TreeC", -7.4, 4.2, 1.0, .4], ["TreeA", 8.2, 3.0, 1.05, 2.1], ["TreeB", -5.6, -4.8, .95, 1.2], ["TreeA", 5.6, -6.6, 1.1, 4.0], ["TreeC", -10.8, -2.2, 1.1, 3.0], ["TreeB", 11.4, -2.6, 1.1, .3],
    ["TreeC", 1.6, -11.4, 1.15, 5.2], ["TreeB", -3.6, -9.4, 1.05, 2.6], ["TreeA", -12.6, 6.8, 1.0, .9], ["TreeC", 13.6, 6.4, 1.05, 1.7],
  ];
  const trees: Record<string, Spot[]> = { TreeA: [], TreeB: [], TreeC: [], TreeFar: [] };
  for (const [n, x, z, k, t] of hand) trees[n].push([x, Math.max(0, ground(x, z)) - .06, z, k, t]);
  for (let i = 0; i < 74; i++) {
    const a = around(0, Math.PI * 2), r = 13.5 + Math.sqrt(R()) * 17, x = Math.sin(a) * r, z = -2 - Math.cos(a) * r;
    if (Math.abs(x) < 7 && z > 5) continue;   // keep the visitor's line of sight clear
    trees.TreeFar.push([x, Math.max(0, ground(x, z)) - .1, z, around(.8, 1.35), around(0, 6.28), around(-.04, .04)]);
  }
  for (const n in trees) scatter(n, trees[n], n !== "TreeFar");

  // reeds stay off the jetty and out of the hut's floor
  const reeds: Spot[][] = [[], []], clump = (x: number, z: number, n: number, w: number) => {
    for (let i = 0; i < n * dense; i++) { const a = around(0, 6.28), r = Math.sqrt(R()) * w, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r * .7; if ((Math.abs(X) < 1.1 && Z > 1) || (Math.abs(X) < 3.05 && Z > -4.7 && Z < 2.4)) continue; reeds[R() < .4 ? 1 : 0].push([X, Math.max(-.05, ground(X, Z)), Z, around(.75, 1.25), around(0, 6.28), around(-.08, .08)]); }
  };
  clump(-4.3, 1.4, 13, 1.0); clump(4.5, .6, 12, 1.0); clump(-3.5, -3.6, 9, 1.1); clump(3.9, -4, 9, 1.2); clump(-6.6, 5.6, 14, 1.3); clump(7.2, 4.9, 14, 1.3); clump(-9.5, 1, 14, 2.2); clump(10, .4, 14, 2.2); clump(-3.4, 7.8, 5, .7); clump(4.2, 8.4, 5, .7);
  for (let i = 0; i < 110 * dense; i++) { const a = around(0, 6.28), r = around(10, 17), x = Math.sin(a) * r, z = -2 - Math.cos(a) * r, y = ground(x, z); if (y > -.25 && y < .5 && !(Math.abs(x) < 6 && z > 7)) reeds[R() < .35 ? 1 : 0].push([x, y, z, around(.7, 1.3), around(0, 6.28), around(-.1, .1)]); }
  scatter("ReedsA", reeds[0], false); scatter("ReedsB", reeds[1], false);

  const pads: Spot[][] = [[], []], taken: [number, number, number][] = [];
  const beds: [number, number, number, number][] = [[-3.4, 5.8, 2.3, 44], [3.5, 6.0, 2.4, 44], [-6.2, 1.8, 1.9, 22], [6.4, 2.0, 2, 22], [-1.7, 9.2, 1.6, 15], [2.9, 9.8, 1.7, 15], [-5, -2.5, 1.5, 12], [5.2, -2.5, 1.5, 12]];
  for (const [bx, bz, w, n] of beds) for (let i = 0; i < n * dense; i++) {
    const a = around(0, 6.28), r = Math.sqrt(R()) * w, x = bx + Math.cos(a) * r * 1.2, z = bz + Math.sin(a) * r, k = around(.15, .42);
    if ((Math.abs(x) < 1.0 && z < 4.9) || (Math.abs(x) < 3.4 && z < 2.6) || (x > .8 && x < 2.8 && z < 5.4) || Math.hypot(x + 1.8, z - 6) < .52 + k || (Math.abs(x - .35) < .75 + k && Math.abs(z - 5.7) < .26 + k) || taken.some(([X, Z, K]) => Math.hypot(X - x, Z - z) < (K + k) * .86)) continue;
    taken.push([x, z, k]); pads[R() < .5 ? 0 : 1].push([x, .004 + R() * .008, z, k, around(0, 6.28)]);
  }
  scatter("LilyA", pads[0], false); scatter("LilyB", pads[1], false);

  const knees: Spot[] = [];
  for (const [, x, z] of hand) for (let i = 0; i < 7; i++) { const a = around(0, 6.28), r = around(1.3, 2.5), X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (Math.abs(X) > 3.6 || Z < -5) knees.push([X, Math.max(-.02, ground(X, Z)), Z, around(.6, 1.7), a]); }
  scatter("Knee", knees, true);
  return out;
}
