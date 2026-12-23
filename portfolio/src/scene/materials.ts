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

export type Textures = Record<string, THREE.Texture>;
export async function loadTextures(base: string, aniso: number, onOne: () => void): Promise<Textures> {
  const L = new THREE.TextureLoader(), out: Textures = {};
  const get = async (n: string, srgb: boolean, tile: boolean) => {
    const t = await again(() => L.loadAsync(`${base}${n}.webp`));
    t.flipY = false; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    out[n] = t; onOne();
  };
  await Promise.all([
    ...["wood", "bark", "ground"].flatMap((n) => [get(n, true, true), get(`${n}_n`, false, true), get(`${n}_r`, false, true)]),
    ...["leaf", "moss", "map", "sheet", "cv", "light"].map((n) => get(n, true, false)), get("ao", false, false),
  ]);
  out.light.channel = out.ao.channel = 1;
  return out;
}
export const TEXTURE_COUNT = 16;

type Opts = { moss?: number; wet?: number; sss?: [number, string]; sway?: "leaf" | "moss" | "reed"; baked?: boolean; mottle?: boolean };

/** Adds the shared effects to a standard material. */
function patch(m: THREE.MeshStandardMaterial, o: Opts) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNormal: FX.normal, uRough: FX.rough, uAO: FX.ao, uMoss: FX.moss, uSSS: FX.sss, uTime: FX.time, uWind: FX.wind,
      uSSSColor: { value: new THREE.Color(o.sss?.[1] ?? "#fff") } });
    const sway = o.sway === "reed" ? "float k = max(position.y, 0.); transformed.xz += vec2(sin(uTime*1.1 + wp0.x*1.7 + wp0.z), cos(uTime*.8 + wp0.z*1.3)) * k*k*.035*uWind;"
      : o.sway ? `float k = ${o.sway === "moss" ? "uv.y" : "1.-uv.y"}; transformed.xz += vec2(sin(uTime*.7 + wp0.x*.9 + wp0.y), cos(uTime*.55 + wp0.z*.8)) * k * ${o.sway === "moss" ? ".11" : ".05"} * uWind;` : "";
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform float uTime, uWind;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        mat4 iM3 = modelMatrix;
        #ifdef USE_INSTANCING
          iM3 = modelMatrix * instanceMatrix;
        #endif
        vec3 wp0 = (iM3 * vec4(position, 1.)).xyz; ${sway}
        vWP = (iM3 * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(iM3) * normal);`);
    let f = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vWP; varying vec3 vWN; uniform float uNormal, uRough, uAO, uMoss, uSSS; uniform vec3 uSSSColor; float gMoss = 0., gPud = 0.;\n${NOISE}`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        ${o.moss ? `{ float n = fbm(vWP * 1.6) * .75 + fbm(vWP * 7.) * .25;
          float up = smoothstep(-.1, .9, vWN.y), low = 1. - smoothstep(.0, 1.1, vWP.y);
          gMoss = smoothstep(.62, .80, n * .72 + (up * .34 + low * .3) * ${o.moss.toFixed(2)}) * uMoss;
          vec3 mc = mix(vec3(.018,.030,.008), vec3(.085,.115,.030), fbm(vWP * 26.)); diffuseColor.rgb = mix(diffuseColor.rgb, mc, gMoss * .92); }` : ""}
        ${o.mottle ? `{ float n = fbm(vWP * 5.) * .7 + fbm(vWP * 23.) * .3; diffuseColor.rgb = mix(diffuseColor.rgb * .38, mix(diffuseColor.rgb, vec3(.13,.10,.03), smoothstep(.55, .75, fbm(vWP * 2.3 + 4.)) * .7) * 1.35, smoothstep(.3, .68, n)); }` : ""}
        ${o.wet ? `diffuseColor.rgb *= mix(1., .42, (1. - smoothstep(.02, .34 + .1 * fbm(vWP * 5.), vWP.y)));` : ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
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
  const plain = (color: string, roughness: number, metalness = 0, env = 1) => new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: env });
  const glow = (color: string, k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), fog: false });
  const paper = (map: THREE.Texture | null, color = "#fff", sss = .8) => std({ map, color, roughness: .92, side: THREE.DoubleSide, envMapIntensity: .4 }, { sss: [sss, "#ffdcae"] });
  const leafy = (map: THREE.Texture, color: string, sway: "leaf" | "moss", k: number) => std({ map, color, alphaTest: .42, side: THREE.DoubleSide, roughness: .8, envMapIntensity: .3, alphaToCoverage: true }, { sway, sss: [k, "#d6dcb4"] });
  return {
    WoodOut: wood("#a89e92", .8, 1.1, { moss: .75, wet: 1, baked: true }, {}, 5), WoodIn: wood("#d2c4b2", .8, .7, { baked: true, wet: .0001 }, {}, 6),
    WoodDark: wood("#6f5c4b", .8, 1, { moss: .8, wet: .3, baked: true }), WoodTable: wood("#e0a873", .95, .55, { baked: true }, { envMapIntensity: .8 }),
    Shingle: wood("#6a655e", 1.1, 1.3, { moss: 1.35, wet: .4 }), Veneer: wood("#c9834f", 1.6, .25, {}, { roughness: .55 }),
    Bark: std({ map: t.bark, normalMap: t.bark_n, roughnessMap: t.bark_r, normalScale: new THREE.Vector2(1.4, 1.4), color: "#a79c90", envMapIntensity: .4 }, { moss: 1.15, wet: .3 }),
    Ground: std({ map: t.ground, normalMap: t.ground_n, roughnessMap: t.ground_r, normalScale: new THREE.Vector2(1.2, 1.2), color: "#8b9077", envMapIntensity: .4 }, { wet: .8 }),
    Leaf: leafy(t.leaf, "#747b66", "leaf", .45), HangingMoss: leafy(t.moss, "#8a8f80", "moss", .4),
    Reed: std({ color: "#474d2f", roughness: .7, side: THREE.DoubleSide, envMapIntensity: .3 }, { sway: "reed", sss: [.55, "#d2d49a"] }), Cattail: std({ color: "#3a2314", roughness: .95 }, { sway: "reed" }),
    Lily: std({ color: "#3a4a2c", roughness: .34, side: THREE.DoubleSide, envMapIntensity: .9 }, { sss: [.6, "#c4dc92"], mottle: true }),
    PlasticBlack: plain("#141416", .42), PlasticWhite: plain("#e9edf0", .2), PlasticGrey: plain("#8a9499", .5), Chrome: plain("#c2c6cb", .4, 1, 1.3), Silver: plain("#8b9097", .52, .45),
    PhoneRed: plain("#9c1a15", .2, 0, 1.2), PhoneDark: plain("#4a100e", .28), Cream: plain("#e6d8bc", .5), ScreenRed: plain("#5f1f1f", .7), DiceRed: plain("#b5342a", .16, 0, 1.3), DiceBlue: plain("#264fa3", .16, 0, 1.3),
    MiniRed: plain("#a83a36", .6), MiniBlue: plain("#3a5da8", .6), MiniGreen: plain("#478a4b", .6), MiniDark: plain("#59468a", .6), Steel: plain("#a7adb3", .32, .95), Iron: plain("#1d1b19", .5, .8), Stone: plain("#6f7578", .75),
    Speaker: plain("#17171a", .6), Mesh: plain("#2a2a2e", .6, .4), WindowNight: new THREE.MeshStandardMaterial({ color: "#081217", roughness: .12, envMapIntensity: 1.4, emissive: "#17343d", emissiveIntensity: .55 }),
    Paper: paper(t.sheet), BlankPaper: paper(null, "#e9dfca"), CVPaper: paper(t.cv), MapPaper: paper(t.map, "#fff", .5),
    WiiSlot: glow("#58c6f0", 3.2), Flame: glow("#ffb45c", 9), Led: glow("#ff4a2a", 3), Dial: glow("#e9a043", .9), WindowGlow: new THREE.MeshBasicMaterial({ fog: false }), TVGlass: new THREE.MeshBasicMaterial(),
  };
}

/** Frosted window panes: warm, uneven, brighter towards the lamp behind them. */
export function windowGlow() {
  return new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vP; ${NOISE}
      void main(){ float n = fbm(vec3(vUv * 5., vP.x)); float c = 1. - smoothstep(.0, .85, length(vUv - vec2(.5, .45))); vec3 col = mix(vec3(.55,.14,.025), vec3(1.,.52,.17), c * .8 + n * .35);
        gl_FragColor = vec4(col * (1.35 + 1.5 * c) * (.78 + n * .45), 1.); }`,
  });
}
