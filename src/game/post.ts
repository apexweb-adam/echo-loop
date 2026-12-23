import { HalfFloatType, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

/**
 * Bloom + film grade, split into its own lazily loaded chunk so the first frame does not wait for it.
 * The renderer draws without it until this resolves, and keeps doing so if it fails.
 */
export interface Post {
  resize(w: number, h: number, ratio: number): void;
  /** tear 0..1 = how hard the tape is being rewound, flash 0..1 = white-out. */
  render(dt: number, time: number, tear: number, flash: number): void;
}

const Grade = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uTear: { value: 0 }, uFlash: { value: 0 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uTear, uFlash; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv, c = uv - .5;
      float band = floor(uv.y * 42.), n = hash(vec2(band, floor(uTime * 24.)));
      uv.x += uTear * (step(.8, n) * (n - .9) * .22 + sin(uv.y * 9. + uTime * 30.) * .0035);
      float ca = dot(c, c) * .0045 + uTear * .007;
      vec3 col = vec3(texture2D(tDiffuse, uv + c * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - c * ca).b);
      col = mix(col, vec3(dot(col, vec3(.3, .55, .15))) * vec3(.72, .92, 1.25), uTear * .55);
      col *= 1. - uTear * .16 * (.5 + .5 * sin(vUv.y * 900.));
      col *= 1. - smoothstep(.35, 1.05, length(c * vec2(1.15, 1.25))) * .62;
      col += (hash(vUv * 913. + fract(uTime)) - .5) * .022;
      gl_FragColor = vec4(mix(col, vec3(1., .97, .92), uFlash), 1.);
    }`,
};

export function createPost(gl: WebGLRenderer, scene: Scene, camera: Camera): Post {
  const size = gl.getDrawingBufferSize(new Vector2());
  const composer = new EffectComposer(gl, new WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), { type: HalfFloatType, samples: 4 }));
  // The scene is drawn into the second target, so only that one needs multisampling; full-screen passes do not.
  composer.renderTarget1.samples = 0;
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), 0.34, 0.55, 0.78);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(Grade);
  composer.addPass(grade);
  return {
    resize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); bloom.setSize((w * ratio) / 2, (h * ratio) / 2); }, // half size: a quarter of the cost, and the glow looks the same
    render(dt, time, tear, flash) {
      const u = grade.uniforms as Record<string, { value: number }>;
      u.uTime!.value = time % 100; u.uTear!.value = tear; u.uFlash!.value = flash;
      composer.render(dt);
    },
  };
}
