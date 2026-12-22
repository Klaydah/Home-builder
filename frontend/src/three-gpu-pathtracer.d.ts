declare module 'three-gpu-pathtracer' {
  import { SpotLight } from 'three';
  import type { Camera, Scene, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
  export class PhysicalSpotLight extends SpotLight {
    radius: number;
  }
  export class WebGLPathTracer {
    constructor(renderer: WebGLRenderer);
    bounces: number;
    transmissiveBounces: number;
    filterGlossyFactor: number;
    textureSize: Vector2;
    tiles: Vector2;
    renderScale: number;
    rasterizeScene: boolean;
    minSamples: number;
    renderDelay: number;
    fadeDuration: number;
    renderToCanvasCallback: (target: WebGLRenderTarget, renderer: WebGLRenderer) => void;
    readonly samples: number;
    setScene(scene: Scene, camera: Camera): void;
    renderSample(): void;
    dispose(): void;
  }
}
