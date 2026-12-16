import { Vector2, type Camera, type Scene, type WebGLRenderer } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/**
 * Bloom post-processing, split into its own lazily loaded chunk so the first
 * frame (title screen) does not wait for it. The renderer draws without bloom
 * until this resolves, and keeps doing so if it fails.
 */
export interface BloomChain {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
}

export function createBloom(gl: WebGLRenderer, scene: Scene, camera: Camera, w: number, h: number): BloomChain {
  const composer = new EffectComposer(gl);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(w || 2, h || 2), 0.55, 0.7, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return { composer, bloom };
}
