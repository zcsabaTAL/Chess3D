import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

export interface SafePbrGuardOptions {
  cacheKey: string;
  minRoughness?: number;
  maxRadiance?: number;
  fresnelColor?: readonly [number, number, number];
  fresnelPower?: number;
}

export interface SafeComposerPipeline {
  composer: EffectComposer;
  composerTarget: THREE.WebGLRenderTarget;
  bloomPass: UnrealBloomPass;
  outputPass: OutputPass;
  fxaaPass: ShaderPass | null;
  halfFloatSupported: boolean;
  setSize: (width: number, height: number, dpr: number) => void;
  dispose: () => void;
}

const GLSL_SANITIZE_HELPER = /* glsl */ `
float chess3dSanitizeHdrChannel(float x, float maxVal) {
  return (x >= 0.0 && x < 65000.0) ? min(x, maxVal) : 0.0;
}
vec3 chess3dSanitizeHdr(vec3 c, float maxVal) {
  return vec3(
    chess3dSanitizeHdrChannel(c.r, maxVal),
    chess3dSanitizeHdrChannel(c.g, maxVal),
    chess3dSanitizeHdrChannel(c.b, maxVal)
  );
}
`;

/**
 * Checks whether the active WebGL context supports rendering into HalfFloatType FBOs.
 * On GPUs/drivers lacking color-renderable half-float support (e.g. legacy Intel HD or
 * software renderers), EffectComposer/Reflector must fall back to direct rendering.
 */
export function supportsHalfFloatRenderTarget(
  renderer: THREE.WebGLRenderer,
): boolean {
  const hasColorBuffer =
    renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float');
  if (!hasColorBuffer) return false;
  if (!renderer.capabilities.isWebGL2) {
    return renderer.extensions.has('OES_texture_half_float_linear');
  }
  return true;
}

/**
 * Guards UnrealBloomPass shaders against NaN/Infinity propagation across the 5-mip
 * separable Gaussian blur pyramid. Without this guard, a single NaN pixel (from D3D11
 * HLSL normal-map tangent derivatives, GGX FP16 overflow, or driver quirks) expands
 * across 5 half-res blur passes into a huge 300px-700px solid black square.
 */
export function hardenBloomPass(bloomPass: UnrealBloomPass): void {
  const highPassMat = bloomPass.materialHighPassFilter;
  if (
    highPassMat &&
    highPassMat.fragmentShader.includes('vec4 texel = texture2D( tDiffuse, vUv );')
  ) {
    highPassMat.fragmentShader = highPassMat.fragmentShader
      .replace('void main() {', `${GLSL_SANITIZE_HELPER}\nvoid main() {`)
      .replace(
        'vec4 texel = texture2D( tDiffuse, vUv );',
        `vec4 rawTexel = texture2D( tDiffuse, vUv );
         vec4 texel = vec4( chess3dSanitizeHdr( rawTexel.rgb, 12.0 ), clamp( rawTexel.a, 0.0, 1.0 ) );`,
      );
    highPassMat.needsUpdate = true;
  }

  for (const blurMat of bloomPass.separableBlurMaterials) {
    if (
      blurMat &&
      blurMat.fragmentShader.includes('gl_FragColor = vec4(diffuseSum/weightSum, 1.0);')
    ) {
      blurMat.fragmentShader = blurMat.fragmentShader
        .replace('void main() {', `${GLSL_SANITIZE_HELPER}\nvoid main() {`)
        .replace(
          'gl_FragColor = vec4(diffuseSum/weightSum, 1.0);',
          `vec3 blurred = diffuseSum / max(weightSum, 1e-5);
           gl_FragColor = vec4( chess3dSanitizeHdr( blurred, 12.0 ), 1.0 );`,
        );
      blurMat.needsUpdate = true;
    }
  }

  const compositeMat = bloomPass.compositeMaterial;
  if (
    compositeMat &&
    compositeMat.fragmentShader.includes('gl_FragColor = bloomStrength * (')
  ) {
    const lastBraceIdx = compositeMat.fragmentShader.lastIndexOf('}');
    if (lastBraceIdx > 0) {
      const patched =
        compositeMat.fragmentShader
          .slice(0, lastBraceIdx)
          .replace('void main() {', `${GLSL_SANITIZE_HELPER}\nvoid main() {`)
          .replace(
            'gl_FragColor = bloomStrength * (',
            'vec4 rawBloom = bloomStrength * (',
          ) +
        '\n  gl_FragColor = vec4( chess3dSanitizeHdr( rawBloom.rgb, 12.0 ), clamp( rawBloom.a, 0.0, 1.0 ) );\n}';
      compositeMat.fragmentShader = patched;
      compositeMat.needsUpdate = true;
    }
  }
}

/**
 * Sanitizes OutputPass input pixels before ACESFilmic tone mapping and sRGB transfer so
 * stray NaN/Infinity fragments cannot black out tiles or corrupt tone mapping.
 */
export function hardenOutputPass(outputPass: OutputPass): void {
  const mat = outputPass.material;
  if (
    mat &&
    mat.fragmentShader.includes('gl_FragColor = texture2D( tDiffuse, vUv );')
  ) {
    mat.fragmentShader = mat.fragmentShader
      .replace('void main() {', `${GLSL_SANITIZE_HELPER}\nvoid main() {`)
      .replace(
        'gl_FragColor = texture2D( tDiffuse, vUv );',
        `vec4 rawOut = texture2D( tDiffuse, vUv );
         float safeAlpha = (rawOut.a >= 0.0 && rawOut.a <= 1.0) ? rawOut.a : 1.0;
         gl_FragColor = vec4( chess3dSanitizeHdr( rawOut.rgb, 32.0 ), safeAlpha );`,
      );
    mat.needsUpdate = true;
  }
}

/**
 * Sanitizes Three.js Reflector shader output to guard against NaN/Inf reflections on
 * Windows ANGLE D3D11 and Apple Metal.
 */
export function hardenReflectorMaterial(material: THREE.ShaderMaterial): void {
  if (
    material.fragmentShader.includes(
      'vec4 base = texture2DProj( tDiffuse, vUv );',
    )
  ) {
    material.fragmentShader = material.fragmentShader
      .replace('void main() {', `${GLSL_SANITIZE_HELPER}\nvoid main() {`)
      .replace(
        'vec4 base = texture2DProj( tDiffuse, vUv );',
        `vec4 rawBase = abs( vUv.w ) > 1e-5 ? texture2DProj( tDiffuse, vUv ) : vec4( 0.0, 0.0, 0.0, 1.0 );
         vec4 base = vec4( chess3dSanitizeHdr( rawBase.rgb, 4.0 ), 1.0 );`,
      );
    material.needsUpdate = true;
  }
}

/**
 * Applies cross-GPU NaN/Infinity guards to MeshStandardMaterial:
 * - Floors roughnessFactor (>= 0.08) to prevent D_GGX FP16 overflow (> 65504)
 * - Validates normal after normal_fragment_maps (guards D3D11 HLSL inversesqrt(det) NaN
 *   on degenerate UV triangles in normal-mapped GLBs without precomputed TANGENT)
 * - Optionally adds a safe Fresnel silhouette rim (pow base clamped to >= 1e-4)
 * - Clamps final gl_FragColor.rgb to finite [0, maxRadiance] before FBO write
 */
export function applySafePbrMaterialGuards(
  mat: THREE.MeshStandardMaterial,
  options: SafePbrGuardOptions,
): void {
  const minRough = (options.minRoughness ?? 0.08).toFixed(3);
  const maxRad = (options.maxRadiance ?? 32.0).toFixed(1);
  const fresnel = options.fresnelColor;
  const fresnelPower = (options.fresnelPower ?? 2.8).toFixed(2);

  mat.customProgramCacheKey = () => options.cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         roughnessFactor = max( roughnessFactor, ${minRough} );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         if ( !( dot( normal, normal ) > 1e-6 ) ) {
           normal = vec3( 0.0, 0.0, 1.0 );
         } else {
           normal = normalize( normal );
         }`,
      );

    if (fresnel) {
      const [r, g, b] = fresnel;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         {
           vec3 safeN = normalize( dot( normal, normal ) > 1e-6 ? normal : vec3( 0.0, 1.0, 0.0 ) );
           vec3 safeV = normalize( dot( vViewPosition, vViewPosition ) > 1e-6 ? vViewPosition : vec3( 0.0, 0.0, 1.0 ) );
           float fresnelRim = pow( max( 1e-4, 1.0 - saturate( dot( safeN, safeV ) ) ), ${fresnelPower} );
           totalEmissiveRadiance += vec3( ${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)} ) * fresnelRim;
         }`,
      );
    }

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
       gl_FragColor.rgb = vec3(
         ( gl_FragColor.r >= 0.0 && gl_FragColor.r < 65000.0 ) ? min( gl_FragColor.r, ${maxRad} ) : 0.0,
         ( gl_FragColor.g >= 0.0 && gl_FragColor.g < 65000.0 ) ? min( gl_FragColor.g, ${maxRad} ) : 0.0,
         ( gl_FragColor.b >= 0.0 && gl_FragColor.b < 65000.0 ) ? min( gl_FragColor.b, ${maxRad} ) : 0.0
       );`,
    );
  };
  mat.needsUpdate = true;
}

/**
 * Hardens every MeshStandardMaterial inside an arbitrary Object3D hierarchy (used by
 * Rig Inspector and environment assets that do not attach custom Fresnel rims).
 */
export function hardenStandardMaterialsInHierarchy(
  root: THREE.Object3D,
  cachePrefix = 'chess3d_safe_pbr_v1',
): void {
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      applySafePbrMaterialGuards(mat, {
        cacheKey: cachePrefix,
      });
    }
  });
}

/**
 * Builds a cross-platform HDR post-processing pipeline immune to:
 * 1) Windows ANGLE D3D11 (Intel/AMD/NVIDIA) & Apple Metal TBDR MSAA+HalfFloat FBO blackouts
 *    (uses samples: 0 on HalfFloatType targets + single-pass FXAA on WebGL2 instead)
 * 2) UnrealBloomPass 5-mip Gaussian NaN explosion into huge black squares
 * 3) Legacy GPUs without color-renderable HalfFloat FBO support
 */
export function createSafeComposerPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
  dpr: number,
  bloomConfig: { strength: number; radius: number; threshold: number },
): SafeComposerPipeline {
  const halfFloatSupported = supportsHalfFloatRenderTarget(renderer);

  // Always use samples: 0 on HalfFloatType RenderTargets.
  // Hardware MSAA on RGBA16F combined with UnrealBloomPass additive write-back causes
  // tile corruption / black squares on Windows ANGLE D3D11 (Intel/AMD) and Apple Metal.
  const composerTarget = new THREE.WebGLRenderTarget(width, height, {
    type: halfFloatSupported ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: 0,
  });

  const composer = new EffectComposer(renderer, composerTarget);
  composer.addPass(new RenderPass(scene, camera));

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    bloomConfig.strength,
    bloomConfig.radius,
    bloomConfig.threshold,
  );
  hardenBloomPass(bloomPass);
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  hardenOutputPass(outputPass);
  composer.addPass(outputPass);

  // FXAAShader uses GLSL ES 3.00 syntax (texture() + array constructor), so enable only on WebGL2.
  let fxaaPass: ShaderPass | null = null;
  if (renderer.capabilities.isWebGL2) {
    fxaaPass = new ShaderPass(FXAAShader);
    composer.addPass(fxaaPass);
  }

  const setSize = (nextW: number, nextH: number, nextDpr: number): void => {
    const safeW = Math.max(nextW, 1);
    const safeH = Math.max(nextH, 1);
    const safeDpr = Math.max(nextDpr, 0.5);
    composer.setPixelRatio(safeDpr);
    composer.setSize(safeW, safeH);
    if (fxaaPass) {
      const res = fxaaPass.material.uniforms['resolution']?.value as
        | THREE.Vector2
        | undefined;
      if (res) {
        res.set(1 / Math.max(1, safeW * safeDpr), 1 / Math.max(1, safeH * safeDpr));
      }
    }
  };

  setSize(width, height, dpr);

  const dispose = (): void => {
    bloomPass.dispose();
    outputPass.dispose();
    fxaaPass?.dispose();
    composer.dispose();
    composerTarget.dispose();
  };

  return {
    composer,
    composerTarget,
    bloomPass,
    outputPass,
    fxaaPass,
    halfFloatSupported,
    setSize,
    dispose,
  };
}
