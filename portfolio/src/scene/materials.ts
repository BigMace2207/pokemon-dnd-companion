import * as THREE from "three";

/* Turns the plain materials in the .glb files into finished ones, by material name. The polish effects that live in materials are here:
   normal maps, roughness maps, baked ambient occlusion and lamplight, noise-driven moss and wet patches, and subsurface scattering.
   Each has a uniform in FX so `?fx=-moss,-sss` can switch it off for a before/after check. */
export const FX = {
  normal: { value: 1 }, rough: { value: 1 }, ao: { value: 1 }, moss: { value: 1 }, sss: { value: 1 }, time: { value: 0 }, wind: { value: 1 },
};
const LIGHT_SCALE = 6;   // must match SCALE in models/encode_bake.py

export const NOISE = /* glsl */ `
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return vnoise(p)*.53 + vnoise(p*2.1+7.)*.27 + vnoise(p*4.3+3.)*.14 + vnoise(p*8.9)*.06; }`;

/** One dropped file shouldn't cost the visitor the whole scene: try three times. */
export async function again<T>(get: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) try { return await get(); } catch (e) { if (i === 2) throw e; await new Promise((r) => setTimeout(r, 400 * (i + 1))); }
}

/** A file from models/, fetched zipped and unzipped by the browser. */
export async function unzip(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url); if (!r.ok || !r.body) throw new Error(`${url}: ${r.status}`);
  return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

/** Puts a model back together: every number was stored as the difference from the one before it (models/pack_glb.py says how). Gives a plain GLB. */
export function unpack(file: ArrayBuffer): ArrayBuffer {
  const n = new DataView(file).getUint32(0, true), { pack, ...g } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, n))) as { pack: [number, number, number, number, number][] }, src = new Uint8Array(file, 4 + n);
  const text = new TextEncoder().encode(JSON.stringify(g)), pad = (v: number) => (v + 3) & ~3, head = pad(text.length), body = pack.reduce((s, [b, w, c]) => s + pad(b * w * c), 0), out = new ArrayBuffer(28 + head + body), d = new DataView(out);
  [0x46546c67, 2, out.byteLength, head, 0x4e4f534a].forEach((v, i) => d.setUint32(i * 4, v, true)); new Uint8Array(out, 20, head).fill(32).set(text); d.setUint32(20 + head, body, true); d.setUint32(24 + head, 0x004e4942, true);
  let at = 0, to = 28 + head;
  for (const [b, w, c, unit, keep] of pack) {
    const all = w * c, put = unit ? new Float32Array(out, to, all) : b === 1 ? new Int8Array(out, to, all) : b === 2 ? new Int16Array(out, to, all) : new Int32Array(out, to, all), scale = unit ? 1 / unit : 1;
    for (let k = 0, i = 0; k < w; k++) { let v = 0; for (let r = 0; r < c; r++, i++) { let z = 0; for (let p = 0; p < keep; p++) z |= src[at + p * all + i] << (8 * p); v = (v + ((z >>> 1) ^ -(z & 1))) | 0; put[r * w + k] = v * scale; } }
    at += all * keep; to += pad(b * all);
  }
  return out;
}

export type Textures = Record<string, THREE.Texture>;
type Picture = [name: string, srgb: boolean, tile: boolean, half?: boolean];   // name, holds colour, repeats, has a half-size copy (name_s) for phones
const PICTURES: Picture[] = [
  ...["wood", "bark", "ground", "plank", "cloth"].flatMap((n): Picture[] => [[n, true, true, true], [`${n}_n`, false, true, true], ...(n === "cloth" ? [] : [[`${n}_r`, false, true, true] as Picture])]), ["wear", false, true, true],
  ...["canvas", "leaf", "moss", "sheet", "cv"].map((n): Picture => [n, true, false]), ["light", true, false, true], ["ao", false, false, true],
];
/** Only seen from inside, so these arrive after the hut is on screen. */
const INSIDE: Picture[] = [["quilt", true, true], ...["rug", "pages", "cards", "cover", "map"].map((n): Picture => [n, true, false]), ["cover_n", false, false], ["cover_r", false, false]];
export const TEXTURE_COUNT = PICTURES.length;
/** `later` fetches the pictures for the inside and puts each one in place. Until then they are one flat colour. */
export async function loadTextures(base: string, aniso: number, half: boolean, onOne: () => void): Promise<{ tex: Textures; later: () => Promise<void> }> {
  const L = new THREE.TextureLoader(), out: Textures = {}, fetch_ = (n: string, has?: boolean) => again(() => L.loadAsync(`${base}${n}${has && half ? "_s" : ""}.webp`));
  const set = (t: THREE.Texture, [n, srgb, tile]: Picture) => { t.flipY = false; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping; out[n] = t; };
  for (const p of INSIDE) { const c = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }), g = c.getContext("2d")!; g.fillStyle = p[0].endsWith("_n") ? "#8080ff" : p[1] ? "#4a3526" : "#b0b0b0"; g.fillRect(0, 0, 1, 1); const t = new THREE.Texture(c); set(t, p); t.needsUpdate = true; }
  await Promise.all(PICTURES.map(async (p) => { set(await fetch_(p[0], p[3]), p); onOne(); }));
  out.light.channel = out.ao.channel = 1;
  return { tex: out, later: async () => { await Promise.all(INSIDE.map(async ([n]) => { const t = await fetch_(n), to = out[n]; to.dispose(); to.source = t.source; to.needsUpdate = true; })); } };
}

type Opts = { moss?: number; wet?: number; sss?: [number, string]; sway?: "leaf" | "moss" | "reed"; baked?: boolean; mottle?: boolean; tint?: number; grime?: number };

/** Adds the shared effects to a standard material. */
function patch(m: THREE.MeshStandardMaterial, o: Opts) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNormal: FX.normal, uRough: FX.rough, uAO: FX.ao, uMoss: FX.moss, uSSS: FX.sss, uTime: FX.time, uWind: FX.wind,
      uSSSColor: { value: new THREE.Color(o.sss?.[1] ?? "#fff") } });
    const sway = o.sway === "reed" ? "float k = max(position.y, 0.); transformed.xz += vec2(sin(uTime*1.1 + wp0.x*1.7 + wp0.z), cos(uTime*.8 + wp0.z*1.3)) * k*k*.035*uWind;"
      : o.sway ? `float k = ${o.sway === "moss" ? "uv.y" : "1.-uv.y"}; transformed.xz += vec2(sin(uTime*.7 + wp0.x*.9 + wp0.y), cos(uTime*.55 + wp0.z*.8)) * k * ${o.sway === "moss" ? ".11" : ".05"} * uWind;` : "";
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform float uTime, uWind; ${o.tint ? "attribute vec2 uv2; varying vec2 vTint;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        ${o.tint ? "vTint = uv2;" : ""}
        mat4 iM3 = modelMatrix;
        #ifdef USE_INSTANCING
          iM3 = modelMatrix * instanceMatrix;
        #endif
        vec3 wp0 = (iM3 * vec4(position, 1.)).xyz; ${sway}
        vWP = (iM3 * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(iM3) * normal);`);
    let f = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vWP; varying vec3 vWN; uniform float uNormal, uRough, uAO, uMoss, uSSS; uniform vec3 uSSSColor; float gMoss = 0., gPud = 0.; ${o.tint ? "varying vec2 vTint;" : ""}\n${NOISE}`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        ${o.tint ? `diffuseColor.rgb *= (1. + vTint.x * ${o.tint.toFixed(2)}) * mix(vec3(1.), vTint.y > 0. ? vec3(1.10, .96, .82) : vec3(.92, 1., 1.06), abs(vTint.y) * .8);   // no two boards from the same tree` : ""}
        ${o.moss ? `{ float n = fbm(vWP * 1.6) * .75 + fbm(vWP * 7.) * .25;
          float up = smoothstep(-.1, .9, vWN.y), low = 1. - smoothstep(.0, 1.1, vWP.y);
          gMoss = smoothstep(.62, .80, n * .72 + (up * .34 + low * .3) * ${o.moss.toFixed(2)}) * uMoss;
          vec3 mc = mix(vec3(.018,.030,.008), vec3(.085,.115,.030), fbm(vWP * 26.)); diffuseColor.rgb = mix(diffuseColor.rgb, mc, gMoss * .92); }` : ""}
        ${o.mottle ? `{ float n = fbm(vWP * 5.) * .7 + fbm(vWP * 23.) * .3; diffuseColor.rgb = mix(diffuseColor.rgb * .38, mix(diffuseColor.rgb, vec3(.13,.10,.03), smoothstep(.55, .75, fbm(vWP * 2.3 + 4.)) * .7) * 1.35, smoothstep(.3, .68, n)); }` : ""}
        ${o.wet ? `diffuseColor.rgb *= mix(1., .42, (1. - smoothstep(.02, .34 + .1 * fbm(vWP * 5.), vWP.y)));` : ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        ${o.grime ? `diffuseColor.rgb *= mix(1., .42 + .8 * texelRoughness.g, ${o.grime.toFixed(2)}); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.62, .47, .30), smoothstep(.35, .72, fbm(vWP * 9.)) * ${o.grime.toFixed(2)});   // handled for years, wiped now and then` : ""}
        roughnessFactor = mix(.7, roughnessFactor, uRough); roughnessFactor = mix(roughnessFactor, .98, gMoss);
        ${o.wet ? `{ float pud = smoothstep(.52, .66, fbm(vec3(vWP.xz * 1.15, 3.))) * smoothstep(.75, .95, vWN.y) * uRough;
          float line = 1. - smoothstep(.02, .4, vWP.y); gPud = pud * (1. - gMoss); roughnessFactor = mix(roughnessFactor, .13, max(pud * ${o.wet.toFixed(2)}, line * .7) * (1. - gMoss)); diffuseColor.rgb *= 1. - .45 * pud * ${o.wet.toFixed(2)}; }` : ""}`)
      .replace("#include <normal_fragment_maps>", `vec3 nGeom = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(nGeom, normal, uNormal * (1. - gPud * .9)));   // standing water is flat`);
    // three's own chunk, with the noise value of the occlusion map made switchable
    f = f.replace("#include <aomap_fragment>", THREE.ShaderChunk.aomap_fragment.replace(/float ambientOcclusion = ([^;]+);/, "float ambientOcclusion = mix(1., $1, uAO);") + (o.baked ? `
        #ifdef USE_AOMAP
          reflectedLight.directDiffuse *= mix(1., ambientOcclusion, .45 * uAO);
        #endif` : ""));
    if (o.baked) {
      // the lanterns' diffuse light is already in the light map: keep only their glints on the wood
      const c = THREE.ShaderChunk.lights_fragment_begin, at = c.indexOf("#if ( NUM_SPOT_LIGHTS > 0 )");
      f = f.replace("#include <lights_fragment_begin>", `${c.slice(0, at)}\nreflectedLight.directDiffuse = vec3(0.);\n${c.slice(at)}`)
      // baked light is flat, so lean it by the normal map: grain facing the nearest lamps catches more of it, grain facing away less
        .replace("#include <lights_fragment_maps>", `float relief = 1.;
        #if NUM_POINT_LIGHTS > 0
          { vec3 L = vec3(0.); for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 d = pointLights[i].position - geometryPosition; float r2 = max(dot(d, d), .02); L += d / sqrt(r2) * dot(pointLights[i].color, vec3(.33)) / r2; }
            L = normalize(L); relief = clamp(1. + (dot(normal, L) - dot(nGeom, L)) / max(dot(nGeom, L), .3), .35, 1.9); }
        #endif
        ${THREE.ShaderChunk.lights_fragment_maps.replace("lightMapTexel.rgb * lightMapIntensity", "lightMapTexel.rgb * lightMapIntensity * relief")}`);
    }
    if (o.sss) {
      // light entering the far side of something thin and coming out towards us
      f = f.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        { vec3 Ls; float b;
          #if NUM_DIR_LIGHTS > 0
            Ls = directionalLights[0].direction; b = pow(saturate(dot(geometryViewDir, -normalize(Ls + geometryNormal * .35))), 3.) * 1.6 + .5 * saturate(dot(-geometryNormal, Ls));
            reflectedLight.directDiffuse += b * directionalLights[0].color * uSSSColor * diffuseColor.rgb * ${o.sss[0].toFixed(2)} * uSSS;
          #endif
          #if NUM_POINT_LIGHTS > 0
            for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 d = pointLights[i].position - geometryPosition; float r = length(d); Ls = d / r;
              b = (pow(saturate(dot(geometryViewDir, -normalize(Ls + geometryNormal * .35))), 3.) + .6 * saturate(dot(-geometryNormal, Ls))) / max(r * r, .05);
              reflectedLight.directDiffuse += b * pointLights[i].color * uSSSColor * diffuseColor.rgb * ${o.sss[0].toFixed(2)} * .32 * uSSS; }
          #endif
        }`);
    }
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => JSON.stringify(o);
  return m;
}

const tiled = (t: THREE.Texture, r: number) => { const c = t.clone(); c.repeat.set(r, r); return c; };

export function makeMaterials(t: Textures): Record<string, THREE.Material> {
  const std = (p: THREE.MeshStandardMaterialParameters, o: Opts = {}) => patch(new THREE.MeshStandardMaterial(p), o);
  const wood = (color: string, rep: number, n: number, o: Opts, extra: THREE.MeshStandardMaterialParameters = {}, lamp = 3) => std({
    color, map: tiled(t.wood, rep), normalMap: tiled(t.wood_n, rep), roughnessMap: tiled(t.wood_r, rep), normalScale: new THREE.Vector2(n, n), roughness: 1, envMapIntensity: .5,
    ...(o.baked ? { aoMap: t.ao, lightMap: t.light, lightMapIntensity: LIGHT_SCALE * Math.PI * lamp } : {}), ...extra }, o);
  const lit = (lamp: number) => ({ aoMap: t.ao, lightMap: t.light, lightMapIntensity: LIGHT_SCALE * Math.PI * lamp });
  const plank = (color: string, rep: number, n: number, o: Opts, extra: THREE.MeshStandardMaterialParameters = {}, lamp = 3) => std({
    color, map: tiled(t.plank, rep), normalMap: tiled(t.plank_n, rep), roughnessMap: tiled(t.plank_r, rep), normalScale: new THREE.Vector2(n, n), roughness: 1, envMapIntensity: .7, ...(o.baked ? lit(lamp) : {}), ...extra }, o);
  const cloth = (color: string, rep: number, o: Opts = {}, map: THREE.Texture = tiled(t.cloth, rep), lamp = 4) => std({ color, map, normalMap: tiled(t.cloth_n, rep), normalScale: new THREE.Vector2(.9, .9), roughness: .96, side: THREE.DoubleSide, envMapIntensity: .3, ...(o.baked ? lit(lamp) : {}) }, o);
  const worn = (color: string, roughness: number, metalness = 0, env = 1, grime = .6) => std({ color, roughness: Math.min(1, roughness * 1.6), roughnessMap: tiled(t.wear, 2.5), metalness, envMapIntensity: env }, { grime });
  const glass = (color: string, opacity: number) => new THREE.MeshStandardMaterial({ color, roughness: .06, metalness: 0, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 });
  const plain = (color: string, roughness: number, metalness = 0, env = 1) => new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: env });
  const glow = (color: string, k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), fog: false });
  const paper = (map: THREE.Texture | null, color = "#fff", sss = .8) => std({ map, color, roughness: .92, side: THREE.DoubleSide, envMapIntensity: .4 }, { sss: [sss, "#ffdcae"] });
  const leafy = (map: THREE.Texture, color: string, sway: "leaf" | "moss", k: number) => std({ map, color, alphaTest: .42, side: THREE.DoubleSide, roughness: .8, envMapIntensity: .3, alphaToCoverage: true }, { sway, sss: [k, "#d6dcb4"] });
  const painted = (roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, envMapIntensity: 1.3 });   // the miniatures carry their own paint
  return {
    WoodOut: wood("#a89e92", .8, 1.1, { moss: .75, wet: 1, baked: true }, {}, 5), WoodIn: plank("#cbc4bb", 1.15, .8, { baked: true, tint: .22 }, {}, 3.9),
    WoodDark: wood("#6f5c4b", .8, 1, { moss: .8, wet: .3, baked: true }), WoodTable: plank("#d8bfa2", 1.4, .7, { baked: true, tint: .14 }, { envMapIntensity: .9 }, 3.6), WoodFurn: plank("#c4a27e", 1.4, .7, { baked: true, tint: .18 }, { envMapIntensity: .8 }, 3.6),
    WoodLoose: plank("#b0967a", 1.5, .7, {}), WoodWorn: wood("#a39a8c", 1.3, .9, { wet: .0001 }),
    Shingle: wood("#6a655e", 1.1, 1.3, { moss: 1.35, wet: .4 }), Veneer: plank("#b0683a", 1.4, .3, {}, { roughness: .62, envMapIntensity: 1.1 }),
    Bark: std({ map: t.bark, normalMap: t.bark_n, roughnessMap: t.bark_r, normalScale: new THREE.Vector2(1.4, 1.4), color: "#a79c90", envMapIntensity: .4 }, { moss: 1.15, wet: .3 }),
    Ground: std({ map: t.ground, normalMap: t.ground_n, roughnessMap: t.ground_r, normalScale: new THREE.Vector2(1.2, 1.2), color: "#8b9077", envMapIntensity: .4 }, { wet: .8 }),
    Leaf: leafy(t.leaf, "#747b66", "leaf", .45), HangingMoss: leafy(t.moss, "#8a8f80", "moss", .4),
    Reed: std({ color: "#474d2f", roughness: .7, side: THREE.DoubleSide, envMapIntensity: .3 }, { sway: "reed", sss: [.55, "#d2d49a"] }), Cattail: std({ color: "#3a2314", roughness: .95 }, { sway: "reed" }),
    Lily: std({ color: "#3a4a2c", roughness: .34, side: THREE.DoubleSide, envMapIntensity: .9 }, { sss: [.6, "#c4dc92"], mottle: true }),
    // moulded and metal things, all with some age on them
    Bakelite: worn("#33190f", .34, 0, 1.1, .3), PlasticBlack: worn("#1b1512", .42), PlasticWhite: worn("#dccfae", .34), Ivory: worn("#dccca2", .36, 0, 1, .7), PlasticGrey: worn("#7d7466", .5), Brass: worn("#a9803c", .34, .95, 1.5, .75), BrassOld: worn("#5e4a2c", .62, .7, .55, .9), Copper: worn("#a8562f", .32, .95, 1.5, .6),
    Tin: worn("#8b8f88", .42, .9, 1.2, .6), Chrome: worn("#b9b09c", .4, 1, 1.3), Silver: worn("#8d8674", .5, .5), Iron: worn("#24201d", .5, .75, 1, .5), Steel: worn("#a7adb3", .34, .95, 1.2, .5), Speaker: worn("#1b1714", .7), Mesh: worn("#3a3026", .6, .4),
    PhoneRed: worn("#86201a", .26, 0, 1.2, .5), PhoneDark: worn("#43110e", .32), Cream: worn("#d9c8a2", .5, 0, .8, .7), ScreenRed: worn("#5f1f1f", .7), Leather: worn("#6b3f25", .55, 0, .7, .7), Ceramic: worn("#cfc2a6", .3, 0, .9, .45), PaintGreen: worn("#40604f", .6, 0, .7, .85), CanalBlue: plain("#2f7391", .12),
    DiceRed: plain("#a8332a", .2, 0, 1.2), DiceBlue: plain("#2b508f", .2, 0, 1.2), MiniPaint: painted(.55, 0), MiniMetal: painted(.36, .85), Stone: worn("#6f7270", .75, 0, .6, .8), Fish: worn("#8b9b96", .3, .3, 1.2, .4),
    BookRed: worn("#6f2820", .6, 0, .6, .8), BookBlue: worn("#2c4056", .6, 0, .6, .8), BookGreen: worn("#3d4d31", .6, 0, .6, .8), BookTan: worn("#97743f", .6, 0, .6, .8),
    Crust: std({ color: "#8f5a2a", roughness: .82, envMapIntensity: .45 }, { mottle: true }), Crumb: std({ color: "#dcb982", roughness: .95, envMapIntensity: .3 }), Sun: new THREE.MeshStandardMaterial({ color: "#c98a34", emissive: "#a8480c", emissiveIntensity: .22, roughness: .34, metalness: .35, envMapIntensity: 1.2 }),
    Dough: std({ color: "#b4783c", roughness: .8, envMapIntensity: .4 }, { mottle: true }), IcingPink: plain("#d48796", .28, 0, 1.1), IcingDark: plain("#3a1d12", .22, 0, 1.2), Wax: std({ color: "#e6d5a8", roughness: .5 }, { sss: [1.2, "#ffc878"] }), Ash: plain("#77736c", 1), Herb: std({ color: "#5a6840", roughness: .9, side: THREE.DoubleSide, envMapIntensity: .3 }, { sss: [.4, "#cfd89a"] }),
    Glass: glass("#cfe0dc", .10), GlassGreen: glass("#58775a", .5), CanalGlass: glass("#3f86a0", .5),
    // cloth. The ones that never move have a second version that takes the baked light
    Linen: cloth("#e2d6bd", 3), LinenBaked: cloth("#e6dac2", 3, { baked: true }), Wool: cloth("#4f5b43", 2), Curtain: cloth("#8a3a30", 3), CurtainBaked: cloth("#96392d", 1, { baked: true, sss: [.35, "#ffa070"] }), Rope: cloth("#a08a60", 7),
    RugBaked: cloth("#fff", 9, { baked: true }, t.rug, 5), QuiltBaked: cloth("#fff", 7, { baked: true }, t.quilt, 5),
    ...book(t), Canvas: std({ map: t.canvas, normalMap: tiled(t.cloth_n, 3), normalScale: new THREE.Vector2(.5, .5), roughness: .55, envMapIntensity: .7 }),
    Paper: paper(t.sheet), BlankPaper: paper(null, "#e9dfca"), CVPaper: paper(t.cv), MapPaper: paper(t.map, "#fff", .5),
    WiiSlot: glow("#58c6f0", 3.2), Flame: glow("#ffb45c", 9), Led: glow("#ff4a2a", 3), Dial: glow("#e9a043", 1.1), Fairy: glow("#ffb95e", 3.4), Ember: embers(), TVGlass: new THREE.MeshBasicMaterial(),
  };
}

/** Quire's spellbook: its pages and cards each have a front and a back of their own. */
function book(t: Textures) {
  const page = (map: THREE.Texture, side: THREE.Side, k: number, env = .4) => new THREE.MeshStandardMaterial({ map, side, color: new THREE.Color("#fff").multiplyScalar(k), roughness: .8, envMapIntensity: env, vertexColors: map === t.pages, ...(map === t.cards ? { alphaTest: .5, roughness: .42, emissive: "#fff", emissiveMap: map, emissiveIntensity: .05 } : {}) });
  return {
    BookPage: page(t.pages, THREE.FrontSide, 2.1), BookPageBack: page(t.pages, THREE.BackSide, 2.1), BookCard: page(t.cards, THREE.FrontSide, 1.35, .8), BookCardBack: page(t.cards, THREE.BackSide, 1.35, .8),
    BookCover: new THREE.MeshStandardMaterial({ map: t.cover, normalMap: t.cover_n, normalScale: new THREE.Vector2(1, -1), roughnessMap: t.cover_r, metalnessMap: t.cover_r, metalness: 1, envMapIntensity: 1.3 }), BookEdge: new THREE.MeshStandardMaterial({ map: t.cover, roughness: .95, color: "#b9a98c", envMapIntensity: .3 }),
    // a soft patch of shade that sits under a card and fades as it lifts
    CardShade: new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, uniforms: { opacity: { value: 0 } }, vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "varying vec2 vUv; uniform float opacity; void main(){ vec2 q = min(vUv, 1. - vUv) * vec2(1., 1.4); gl_FragColor = vec4(0., 0., 0., opacity * smoothstep(0., .16, q.x) * smoothstep(0., .16, q.y)); }" }),
  };
}

/** The fire behind the stove's bars. */
function embers() {
  return new THREE.ShaderMaterial({ uniforms: { uTime: FX.time }, vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vUv; uniform float uTime; ${NOISE}
      void main(){ float n = fbm(vec3(vUv * vec2(4., 3.) - vec2(0., uTime * .9), uTime * .35)), y = vUv.y; float f = smoothstep(.15, .75, n + .55 - y * .95) * smoothstep(0., .16, vUv.x) * smoothstep(1., .84, vUv.x);
        gl_FragColor = vec4(mix(vec3(.10,.012,.002), mix(vec3(1.6,.30,.03), vec3(3.4,1.5,.35), smoothstep(.45, 1., f)), f), 1.); }` });
}
