import { AdditiveBlending, CanvasTexture, Color, DoubleSide, ShaderMaterial, Vector2, Vector3, Vector4, type IUniform } from "three";

/** Tone mapping + colour space only matter when post-processing is off; both chunks are no-ops otherwise. */
const OUT = "#include <tonemapping_fragment>\n#include <colorspace_fragment>";
export const RIPPLES = 8;

export function floorMaterial(): ShaderMaterial & { uniforms: Record<string, IUniform> } {
  return new ShaderMaterial({
    uniforms: {
      uSize: { value: new Vector2(32, 18) }, uTime: { value: 0 }, uLoop: { value: 1 }, uReveal: { value: 1 }, uAlarm: { value: 0 },
      uAccent: { value: new Color() }, uSpawn: { value: new Vector2() },
      uRip: { value: Array.from({ length: RIPPLES }, () => new Vector4(0, 0, -1, 0)) }, uRipCol: { value: Array.from({ length: RIPPLES }, () => new Color()) },
    },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      uniform vec2 uSize, uSpawn; uniform float uTime, uLoop, uReveal, uAlarm; uniform vec3 uAccent;
      uniform vec4 uRip[${RIPPLES}]; uniform vec3 uRipCol[${RIPPLES}]; varying vec2 vP;
      float grid(vec2 p, float s, float w){ vec2 g = abs(fract(p / s - .5) - .5) * s, d = fwidth(p); vec2 l = 1. - smoothstep(vec2(w), vec2(w) + d * 1.3, g); return max(l.x, l.y); }
      void main(){
        vec2 p = vP, h = uSize * .5;
        float r = length(p / h);
        float g1 = grid(p, 1., .012), g4 = grid(p, 4., .02);
        vec3 c = mix(vec3(.022, .029, .074), vec3(.006, .008, .024), smoothstep(.1, 1.35, r));
        c += uAccent * .05 * (1. - smoothstep(.0, 1.1, r));
        vec3 glow = vec3(0.);
        for (int i = 0; i < ${RIPPLES}; i++) {
          vec4 q = uRip[i]; if (q.z < 0.) continue;
          float d = distance(p, q.xy), k = (d - q.z * 15.) / (.7 + q.z * 1.2);
          glow += uRipCol[i] * exp(-k * k) * q.w * exp(-q.z * 2.4);
        }
        c += uAccent * (g1 * .022 + g4 * .1) + glow * (.05 + g1 * .34 + g4 * .8);
        // The arena edge is the clock: a lit rail that burns away as the loop runs out.
        vec2 e = h - abs(p); float edge = min(e.x, e.y), P = 4. * (h.x + h.y), s;
        if (e.y < e.x) s = p.y > 0. ? (p.x >= 0. ? p.x : P + p.x) : 2. * (h.x + h.y) - p.x;
        else s = p.x > 0. ? h.x + h.y - p.y : 3. * (h.x + h.y) + p.y;
        float lit = step(1. - uLoop, s / P), rail = 1. - smoothstep(.1, .1 + fwidth(edge) * 1.5, abs(edge - .22));
        vec3 clock = mix(vec3(.33, .78, 1.), vec3(1., .18, .42), smoothstep(.3, .12, uLoop) * uAlarm);
        float beat = 1. + uAlarm * smoothstep(.3, .1, uLoop) * .8 * sin(uTime * 12.);
        c += rail * (lit * clock * .62 * beat + uAccent * .1);
        c += clock * lit * exp(-edge * 1.5) * .045 * beat;
        float d = distance(p, uSpawn), R = uReveal * 46., a = 1. - smoothstep(R - 2.5, R, d);
        c = c * a + uAccent * 1.6 * exp(-pow((d - R + 1.) * .9, 2.)) * step(uReveal, .999);
        gl_FragColor = vec4(c, 1.);
        ${OUT}
      }`,
  });
}

/** The great clock under the arena. It turns with the loop and spins backwards on a rewind. */
export function dialMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uSpin: { value: 0 }, uAccent: { value: new Color() }, uGain: { value: 1 } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      uniform float uSpin, uGain; uniform vec3 uAccent; varying vec2 vP;
      float ring(float r, float R, float w){ return 1. - smoothstep(w, w + fwidth(r) * 1.5, abs(r - R)); }
      float ticks(float r, float a, float R, float len, float n, float w){ float k = abs(fract(a * n) - .5); float x = (.5 - k) / n * 6.2832 * r; return (1. - smoothstep(w, w + fwidth(r) * 1.5, x)) * step(R, r) * step(r, R + len); }
      void main(){
        float r = length(vP), a = atan(vP.y, vP.x) / 6.28318 + 1.;
        float l = ring(r, 22., .05) * .5 + ring(r, 30., .09) + ring(r, 39., .05) * .6 + ring(r, 52., .12) * .8;
        l += ticks(r, a + uSpin * .5, 30.6, 1.6, 60., .05) * .8 + ticks(r, a + uSpin * .5, 30.6, 3., 12., .1);
        l += ticks(r, a - uSpin * .22, 39.6, 1.2, 120., .05) * .5 + ticks(r, a - uSpin * .13, 52.8, 4., 24., .1) * .6;
        float hand = fract(a - uSpin); l += pow(hand, 26.) * .1 * smoothstep(22., 30., r) * smoothstep(1., .985, hand);
        gl_FragColor = vec4(uAccent * l * uGain * (1. - smoothstep(34., 66., r)) * .55, 1.);
        ${OUT}
      }`,
  });
}

/** Hologram: rim light, scan lines, a slight flicker. The look that always means "this is your past". */
export function holoMaterial(color: number): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: new Color(color) }, uTime: { value: 0 }, uAlpha: { value: 1 }, uFlash: { value: 0 } },
    vertexShader: `varying vec3 vN, vV; varying float vY; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vY = w.y; vec4 v = viewMatrix * w; vV = -v.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uTime, uAlpha, uFlash; varying vec3 vN, vV; varying float vY;
      void main(){
        float rim = pow(1. - abs(dot(normalize(vN), normalize(vV))), 1.6);
        float scan = .72 + .28 * sin(vY * 34. - uTime * 7.);
        float sweep = exp(-pow(fract(vY * .35 - uTime * .45) - .5, 2.) * 60.) * .5;
        vec3 c = uColor * (.62 + rim * 1.5 + sweep) * scan + vec3(uFlash);
        gl_FragColor = vec4(c, uAlpha * clamp(.68 + rim * .6 + uFlash, 0., 1.));
        ${OUT}
      }`,
  });
}

/** Geodesic shield. uOpen 0 = sealed, 1 = every panel has flown off. */
export function shieldMaterial(color: number): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    uniforms: { uColor: { value: new Color(color) }, uTime: { value: 0 }, uOpen: { value: 0 }, uHit: { value: 0 } },
    vertexShader: `
      attribute vec3 aBary; attribute vec3 aMid; attribute float aSeed; uniform float uOpen, uTime; varying vec3 vB, vN, vV; varying float vS, vK;
      void main(){
        float k = clamp(uOpen * 1.7 - aSeed * .7, 0., 1.); k = k * k * (3. - 2. * k);
        vec3 p = mix(position, aMid, k * .75) + normalize(aMid) * k * 1.5;
        vB = aBary; vS = aSeed; vK = k; vN = normalMatrix * normalize(aMid);
        vec4 v = modelViewMatrix * vec4(p, 1.); vV = -v.xyz; gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uTime, uHit; varying vec3 vB, vN, vV; varying float vS, vK;
      void main(){
        float e = min(vB.x, min(vB.y, vB.z)), line = 1. - smoothstep(.02, .02 + fwidth(e) * 1.6, e);
        float rim = pow(1. - abs(dot(normalize(vN), normalize(vV))), 2.);
        float pulse = .5 + .5 * sin(uTime * 2.2 + vS * 6.28);
        float a = line * .55 + rim * .35 + .05 + pulse * .07 + uHit * (.25 + .5 * vS);
        gl_FragColor = vec4(uColor * a * (1. - vK), 1.);
        ${OUT}
      }`,
  });
}

/** Round gauge lying on the floor: hit points, core health, plate progress. */
export function gaugeMaterial(color: number, radius: number, width: number, segments = 0): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uColor: { value: new Color(color) }, uFrac: { value: 1 }, uR: { value: radius }, uW: { value: width }, uSeg: { value: segments }, uGain: { value: 1 }, uBack: { value: 0.12 } },
    vertexShader: `varying vec2 vP; void main(){ vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uFrac, uR, uW, uSeg, uGain, uBack; varying vec2 vP;
      void main(){
        float r = length(vP), a = fract(.25 - atan(vP.y, vP.x) / 6.28318), f = fwidth(r) * 1.4;
        float ring = 1. - smoothstep(uW, uW + f, abs(r - uR));
        if (uSeg > 1.) { float k = abs(fract(a * uSeg) - .5); ring *= 1. - smoothstep(.40, .43, k); }
        float on = step(a, uFrac);
        gl_FragColor = vec4(uColor * ring * mix(uBack, 1., on) * uGain, 1.);
        ${OUT}
      }`,
  });
}

/** Energy running along a floor conduit from a plate to whatever it powers. */
export function conduitMaterial(color: number, length: number): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uColor: { value: new Color(color) }, uOn: { value: 0 }, uLen: { value: length }, uTime: { value: 0 } },
    vertexShader: `attribute vec2 aAt; varying vec2 vA; void main(){ vA = aAt; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOn, uLen, uTime; varying vec2 vA;
      void main(){
        float body = 1. - smoothstep(.55, 1., abs(vA.y)), head = uOn * uLen;
        float lit = 1. - smoothstep(head - .2, head, vA.x);
        float flow = pow(fract(vA.x * .28 - uTime * 1.7), 5.);
        float dash = step(.5, fract(vA.x * 1.25));
        float a = body * (.1 * dash + lit * (.3 + flow * .9)) + body * exp(-pow((vA.x - head) * 1.2, 2.)) * step(.01, uOn) * step(uOn, .99) * 2.;
        gl_FragColor = vec4(uColor * a, 1.);
        ${OUT}
      }`,
  });
}

/** Vertical light: plate beams, spawn columns. */
export function beamMaterial(color: number): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    uniforms: { uColor: { value: new Color(color) }, uGain: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uGain, uTime; varying vec2 vU;
      void main(){ float a = pow(1. - vU.y, 2.2) * (.75 + .25 * sin(vU.x * 75. + uTime * 3.)); gl_FragColor = vec4(uColor * a * uGain, 1.);
        ${OUT}
      }`,
  });
}

/** Soft round light sprite used for every glow pool in the game. */
export function glowTexture(): CanvasTexture {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = c.height = 128;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 1], [0.15, 0.62], [0.35, 0.26], [0.6, 0.08], [1, 0]] as const) r.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

export const vec3 = (x: number, y: number, h = 0): Vector3 => new Vector3(x, h, -y);
