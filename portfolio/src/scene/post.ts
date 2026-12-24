import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { Vfx } from "./vfx";

/* Picture order: scene (HDR, with depth) -> volumetric fog marched at reduced size -> fog laid over the scene -> floating specks -> bloom on whatever is
   brighter than white -> tone mapping, vignette and grain on screen. */
const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }`;

function noise3D(n = 32) {
  const base = new Float32Array(n ** 3).map(() => Math.random()), data = new Uint8Array(n ** 3), at = (x: number, y: number, z: number) => base[((x + n) % n) + ((y + n) % n) * n + ((z + n) % n) * n * n];
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0; for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += at(x + i, y + j, z + k);
    data[x + y * n + z * n * n] = Math.max(0, Math.min(255, ((s / 27 - .5) * 3.2 + .5) * 255));
  }
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}

export type Glow = { at: THREE.Vector3; color: THREE.Color };
export type Tier = { ratio: number; samples: number; fogScale: number; fogSteps: number };

export class Post {
  scene: THREE.WebGLRenderTarget; private mixed: THREE.WebGLRenderTarget; private fogRT: THREE.WebGLRenderTarget;
  private quad = new FullScreenQuad(); private bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .5, .62, 1);
  private fog: THREE.ShaderMaterial; private lay: THREE.ShaderMaterial; private out: THREE.ShaderMaterial;
  fogOn = true; bloomOn = true; air: Vfx | null = null;

  constructor(private r: THREE.WebGLRenderer, private tier: Tier, private light: THREE.DirectionalLight, fogColor: THREE.Color, glows: Glow[]) {
    const opt = { type: THREE.HalfFloatType, depthBuffer: false };
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: tier.samples, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.mixed = new THREE.WebGLRenderTarget(4, 4, opt); this.fogRT = new THREE.WebGLRenderTarget(4, 4, opt);
    this.fog = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }`, depthTest: false, depthWrite: false,
      defines: { STEPS: tier.fogSteps, GLOWS: glows.length },
      uniforms: { tDepth: { value: this.scene.depthTexture }, tNoise: { value: noise3D() }, tShadow: { value: null }, uShadow: { value: new THREE.Matrix4() }, uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() },
        uMoonDir: { value: new THREE.Vector3() }, uMoonCol: { value: new THREE.Color("#9fc4d8") }, uAmb: { value: fogColor }, uTime: { value: 0 }, uFrame: { value: 0 },
        uGP: { value: glows.map((g) => g.at) }, uGC: { value: glows.map((g) => g.color) } },
      fragmentShader: `precision highp float; precision highp sampler3D; precision highp sampler2DShadow;
        in vec2 vUv; out vec4 o; uniform sampler2D tDepth; uniform sampler3D tNoise; uniform sampler2DShadow tShadow; uniform mat4 uShadow, uInv; uniform vec3 uCam, uMoonDir, uMoonCol, uAmb, uGP[GLOWS], uGC[GLOWS]; uniform float uTime, uFrame;
        float inside(vec3 p){ vec3 q = abs(p - vec3(0., 2.2, -2.)) - vec3(2.55, 2.1, 2.05); return smoothstep(.12, -.12, max(q.x, max(q.y, q.z))); }
        void main(){
          vec4 w = uInv * vec4(vUv * 2. - 1., texture(tDepth, vUv).r * 2. - 1., 1.); vec3 end = w.xyz / w.w, d = end - uCam; float len = min(length(d), 46.); d = normalize(d);
          float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrame, vec2(.06711056, .00583715))));
          float ph = mix(.35, 1.9, pow(max(dot(d, uMoonDir), 0.), 5.)); vec3 acc = vec3(0.); float T = 1.;
          for (int i = 0; i < STEPS; i++) {
            float a = (float(i) + jit) / float(STEPS), b = float(i) / float(STEPS), c = float(i + 1) / float(STEPS); float t = a * a * len, dt = (c * c - b * b) * len; vec3 p = uCam + d * t;
            float n = texture(tNoise, p * vec3(.045, .10, .045) + vec3(uTime * .006, 0., uTime * .004)).r * .65 + texture(tNoise, p * vec3(.13, .26, .13) - vec3(uTime * .012, uTime * .004, 0.)).r * .35;
            float dens = (.0075 + .085 * exp(-max(p.y, 0.) * .95) * smoothstep(.28, .78, n)) * (1. - inside(p) * .93); 
            vec4 s = uShadow * vec4(p, 1.); s.xyz /= s.w; float lit = (all(greaterThan(s.xyz, vec3(0.))) && all(lessThan(s.xyz, vec3(1.)))) ? texture(tShadow, vec3(s.xy, s.z - .002)) : 1.;
            vec3 L = uAmb * 1.15 + uMoonCol * lit * ph * .30;
            for (int k = 0; k < GLOWS; k++) { vec3 q = uGP[k] - p; L += uGC[k] / (.22 + dot(q, q) * 1.5); }
            float e = exp(-dens * dt); acc += T * (1. - e) * L; T *= e;
          }
          o = vec4(acc, T);
        }`,
    });
    this.lay = new THREE.ShaderMaterial({
      vertexShader: VS, depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: this.scene.texture }, tFog: { value: this.fogRT.texture }, tDepth: { value: this.scene.depthTexture }, uTexel: { value: new THREE.Vector2() }, uOn: { value: 1 }, uNF: { value: new THREE.Vector2() } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D tScene, tFog, tDepth; uniform vec2 uTexel, uNF; uniform float uOn;
        float lin(vec2 u){ float z = texture2D(tDepth, u).r * 2. - 1.; return 2. * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x)); }
        void main(){ vec3 c = texture2D(tScene, vUv).rgb;
          if (uOn > .5) { float d0 = lin(vUv), W = 0.; vec4 f = vec4(0.);   // blur that stops at edges, so fog doesn't bleed round posts
            for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) { vec2 u = vUv + (vec2(x, y) + .5) * uTexel; float w = 1. / (.02 + abs(lin(u) - d0) / d0); f += texture2D(tFog, u) * w; W += w; }
            f /= W; c = c * f.a + f.rgb; }
          gl_FragColor = vec4(min(c, vec3(40.)), 1.); }`,
    });
    this.out = new THREE.ShaderMaterial({
      vertexShader: VS, depthTest: false, depthWrite: false, uniforms: { t: { value: this.mixed.texture }, uTime: { value: 0 }, uVig: { value: 1 }, uFade: { value: 1 } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform float uTime, uVig, uFade;
        void main(){ vec2 q = vUv - .5; vec3 c = texture2D(t, vUv).rgb * mix(1., 1. - smoothstep(.25, .95, length(q) * 1.15) * .62, uVig);
          gl_FragColor = vec4(c * uFade, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .016; }`,
    });
  }

  setSize(w: number, h: number, ratio: number) {
    const W = Math.max(2, Math.round(w * ratio)), H = Math.max(2, Math.round(h * ratio)), fw = Math.max(2, Math.round(W * this.tier.fogScale)), fh = Math.max(2, Math.round(H * this.tier.fogScale));
    this.scene.setSize(W, H); this.mixed.setSize(W, H); this.fogRT.setSize(fw, fh); this.bloom.setSize(W, H); this.lay.uniforms.uTexel.value.set(1 / fw, 1 / fh);
  }

  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number, look: { bloom: number; vignette: number; fade: number }) {
    const r = this.r, pass = (m: THREE.Material, to: THREE.WebGLRenderTarget | null) => { this.quad.material = m; r.setRenderTarget(to); this.quad.render(r); };
    r.setRenderTarget(this.scene); r.render(scene, cam);
    const f = this.fog.uniforms, map = this.light.shadow.map;
    const fogOn = this.fogOn && !!map?.depthTexture;
    if (fogOn) {
      f.tShadow.value = map!.depthTexture; f.uShadow.value.copy(this.light.shadow.matrix); f.uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); f.uCam.value.setFromMatrixPosition(cam.matrixWorld);
      f.uMoonDir.value.copy(this.light.position).sub(this.light.target.position).normalize(); f.uTime.value = time; pass(this.fog, this.fogRT);
    }
    this.lay.uniforms.uOn.value = fogOn ? 1 : 0; this.lay.uniforms.uNF.value.set(cam.near, cam.far); pass(this.lay, this.mixed);
    this.air?.draw(r, cam, this.scene.depthTexture, this.mixed.width, this.mixed.height);
    if (this.bloomOn) { this.bloom.strength = look.bloom; this.bloom.render(r, null as never, this.mixed, 0, false); }
    const o = this.out.uniforms; o.uTime.value = time; o.uVig.value = look.vignette; o.uFade.value = look.fade; pass(this.out, null);
  }

  dispose() { [this.scene, this.mixed, this.fogRT].forEach((t) => t.dispose()); this.scene.depthTexture?.dispose(); this.bloom.dispose(); [this.fog, this.lay, this.out].forEach((m) => m.dispose()); this.quad.dispose(); }
}
