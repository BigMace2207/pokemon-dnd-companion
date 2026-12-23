import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { NOISE } from "./materials";

/** The swamp water: a planar reflection bent by drifting noise ripples, dark and peaty where it isn't reflecting. */
export function makeWater(width: number, height: number, samples: number, fogColor: THREE.Color, fogDensity: number, moon: THREE.Vector3) {
  const water = new Reflector(new THREE.PlaneGeometry(110, 110), {
    textureWidth: width, textureHeight: height, multisample: samples, clipBias: .003,
    shader: {
      name: "SwampWater",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 }, uReflect: { value: 1 }, uRipple: { value: 1 },
        uFog: { value: fogColor }, uDensity: { value: fogDensity }, uMoon: { value: moon } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vR; varying vec3 vW;
        void main(){ vR = textureMatrix * vec4(position, 1.); vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 color, uFog, uMoon; uniform float uTime, uReflect, uRipple, uDensity; varying vec4 vR; varying vec3 vW; ${NOISE}
        float ht(vec2 p){ return fbm(vec3(p * .8 + uTime * vec2(.05, .03), uTime * .10)) + .16 * fbm(vec3(p * 3.1 - uTime * vec2(.06, .09), uTime * .22)); }
        void main(){
          vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
          float e = .03 + dist * .0025, h0 = ht(vW.xz), calm = smoothstep(.35, .62, fbm(vec3(vW.xz * .13, 9.)));
          vec2 g = vec2(ht(vW.xz + vec2(e, 0.)) - h0, ht(vW.xz + vec2(0., e)) - h0) / e * (.045 + .10 * calm) * uRipple;
          vec3 N = normalize(vec3(-g.x, 1., -g.y));
          vec2 uv = vR.xy / vR.w + N.xz * vec2(.55, 1.1) / (1. + dist * .045);
          // ripples too small to see smear a reflection up and down: average a column of samples, wider with distance from the edge
          vec3 refl = vec3(0.); float W = 0., j = h31(vec3(gl_FragCoord.xy, 1.)) - .5;
          for (int i = -4; i <= 4; i++) { float k = (float(i) + j) / 4., w = exp(-k * k * 2.2); refl += min(texture2D(tDiffuse, uv + vec2(k * N.x * .06, k * (.010 + .022 * uRipple))).rgb, vec3(3.)) * w; W += w; }
          refl /= W;
          float F = .035 + .965 * pow(1. - max(dot(N, V), 0.), 4.2);
          float scum = smoothstep(.56, .75, fbm(vec3(vW.xz * .55, 2.)) * .7 + fbm(vec3(vW.xz * 4.5, 1.)) * .3);
          vec3 deep = mix(vec3(.0022, .0060, .0052), vec3(.012, .019, .006), scum);
          vec3 col = mix(deep, refl, clamp(F * 1.25 + .10, 0., .94) * (1. - scum * .55) * uReflect);
          float sp = pow(max(dot(reflect(-V, N), uMoon), 0.), 220.); col += vec3(.45, .62, .75) * sp * 1.4;
          col = mix(uFog, col, exp(-pow(dist * uDensity, 2.)));
          gl_FragColor = vec4(col, 1.);
        }`,
    } as never,
  });
  water.rotation.x = -Math.PI / 2;
  return water as Reflector & { material: THREE.ShaderMaterial };
}
