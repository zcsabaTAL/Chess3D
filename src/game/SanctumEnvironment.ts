import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { resolveAssetUrl } from '../utils/assetUrl';
import { hardenReflectorMaterial } from '../utils/safePostProcessing';
import type { ArenaVisualState, VisualQuality } from './types';

const AMBER_HEX = 0xffb84d;
const GOLD_HEX = 0xc9a050;
const CYAN_HEX = 0x2ae6d5;
const CRIMSON_HEX = 0xe83045;

const FLOOR_Y = -0.34;
const REFLECTOR_Y = -0.345;
const PIER_RADIUS = 12.8;
const PIER_HEIGHT = 12.4;

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
] as const;

interface LightShaftEntry {
  side: 'warm' | 'cool';
  material: THREE.ShaderMaterial;
  baseIntensity: number;
}

interface SmokeWispEntry {
  side: 'warm' | 'cool';
  material: THREE.ShaderMaterial;
  baseOpacity: number;
}

interface CornerRoseBeacon {
  side: 'warm' | 'cool';
  roseGroup: THREE.Group;
  light: THREE.PointLight;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  wireMaterials: THREE.LineBasicMaterial[];
  orbitMotes: THREE.Object3D[];
  baseY: number;
  phase: number;
  baseLightIntensity: number;
}

interface FloatingShardState {
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  scale: THREE.Vector3;
  phase: number;
  bobAmp: number;
  rotSpeed: number;
}

interface DustMotesState {
  points: THREE.Points;
  positions: Float32Array;
  baseXZ: Float32Array;
  phases: Float32Array;
  speeds: Float32Array;
  material: THREE.PointsMaterial;
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.72)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFlutedColumnGeometry(
  topRadius: number,
  bottomRadius: number,
  height: number,
  flutes = 16,
): THREE.BufferGeometry {
  const radialSegments = flutes * 4;
  const geo = new THREE.CylinderGeometry(
    topRadius,
    bottomRadius,
    height,
    radialSegments,
    12,
    false,
  );
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.001) continue;
    // Keep very top & bottom caps smooth for clean plinth/capital join.
    const yNorm = Math.abs(y) / (height * 0.5);
    const fluteMask = THREE.MathUtils.smoothstep(1.0 - yNorm, 0.04, 0.14);
    const angle = Math.atan2(z, x);
    const groove = Math.pow(Math.sin(angle * flutes * 0.5), 2);
    const scale = 1.0 - 0.075 * groove * fluteMask;
    pos.setX(i, x * scale);
    pos.setZ(i, z * scale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createCurvedPetalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.18, 0.28, 6, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const v = THREE.MathUtils.clamp((y + 0.14) / 0.28, 0, 1); // 0..1 base to tip (clamped against Float32 -0.14 underflow)
    const u = THREE.MathUtils.clamp(x / 0.09, -1, 1); // -1..1 across width
    // Taper petal silhouette: narrow base, rounded top, cupped curvature
    const widthProfile = Math.sin(Math.pow(v, 0.72) * Math.PI);
    const nx = x * (0.28 + 0.92 * widthProfile);
    const cupZ = (1.0 - u * u) * 0.055 * Math.sin(v * Math.PI) - Math.pow(v, 2.2) * 0.06;
    pos.setXYZ(i, nx, y + 0.13, cupZ);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createGodRayMaterial(colorHex: number, intensity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uIntensity: { value: intensity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 rawN = normalMatrix * normal;
        vViewNormal = normalize(length(rawN) > 1e-6 ? rawN : vec3(0.0, 1.0, 0.0));
        vec3 rawV = -mvPos.xyz;
        vViewDir = normalize(length(rawV) > 1e-6 ? rawV : vec3(0.0, 0.0, 1.0));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uIntensity;

      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 safeN = normalize(length(vViewNormal) > 1e-6 ? vViewNormal : vec3(0.0, 1.0, 0.0));
        vec3 safeV = normalize(length(vViewDir) > 1e-6 ? vViewDir : vec3(0.0, 0.0, 1.0));
        float fresnel = pow(max(1e-4, abs(dot(safeN, safeV))), 2.15);
        float verticalFade = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float streak1 = noise(vec2(vUv.x * 7.0 + uTime * 0.08, vUv.y * 2.5 - uTime * 0.12));
        float streak2 = noise(vec2(vUv.x * 13.0 - uTime * 0.05, vUv.y * 4.0 - uTime * 0.18));
        float shimmer = 0.72 + 0.28 * (streak1 * 0.65 + streak2 * 0.35);

        float alpha = fresnel * verticalFade * shimmer * uIntensity;
        gl_FragColor = vec4(uColor * (0.9 + 0.35 * shimmer), alpha);
      }
    `,
  });
}

function createStageSmokeMaterial(
  colorHex: number,
  seed: number,
  opacity: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uCheckColor: { value: new THREE.Color(CRIMSON_HEX) },
      uCheckMix: { value: 0 },
      uTime: { value: 0 },
      uSeed: { value: seed },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uCheckColor;
      uniform float uCheckMix;
      uniform float uTime;
      uniform float uSeed;
      uniform float uOpacity;

      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float val = 0.0;
        float amp = 0.52;
        for (int i = 0; i < 4; i++) {
          val += amp * noise(p);
          p = p * 2.04 + vec2(3.1, 1.7);
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        vec2 centered = vUv - 0.5;
        float dist = length(centered);
        float radialFade = smoothstep(0.49, 0.08, dist);

        vec2 drift1 = vec2(uTime * 0.032 + uSeed * 2.3, -uTime * 0.019 + uSeed);
        vec2 drift2 = vec2(-uTime * 0.022 + uSeed * 4.1, uTime * 0.026);
        float n1 = fbm(vUv * 3.1 + drift1);
        float n2 = fbm(vUv * 5.2 + drift2 + n1 * 0.65);
        float cloud = smoothstep(0.28, 0.82, n1 * 0.55 + n2 * 0.45);

        float alpha = cloud * radialFade * uOpacity;
        vec3 col = mix(uColor, uCheckColor, uCheckMix * 0.48);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createMidlineSeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uWarmColor: { value: new THREE.Color(AMBER_HEX) },
      uCoolColor: { value: new THREE.Color(CYAN_HEX) },
      uTime: { value: 0 },
      uIntensity: { value: 0.45 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uWarmColor;
      uniform vec3 uCoolColor;
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        // Horizontal line along X (vUv.x), narrow width along Z (vUv.y)
        float distX = abs(vUv.x - 0.5) * 2.0;
        // Hide under the plinth center, glow softly outward across floor
        float outerMask = smoothstep(0.38, 0.50, distX) * smoothstep(1.0, 0.58, distX);
        float coreZ = smoothstep(0.5, 0.0, abs(vUv.y - 0.5));
        float pulse = 0.82 + 0.18 * sin(uTime * 1.4 + distX * 6.0);
        vec3 col = mix(uCoolColor, uWarmColor, smoothstep(0.25, 0.75, vUv.y));
        float alpha = outerMask * pow(max(1e-4, coreZ), 1.8) * pulse * uIntensity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export class SanctumEnvironment {
  readonly group: THREE.Group;

  private quality: VisualQuality = 'high';
  private readonly reflectorEnabled: boolean;
  private targetState: ArenaVisualState = {
    tension: 0.15,
    inCheck: false,
  };

  private currentTension = 0.15;
  private currentCheckPulse = 0;
  private currentWarmFactor = 1.0;
  private currentCoolFactor = 1.0;
  private ribbonAngle = 0;

  private reflector: Reflector | null = null;
  private floorGlazeMaterial: THREE.MeshStandardMaterial | null = null;
  private midlineSeamMaterial: THREE.ShaderMaterial | null = null;

  private lightShafts: LightShaftEntry[] = [];
  private smokeWisps: SmokeWispEntry[] = [];
  private ribbonOrbitGroup: THREE.Group;
  private cornerBeacons: CornerRoseBeacon[] = [];
  private checkAtmosphereLight: THREE.PointLight;

  private floatingShardsMesh: THREE.InstancedMesh | null = null;
  private floatingShardStates: FloatingShardState[] = [];
  private shardDummy = new THREE.Object3D();
  private dataFilamentMaterial: THREE.LineBasicMaterial | null = null;

  private dustMotes: DustMotesState | null = null;
  private ownedTextures: THREE.Texture[] = [];
  private disposed = false;

  constructor(enableReflector = true) {
    this.reflectorEnabled = enableReflector;
    this.group = new THREE.Group();
    this.group.name = 'SanctumEnvironment';

    this.ribbonOrbitGroup = new THREE.Group();
    this.ribbonOrbitGroup.name = 'OrbitingMusicalRibbons';
    this.group.add(this.ribbonOrbitGroup);

    this.checkAtmosphereLight = new THREE.PointLight(CRIMSON_HEX, 0, 14, 1.8);
    this.checkAtmosphereLight.position.set(0, 4.6, 0);
    this.group.add(this.checkAtmosphereLight);

    const textures = this.loadSharedTextures();
    this.buildFloorAndReflector(textures);
    this.buildSplitCathedralHall(textures);
    this.buildVolumetricLightShafts();
    this.buildDriftingStageSmoke();
    this.buildOrbitingMusicalRibbons();
    this.buildCornerRoseBeacons(textures);
    this.buildAmbientDustMotes();
  }

  private loadSharedTextures(): {
    parchmentAlbedo: THREE.Texture;
    parchmentRoughness: THREE.Texture;
    parchmentNormal: THREE.Texture;
    obsidianAlbedo: THREE.Texture;
    obsidianRoughness: THREE.Texture;
    obsidianNormal: THREE.Texture;
    goldRoughness: THREE.Texture;
  } {
    const loader = new THREE.TextureLoader();

    const loadTex = (
      path: string,
      isColor: boolean,
      repeatX: number,
      repeatY: number,
    ): THREE.Texture => {
      const tex = loader.load(resolveAssetUrl(path));
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = 4;
      this.ownedTextures.push(tex);
      return tex;
    };

    return {
      parchmentAlbedo: loadTex('assets/textures/parchment_marble_albedo.webp', true, 1.5, 4.0),
      parchmentRoughness: loadTex('assets/textures/parchment_marble_roughness.webp', false, 1.5, 4.0),
      parchmentNormal: loadTex('assets/textures/parchment_marble_normal.webp', false, 1.5, 4.0),
      obsidianAlbedo: loadTex('assets/textures/obsidian_stone_albedo.webp', true, 5.0, 5.0),
      obsidianRoughness: loadTex('assets/textures/obsidian_stone_roughness.webp', false, 5.0, 5.0),
      obsidianNormal: loadTex('assets/textures/obsidian_stone_normal.webp', false, 5.0, 5.0),
      goldRoughness: loadTex('assets/textures/antique_gold_roughness.webp', false, 2.0, 2.0),
    };
  }

  private buildFloorAndReflector(textures: ReturnType<SanctumEnvironment['loadSharedTextures']>): void {
    const floorGeo = new THREE.CircleGeometry(24, 48);
    floorGeo.rotateX(-Math.PI / 2);

    // Live planar reflection at 512x512 with multisample: 0 (avoids Windows ANGLE D3D11
    // and Apple Metal HalfFloat+MSAA corruption; disabled in 'balanced' quality or if HalfFloat unsupported)
    if (this.reflectorEnabled) {
      const reflectorGeo = new THREE.CircleGeometry(24, 48);
      this.reflector = new Reflector(reflectorGeo, {
        color: 0x141b26,
        textureWidth: 512,
        textureHeight: 512,
        clipBias: 0.003,
        multisample: 0,
      });
      hardenReflectorMaterial(this.reflector.material as THREE.ShaderMaterial);
      this.reflector.rotation.x = -Math.PI / 2;
      this.reflector.position.y = REFLECTOR_Y;
      this.reflector.name = 'SanctumFloorReflector';
      this.group.add(this.reflector);
    }

    this.floorGlazeMaterial = new THREE.MeshStandardMaterial({
      color: 0x090c12,
      map: textures.obsidianAlbedo,
      roughnessMap: textures.obsidianRoughness,
      normalMap: textures.obsidianNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: this.reflectorEnabled ? 0.24 : 0.30,
      metalness: this.reflectorEnabled ? 0.30 : 0.34,
      transparent: this.reflectorEnabled,
      opacity: this.reflectorEnabled ? 0.84 : 1.0,
    });

    const floorGlaze = new THREE.Mesh(floorGeo, this.floorGlazeMaterial);
    floorGlaze.position.y = FLOOR_Y;
    floorGlaze.receiveShadow = true;
    floorGlaze.name = 'SanctumFloorGlaze';
    this.group.add(floorGlaze);

    // Subtle dichotomy threshold seam running along Z = 0 outside the plinth
    this.midlineSeamMaterial = createMidlineSeamMaterial();
    const seamGeo = new THREE.PlaneGeometry(25, 0.24);
    seamGeo.rotateX(-Math.PI / 2);
    const seamMesh = new THREE.Mesh(seamGeo, this.midlineSeamMaterial);
    seamMesh.position.y = FLOOR_Y + 0.005;
    seamMesh.name = 'DichotomyFloorSeam';
    this.group.add(seamMesh);
  }

  private buildSplitCathedralHall(
    textures: ReturnType<SanctumEnvironment['loadSharedTextures']>,
  ): void {
    const hallGroup = new THREE.Group();
    hallGroup.name = 'SplitCathedralHall';
    this.group.add(hallGroup);

    // 4 bays on +Z (White / Old Human) and 4 bays on -Z (Black / Modern Symbiote)
    // Leaving a wide 72° clear camera corridor at +90° (+Z) and -90° (-Z).
    const warmDegs = [18, 54, 126, 162];
    const coolDegs = [-18, -54, -126, -162];

    const warmPoints = warmDegs.map((deg) => {
      const rad = THREE.MathUtils.degToRad(deg);
      return new THREE.Vector3(Math.cos(rad) * PIER_RADIUS, 0, Math.sin(rad) * PIER_RADIUS);
    });
    const coolPoints = coolDegs.map((deg) => {
      const rad = THREE.MathUtils.degToRad(deg);
      return new THREE.Vector3(Math.cos(rad) * PIER_RADIUS, 0, Math.sin(rad) * PIER_RADIUS);
    });

    // ---- WARM (+Z) CARVED PARCHMENT-LIMESTONE & BURNISHED GOLD NAVE ----
    const limestoneMat = new THREE.MeshStandardMaterial({
      color: 0xd8ccb8,
      map: textures.parchmentAlbedo,
      roughnessMap: textures.parchmentRoughness,
      normalMap: textures.parchmentNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.62,
      metalness: 0.06,
    });

    const antiqueGoldMat = new THREE.MeshStandardMaterial({
      color: GOLD_HEX,
      roughnessMap: textures.goldRoughness,
      roughness: 0.3,
      metalness: 0.86,
      emissive: new THREE.Color(AMBER_HEX),
      emissiveIntensity: 0.12,
    });

    const warmPierGeo = createFlutedColumnGeometry(0.56, 0.68, PIER_HEIGHT, 16);
    const warmPiers = new THREE.InstancedMesh(warmPierGeo, limestoneMat, warmPoints.length);
    warmPiers.castShadow = false;
    warmPiers.receiveShadow = true;

    const baseGeo = new THREE.CylinderGeometry(0.84, 0.98, 0.85, 8);
    const warmBases = new THREE.InstancedMesh(baseGeo, limestoneMat, warmPoints.length);

    const capitalGeo = new THREE.CylinderGeometry(0.95, 0.62, 0.72, 16);
    const warmCapitals = new THREE.InstancedMesh(capitalGeo, antiqueGoldMat, warmPoints.length);

    const goldRingGeo = new THREE.TorusGeometry(0.66, 0.065, 10, 24);
    goldRingGeo.rotateX(Math.PI / 2);
    const warmRings = new THREE.InstancedMesh(goldRingGeo, antiqueGoldMat, warmPoints.length * 2);

    const dummy = new THREE.Object3D();
    warmPoints.forEach((pt, idx) => {
      dummy.position.set(pt.x, FLOOR_Y + PIER_HEIGHT * 0.5, pt.z);
      dummy.rotation.set(0, Math.atan2(pt.x, pt.z), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      warmPiers.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(pt.x, FLOOR_Y + 0.425, pt.z);
      dummy.updateMatrix();
      warmBases.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(pt.x, FLOOR_Y + PIER_HEIGHT - 0.35, pt.z);
      dummy.updateMatrix();
      warmCapitals.setMatrixAt(idx, dummy.matrix);

      // Two decorative gold bands per pier
      dummy.position.set(pt.x, FLOOR_Y + 4.4, pt.z);
      dummy.updateMatrix();
      warmRings.setMatrixAt(idx * 2, dummy.matrix);

      dummy.position.set(pt.x, FLOOR_Y + 8.6, pt.z);
      dummy.updateMatrix();
      warmRings.setMatrixAt(idx * 2 + 1, dummy.matrix);
    });
    warmPiers.instanceMatrix.needsUpdate = true;
    warmBases.instanceMatrix.needsUpdate = true;
    warmCapitals.instanceMatrix.needsUpdate = true;
    warmRings.instanceMatrix.needsUpdate = true;
    hallGroup.add(warmPiers, warmBases, warmCapitals, warmRings);

    // Pointed Gothic arches spanning (+Z) bay pairs + soaring nave ribs
    const warmArchPairs: [THREE.Vector3, THREE.Vector3][] = [
      [warmPoints[0], warmPoints[1]],
      [warmPoints[2], warmPoints[3]],
    ];
    for (const [a, b] of warmArchPairs) {
      const springY = FLOOR_Y + PIER_HEIGHT - 0.6;
      const apex = new THREE.Vector3(
        (a.x + b.x) * 0.52,
        springY + 3.4,
        (a.z + b.z) * 0.52,
      );
      const midA = a.clone().lerp(apex, 0.5).setY(springY + 2.15);
      const midB = b.clone().lerp(apex, 0.5).setY(springY + 2.15);

      const leftCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(a.x, springY, a.z),
        midA,
        apex,
      ]);
      const rightCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(b.x, springY, b.z),
        midB,
        apex,
      ]);

      const leftRib = new THREE.Mesh(new THREE.TubeGeometry(leftCurve, 18, 0.18, 8, false), limestoneMat);
      const rightRib = new THREE.Mesh(new THREE.TubeGeometry(rightCurve, 18, 0.18, 8, false), limestoneMat);
      const leftGoldTrim = new THREE.Mesh(
        new THREE.TubeGeometry(leftCurve, 16, 0.055, 6, false),
        antiqueGoldMat,
      );
      leftGoldTrim.position.y = -0.15;
      const rightGoldTrim = new THREE.Mesh(
        new THREE.TubeGeometry(rightCurve, 16, 0.055, 6, false),
        antiqueGoldMat,
      );
      rightGoldTrim.position.y = -0.15;

      hallGroup.add(leftRib, rightRib, leftGoldTrim, rightGoldTrim);
    }

    // Soaring inner cathedral vault ribs arching from each warm pier toward high nave crown
    for (const pt of warmPoints) {
      const start = new THREE.Vector3(pt.x, FLOOR_Y + PIER_HEIGHT - 0.5, pt.z);
      const mid = new THREE.Vector3(pt.x * 0.62, FLOOR_Y + PIER_HEIGHT + 2.6, pt.z * 0.62);
      const end = new THREE.Vector3(pt.x * 0.28, FLOOR_Y + PIER_HEIGHT + 4.1, pt.z * 0.28);
      const vaultCurve = new THREE.CatmullRomCurve3([start, mid, end]);
      const ribMesh = new THREE.Mesh(
        new THREE.TubeGeometry(vaultCurve, 16, 0.09, 6, false),
        antiqueGoldMat,
      );
      hallGroup.add(ribMesh);
    }

    // ---- COOL (-Z) MATTE OBSIDIAN & BIOLUMINESCENT CYAN WIREFRAME NAVE ----
    const obsidianPierMat = new THREE.MeshStandardMaterial({
      color: 0x121720,
      map: textures.obsidianAlbedo,
      roughnessMap: textures.obsidianRoughness,
      normalMap: textures.obsidianNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.42,
      metalness: 0.35,
    });

    const cyanWireMat = new THREE.LineBasicMaterial({
      color: CYAN_HEX,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const cyanEmissiveTubeMat = new THREE.MeshStandardMaterial({
      color: 0x0b252a,
      emissive: new THREE.Color(CYAN_HEX),
      emissiveIntensity: 1.55,
      roughness: 0.25,
      metalness: 0.6,
    });

    const coolPierGeo = new THREE.CylinderGeometry(0.5, 0.66, PIER_HEIGHT, 8);
    const coolPiers = new THREE.InstancedMesh(coolPierGeo, obsidianPierMat, coolPoints.length);
    coolPiers.receiveShadow = true;

    const coolBaseGeo = new THREE.CylinderGeometry(0.82, 0.98, 0.85, 8);
    const coolBases = new THREE.InstancedMesh(coolBaseGeo, obsidianPierMat, coolPoints.length);

    // Build wireframe cage for obsidian piers (shared EdgesGeometry instanced via 4 LineSegments)
    const pierCageSourceGeo = new THREE.CylinderGeometry(0.58, 0.74, PIER_HEIGHT, 8, 6);
    const pierCageGeo = new THREE.EdgesGeometry(pierCageSourceGeo, 15);
    pierCageSourceGeo.dispose();

    coolPoints.forEach((pt, idx) => {
      const yaw = Math.atan2(pt.x, pt.z);
      dummy.position.set(pt.x, FLOOR_Y + PIER_HEIGHT * 0.5, pt.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      coolPiers.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(pt.x, FLOOR_Y + 0.425, pt.z);
      dummy.updateMatrix();
      coolBases.setMatrixAt(idx, dummy.matrix);

      const wireCage = new THREE.LineSegments(pierCageGeo, cyanWireMat);
      wireCage.position.set(pt.x, FLOOR_Y + PIER_HEIGHT * 0.5, pt.z);
      wireCage.rotation.y = yaw;
      hallGroup.add(wireCage);
    });
    coolPiers.instanceMatrix.needsUpdate = true;
    coolBases.instanceMatrix.needsUpdate = true;
    hallGroup.add(coolPiers, coolBases);

    // Mirrored Cyber-Gothic Glowing Cyan Wireframe Arches on (-Z)
    const coolArchPairs: [THREE.Vector3, THREE.Vector3][] = [
      [coolPoints[0], coolPoints[1]],
      [coolPoints[2], coolPoints[3]],
    ];
    for (const [a, b] of coolArchPairs) {
      const springY = FLOOR_Y + PIER_HEIGHT - 0.6;
      const apex = new THREE.Vector3(
        (a.x + b.x) * 0.52,
        springY + 3.4,
        (a.z + b.z) * 0.52,
      );
      const midA = a.clone().lerp(apex, 0.5).setY(springY + 2.15);
      const midB = b.clone().lerp(apex, 0.5).setY(springY + 2.15);

      const leftCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(a.x, springY, a.z),
        midA,
        apex,
      ]);
      const rightCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(b.x, springY, b.z),
        midB,
        apex,
      ]);

      const leftOuter = new THREE.Mesh(
        new THREE.TubeGeometry(leftCurve, 16, 0.14, 6, false),
        obsidianPierMat,
      );
      const rightOuter = new THREE.Mesh(
        new THREE.TubeGeometry(rightCurve, 16, 0.14, 6, false),
        obsidianPierMat,
      );
      const leftNeon = new THREE.Mesh(
        new THREE.TubeGeometry(leftCurve, 16, 0.045, 6, false),
        cyanEmissiveTubeMat,
      );
      leftNeon.position.y = -0.14;
      const rightNeon = new THREE.Mesh(
        new THREE.TubeGeometry(rightCurve, 16, 0.045, 6, false),
        cyanEmissiveTubeMat,
      );
      rightNeon.position.y = -0.14;

      hallGroup.add(leftOuter, rightOuter, leftNeon, rightNeon);
    }

    // Mirrored glowing cyan vault ribs arching toward upper nave
    for (const pt of coolPoints) {
      const start = new THREE.Vector3(pt.x, FLOOR_Y + PIER_HEIGHT - 0.5, pt.z);
      const mid = new THREE.Vector3(pt.x * 0.62, FLOOR_Y + PIER_HEIGHT + 2.6, pt.z * 0.62);
      const end = new THREE.Vector3(pt.x * 0.28, FLOOR_Y + PIER_HEIGHT + 4.1, pt.z * 0.28);
      const vaultCurve = new THREE.CatmullRomCurve3([start, mid, end]);
      const ribMesh = new THREE.Mesh(
        new THREE.TubeGeometry(vaultCurve, 16, 0.05, 6, false),
        cyanEmissiveTubeMat,
      );
      hallGroup.add(ribMesh);
    }

    // Fragmented Floating Obsidian Monolith Shards on (-Z) side (1 InstancedMesh = 1 draw call!)
    const shardCount = 18;
    const shardGeo = new THREE.OctahedronGeometry(0.45, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0x101620,
      roughness: 0.28,
      metalness: 0.65,
      emissive: new THREE.Color(CYAN_HEX),
      emissiveIntensity: 0.22,
    });
    this.floatingShardsMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    this.floatingShardsMesh.name = 'FloatingObsidianShards';

    for (let i = 0; i < shardCount; i++) {
      // Spread across (-Z) arc from -168° to -12°
      const t = i / (shardCount - 1);
      const deg = -166 + t * 152 + Math.sin(i * 4.3) * 5;
      const rad = THREE.MathUtils.degToRad(deg);
      const r = 11.5 + (i % 3) * 1.45;
      const y = 2.4 + ((i * 1.73) % 6.8);
      const basePos = new THREE.Vector3(Math.cos(rad) * r, y, Math.sin(rad) * r);
      const baseRot = new THREE.Euler(i * 0.6, i * 1.1, i * 0.35);
      const sx = 0.38 + (i % 4) * 0.14;
      const sy = 1.15 + (i % 3) * 0.55;
      const sz = 0.34 + ((i + 1) % 3) * 0.14;
      const scale = new THREE.Vector3(sx, sy, sz);

      this.floatingShardStates.push({
        basePos,
        baseRot,
        scale,
        phase: i * 0.85,
        bobAmp: 0.18 + (i % 3) * 0.08,
        rotSpeed: (i % 2 === 0 ? 1 : -1) * (0.12 + (i % 4) * 0.04),
      });

      this.shardDummy.position.copy(basePos);
      this.shardDummy.rotation.copy(baseRot);
      this.shardDummy.scale.copy(scale);
      this.shardDummy.updateMatrix();
      this.floatingShardsMesh.setMatrixAt(i, this.shardDummy.matrix);
    }
    this.floatingShardsMesh.instanceMatrix.needsUpdate = true;
    hallGroup.add(this.floatingShardsMesh);

    // Vertical Glowing Cyan Data-Light Filaments on (-Z) (1 single LineSegments draw call!)
    const filamentCount = 34;
    const filamentPositions = new Float32Array(filamentCount * 2 * 3);
    for (let i = 0; i < filamentCount; i++) {
      const t = i / (filamentCount - 1);
      const deg = -170 + t * 160;
      const rad = THREE.MathUtils.degToRad(deg);
      const r = 11.4 + Math.sin(i * 2.7) * 1.3;
      const x = Math.cos(rad) * r;
      const z = Math.sin(rad) * r;
      const yBottom = FLOOR_Y + 0.6 + (i % 5) * 0.7;
      const yTop = yBottom + 3.2 + (i % 4) * 1.65;

      const idx = i * 6;
      filamentPositions[idx] = x;
      filamentPositions[idx + 1] = yBottom;
      filamentPositions[idx + 2] = z;
      filamentPositions[idx + 3] = x;
      filamentPositions[idx + 4] = yTop;
      filamentPositions[idx + 5] = z;
    }
    const filamentGeo = new THREE.BufferGeometry();
    filamentGeo.setAttribute('position', new THREE.BufferAttribute(filamentPositions, 3));
    this.dataFilamentMaterial = new THREE.LineBasicMaterial({
      color: CYAN_HEX,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const filaments = new THREE.LineSegments(filamentGeo, this.dataFilamentMaterial);
    filaments.name = 'CyberDataFilaments';
    hallGroup.add(filaments);
  }

  private buildVolumetricLightShafts(): void {
    const shaftsGroup = new THREE.Group();
    shaftsGroup.name = 'VolumetricLightShafts';
    this.group.add(shaftsGroup);

    const configs: Array<{
      side: 'warm' | 'cool';
      color: number;
      origin: THREE.Vector3;
      target: THREE.Vector3;
      topR: number;
      bottomR: number;
      intensity: number;
    }> = [
      {
        side: 'warm',
        color: AMBER_HEX,
        origin: new THREE.Vector3(-10.2, 11.2, 7.8),
        target: new THREE.Vector3(-6.8, -0.3, 4.6),
        topR: 0.65,
        bottomR: 2.0,
        intensity: 0.068,
      },
      {
        side: 'warm',
        color: AMBER_HEX,
        origin: new THREE.Vector3(10.2, 11.2, 7.8),
        target: new THREE.Vector3(6.8, -0.3, 4.6),
        topR: 0.65,
        bottomR: 2.0,
        intensity: 0.068,
      },
      {
        side: 'cool',
        color: CYAN_HEX,
        origin: new THREE.Vector3(-10.2, 11.2, -7.8),
        target: new THREE.Vector3(-6.8, -0.3, -4.6),
        topR: 0.65,
        bottomR: 2.0,
        intensity: 0.062,
      },
      {
        side: 'cool',
        color: CYAN_HEX,
        origin: new THREE.Vector3(10.2, 11.2, -7.8),
        target: new THREE.Vector3(6.8, -0.3, -4.6),
        topR: 0.65,
        bottomR: 2.0,
        intensity: 0.062,
      },
    ];

    const upAxis = new THREE.Vector3(0, 1, 0);

    for (const cfg of configs) {
      const dir = cfg.origin.clone().sub(cfg.target);
      const length = dir.length();
      const mid = cfg.origin.clone().add(cfg.target).multiplyScalar(0.5);

      const geo = new THREE.CylinderGeometry(cfg.topR, cfg.bottomR, length, 24, 1, true);
      const mat = createGodRayMaterial(cfg.color, cfg.intensity);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(mid);
      mesh.quaternion.setFromUnitVectors(upAxis, dir.normalize());
      mesh.renderOrder = 4;

      shaftsGroup.add(mesh);
      this.lightShafts.push({
        side: cfg.side,
        material: mat,
        baseIntensity: cfg.intensity,
      });
    }
  }

  private buildDriftingStageSmoke(): void {
    const smokeGroup = new THREE.Group();
    smokeGroup.name = 'DriftingStageSmoke';
    this.group.add(smokeGroup);

    const wispGeo = new THREE.PlaneGeometry(11.5, 11.5);
    wispGeo.rotateX(-Math.PI / 2);

    const wispDefs: Array<{
      x: number;
      y: number;
      z: number;
      rotY: number;
      tiltX: number;
      side: 'warm' | 'cool';
      opacity: number;
    }> = [
      { x: -6.4, y: -0.24, z: 6.2, rotY: 0.4, tiltX: 0.03, side: 'warm', opacity: 0.20 },
      { x: 6.4, y: -0.20, z: 6.0, rotY: 1.9, tiltX: -0.02, side: 'warm', opacity: 0.19 },
      { x: 0.0, y: -0.28, z: 8.6, rotY: 0.9, tiltX: 0.02, side: 'warm', opacity: 0.18 },
      { x: -8.6, y: -0.15, z: 1.8, rotY: 2.4, tiltX: 0.03, side: 'warm', opacity: 0.16 },
      { x: -6.4, y: -0.24, z: -6.2, rotY: 1.2, tiltX: -0.03, side: 'cool', opacity: 0.20 },
      { x: 6.4, y: -0.20, z: -6.0, rotY: 2.8, tiltX: 0.02, side: 'cool', opacity: 0.19 },
      { x: 0.0, y: -0.28, z: -8.6, rotY: 0.3, tiltX: -0.02, side: 'cool', opacity: 0.18 },
      { x: 8.6, y: -0.15, z: -1.8, rotY: 1.7, tiltX: -0.03, side: 'cool', opacity: 0.16 },
    ];

    wispDefs.forEach((def, idx) => {
      const color = def.side === 'warm' ? 0x3b2d21 : 0x16313c;
      const mat = createStageSmokeMaterial(color, idx * 1.37 + 0.5, def.opacity);
      const mesh = new THREE.Mesh(wispGeo, mat);
      mesh.position.set(def.x, def.y, def.z);
      mesh.rotation.set(def.tiltX, def.rotY, 0);
      mesh.renderOrder = 2;
      smokeGroup.add(mesh);

      this.smokeWisps.push({
        side: def.side,
        material: mat,
        baseOpacity: def.opacity,
      });
    });

    // 4 subtle vertical drifting dark-smoke backdrop planes behind the cathedral columns
    const backdropGeo = new THREE.PlaneGeometry(13.5, 9.2);
    const backdropDefs: Array<{
      deg: number;
      radius: number;
      y: number;
      side: 'warm' | 'cool';
      opacity: number;
    }> = [
      { deg: -140, radius: 14.2, y: 3.1, side: 'cool', opacity: 0.17 },
      { deg: -40, radius: 14.8, y: 3.3, side: 'cool', opacity: 0.16 },
      { deg: 140, radius: 14.4, y: 3.1, side: 'warm', opacity: 0.15 },
      { deg: 40, radius: 15.0, y: 3.3, side: 'warm', opacity: 0.16 },
    ];

    backdropDefs.forEach((def, idx) => {
      const rad = THREE.MathUtils.degToRad(def.deg);
      const color = def.side === 'warm' ? 0x261f19 : 0x132632;
      const mat = createStageSmokeMaterial(color, (idx + 9) * 1.91 + 0.3, def.opacity);
      const mesh = new THREE.Mesh(backdropGeo, mat);
      mesh.position.set(Math.cos(rad) * def.radius, def.y, Math.sin(rad) * def.radius);
      mesh.lookAt(0, def.y, 0);
      mesh.renderOrder = 1;
      mesh.name = `BackdropSmoke_${def.side}_${idx}`;
      smokeGroup.add(mesh);

      this.smokeWisps.push({
        side: def.side,
        material: mat,
        baseOpacity: def.opacity,
      });
    });
  }

  private buildOrbitingMusicalRibbons(): void {
    // 5-line classical warm amber-gold musical staff arc (+Z sweep)
    // and 5-line modulated cyan waveform arc (-Z sweep), set behind the camera in the high vault.
    const warmMat = new THREE.MeshStandardMaterial({
      color: AMBER_HEX,
      emissive: new THREE.Color(AMBER_HEX),
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.5,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    const coolMat = new THREE.MeshStandardMaterial({
      color: CYAN_HEX,
      emissive: new THREE.Color(CYAN_HEX),
      emissiveIntensity: 0.85,
      roughness: 0.22,
      metalness: 0.6,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    const radius = 26.5;
    const baseY = 14.5;
    const waveAmp = 0.95;
    const lineSpacing = 0.14;
    const samples = 56;

    for (let line = 0; line < 5; line++) {
      const yOffset = (line - 2) * lineSpacing;
      const warmPts: THREE.Vector3[] = [];
      const coolPts: THREE.Vector3[] = [];

      for (let s = 0; s <= samples; s++) {
        const u = s / samples;

        // Warm arc spans +22° .. +158°
        const aWarm = THREE.MathUtils.degToRad(22 + u * 136);
        const rWarm = radius + Math.sin(u * Math.PI * 2.0) * 0.55;
        const yWarm = baseY + Math.sin(u * Math.PI * 1.5 - 0.3) * waveAmp + yOffset;
        warmPts.push(new THREE.Vector3(Math.cos(aWarm) * rWarm, yWarm, Math.sin(aWarm) * rWarm));

        // Cool arc spans -158° .. -22° with harmonic waveform modulation
        const aCool = THREE.MathUtils.degToRad(-158 + u * 136);
        const waveMod = Math.sin(u * Math.PI * 6.0 + line * 0.85) * 0.12;
        const rCool = radius + Math.cos(u * Math.PI * 2.0) * 0.55;
        const yCool = baseY + Math.sin(u * Math.PI * 1.5 + 0.4) * waveAmp + yOffset + waveMod;
        coolPts.push(new THREE.Vector3(Math.cos(aCool) * rCool, yCool, Math.sin(aCool) * rCool));
      }

      const warmTube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(warmPts), 64, 0.0075, 5, false),
        warmMat,
      );
      const coolTube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coolPts), 64, 0.0075, 5, false),
        coolMat,
      );
      this.ribbonOrbitGroup.add(warmTube, coolTube);
    }

    // Abstract luminous diamond micro-sparks along the ribbons (zero text/glyphs)
    const beadGeo = new THREE.OctahedronGeometry(0.042, 0);
    const warmBeads = new THREE.InstancedMesh(beadGeo, warmMat, 8);
    const coolBeads = new THREE.InstancedMesh(beadGeo, coolMat, 8);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < 8; i++) {
      const u = (i + 0.5) / 8;
      const lineIdx = ((i * 2) % 5) - 2;

      const aWarm = THREE.MathUtils.degToRad(28 + u * 124);
      const rWarm = radius + Math.sin(u * Math.PI * 2.0) * 0.55;
      const yWarm = baseY + Math.sin(u * Math.PI * 1.5 - 0.3) * waveAmp + lineIdx * lineSpacing;
      dummy.position.set(Math.cos(aWarm) * rWarm, yWarm, Math.sin(aWarm) * rWarm);
      dummy.scale.set(1.2, 0.85, 0.85);
      dummy.rotation.set(0, -aWarm, 0.35);
      dummy.updateMatrix();
      warmBeads.setMatrixAt(i, dummy.matrix);

      const aCool = THREE.MathUtils.degToRad(-152 + u * 124);
      const rCool = radius + Math.cos(u * Math.PI * 2.0) * 0.55;
      const yCool = baseY + Math.sin(u * Math.PI * 1.5 + 0.4) * waveAmp + lineIdx * lineSpacing;
      dummy.position.set(Math.cos(aCool) * rCool, yCool, Math.sin(aCool) * rCool);
      dummy.scale.set(0.95, 1.25, 0.95);
      dummy.rotation.set(0.3, -aCool, 0);
      dummy.updateMatrix();
      coolBeads.setMatrixAt(i, dummy.matrix);
    }
    warmBeads.instanceMatrix.needsUpdate = true;
    coolBeads.instanceMatrix.needsUpdate = true;
    this.ribbonOrbitGroup.add(warmBeads, coolBeads);
  }

  private buildCornerRoseBeacons(
    textures: ReturnType<SanctumEnvironment['loadSharedTextures']>,
  ): void {
    const beaconsGroup = new THREE.Group();
    beaconsGroup.name = 'CornerRoseBeacons';
    this.group.add(beaconsGroup);

    const pedestalObsidianMat = new THREE.MeshStandardMaterial({
      color: 0x11151d,
      map: textures.obsidianAlbedo,
      roughnessMap: textures.obsidianRoughness,
      roughness: 0.35,
      metalness: 0.38,
    });

    const pedestalGoldCollarMat = new THREE.MeshStandardMaterial({
      color: GOLD_HEX,
      roughnessMap: textures.goldRoughness,
      roughness: 0.28,
      metalness: 0.88,
      emissive: new THREE.Color(AMBER_HEX),
      emissiveIntensity: 0.25,
    });

    const pedestalCyanCollarMat = new THREE.MeshStandardMaterial({
      color: 0x10282e,
      roughness: 0.25,
      metalness: 0.72,
      emissive: new THREE.Color(CYAN_HEX),
      emissiveIntensity: 1.15,
    });

    const baseStepGeo = new THREE.CylinderGeometry(0.46, 0.56, 0.26, 8);
    const shaftGeo = new THREE.CylinderGeometry(0.28, 0.38, 0.56, 8);
    const collarGeo = new THREE.TorusGeometry(0.30, 0.032, 8, 24);
    collarGeo.rotateX(Math.PI / 2);

    const petalGeo = createCurvedPetalGeometry();
    const coreGeo = new THREE.IcosahedronGeometry(0.11, 1);
    const wirePetalSourceGeo = new THREE.OctahedronGeometry(0.28, 1);
    const wirePetalGeo = new THREE.EdgesGeometry(wirePetalSourceGeo, 10);
    wirePetalSourceGeo.dispose();
    const wireOuterSourceGeo = new THREE.IcosahedronGeometry(0.38, 0);
    const wireOuterGeo = new THREE.EdgesGeometry(wireOuterSourceGeo, 10);
    wireOuterSourceGeo.dispose();
    const moteGeo = new THREE.OctahedronGeometry(0.038, 0);

    const corners: Array<{ x: number; z: number; side: 'warm' | 'cool'; phase: number }> = [
      { x: -5.6, z: 5.6, side: 'warm', phase: 0.0 },
      { x: 5.6, z: 5.6, side: 'warm', phase: 1.7 },
      { x: -5.6, z: -5.6, side: 'cool', phase: 3.1 },
      { x: 5.6, z: -5.6, side: 'cool', phase: 4.8 },
    ];

    for (const c of corners) {
      const container = new THREE.Group();
      container.position.set(c.x, 0, c.z);
      beaconsGroup.add(container);

      // Sculpted stepped obsidian pedestal
      const baseStep = new THREE.Mesh(baseStepGeo, pedestalObsidianMat);
      baseStep.position.y = FLOOR_Y + 0.13;
      baseStep.receiveShadow = true;
      baseStep.castShadow = true;

      const shaft = new THREE.Mesh(shaftGeo, pedestalObsidianMat);
      shaft.position.y = FLOOR_Y + 0.54;
      shaft.castShadow = true;

      const collar = new THREE.Mesh(
        collarGeo,
        c.side === 'warm' ? pedestalGoldCollarMat : pedestalCyanCollarMat,
      );
      collar.position.y = FLOOR_Y + 0.82;
      container.add(baseStep, shaft, collar);

      const roseGroup = new THREE.Group();
      const baseY = 1.08;
      roseGroup.position.y = baseY;
      container.add(roseGroup);

      const emissiveMaterials: THREE.MeshStandardMaterial[] = [];
      const wireMaterials: THREE.LineBasicMaterial[] = [];
      const orbitMotes: THREE.Object3D[] = [];

      if (c.side === 'warm') {
        // Layered sculpted warm amber-gold rose
        const petalMat = new THREE.MeshStandardMaterial({
          color: 0xe6a84c,
          emissive: new THREE.Color(AMBER_HEX),
          emissiveIntensity: 0.65,
          roughness: 0.26,
          metalness: 0.78,
          side: THREE.DoubleSide,
        });
        const heartMat = new THREE.MeshStandardMaterial({
          color: 0xffe4a8,
          emissive: new THREE.Color(AMBER_HEX),
          emissiveIntensity: 1.85,
          roughness: 0.15,
          metalness: 0.2,
        });
        emissiveMaterials.push(petalMat, heartMat);

        const heart = new THREE.Mesh(coreGeo, heartMat);
        roseGroup.add(heart);

        const tiers = [
          { count: 5, radius: 0.08, tilt: 0.34, scale: 0.82, y: 0.02, offset: 0 },
          { count: 7, radius: 0.14, tilt: 0.68, scale: 1.05, y: -0.02, offset: 0.45 },
          { count: 9, radius: 0.20, tilt: 1.02, scale: 1.22, y: -0.06, offset: 0.22 },
        ];

        for (const tier of tiers) {
          for (let i = 0; i < tier.count; i++) {
            const angle = (i / tier.count) * Math.PI * 2 + tier.offset;
            const pivot = new THREE.Group();
            pivot.rotation.y = angle;
            const petal = new THREE.Mesh(petalGeo, petalMat);
            petal.position.set(0, tier.y, tier.radius);
            petal.rotation.x = tier.tilt;
            petal.scale.setScalar(tier.scale);
            pivot.add(petal);
            roseGroup.add(pivot);
          }
        }
      } else {
        // Pulsing bioluminescent cyan wireframe rose + orbiting diamond motes
        const coreMat = new THREE.MeshStandardMaterial({
          color: 0x10363c,
          emissive: new THREE.Color(CYAN_HEX),
          emissiveIntensity: 1.9,
          roughness: 0.18,
          metalness: 0.65,
        });
        const wireMat = new THREE.LineBasicMaterial({
          color: CYAN_HEX,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const moteMat = new THREE.MeshStandardMaterial({
          color: 0xaefaf2,
          emissive: new THREE.Color(CYAN_HEX),
          emissiveIntensity: 1.7,
          roughness: 0.15,
          metalness: 0.4,
        });
        emissiveMaterials.push(coreMat, moteMat);
        wireMaterials.push(wireMat);

        const core = new THREE.Mesh(coreGeo, coreMat);
        const innerWire = new THREE.LineSegments(wirePetalGeo, wireMat);
        const outerWire = new THREE.LineSegments(wireOuterGeo, wireMat);
        outerWire.scale.set(1.08, 0.78, 1.08);
        outerWire.rotation.y = Math.PI / 5;
        roseGroup.add(core, innerWire, outerWire);

        for (let m = 0; m < 4; m++) {
          const mote = new THREE.Mesh(moteGeo, moteMat);
          const a = (m / 4) * Math.PI * 2;
          mote.position.set(Math.cos(a) * 0.48, (m % 2 === 0 ? 1 : -1) * 0.14, Math.sin(a) * 0.48);
          roseGroup.add(mote);
          orbitMotes.push(mote);
        }
      }

      const baseLightIntensity = c.side === 'warm' ? 1.3 : 1.25;
      const light = new THREE.PointLight(
        c.side === 'warm' ? AMBER_HEX : CYAN_HEX,
        baseLightIntensity,
        11.0,
        1.9,
      );
      light.position.set(0, baseY + 0.32, 0);
      container.add(light);

      this.cornerBeacons.push({
        side: c.side,
        roseGroup,
        light,
        emissiveMaterials,
        wireMaterials,
        orbitMotes,
        baseY,
        phase: c.phase,
        baseLightIntensity,
      });
    }
  }

  private buildAmbientDustMotes(): void {
    const count = 240;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const baseXZ = new Float32Array(count * 2);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);

    const warmCol = new THREE.Color(AMBER_HEX);
    const coolCol = new THREE.Color(CYAN_HEX);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random distribution around the sanctum
      const r = 2.6 + Math.sqrt(((i * 73.13) % 100) / 100) * 9.8;
      const angle = ((i * 2.399963) % (Math.PI * 2)); // golden angle
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = 0.15 + ((i * 19.37) % 9.2);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      baseXZ[i * 2] = x;
      baseXZ[i * 2 + 1] = z;

      phases[i] = i * 0.61;
      speeds[i] = 0.14 + (i % 7) * 0.032;

      // Color blend strictly reflecting +Z warm amber vs -Z cyan dichotomy
      const warmMix = THREE.MathUtils.smoothstep(z, -2.8, 2.8);
      tmpCol.copy(coolCol).lerp(warmCol, warmMix);
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const tex = createSoftParticleTexture();
    this.ownedTextures.push(tex);

    const material = new THREE.PointsMaterial({
      size: 0.16,
      map: tex,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geo, material);
    points.name = 'AmbientDustMotes';
    this.group.add(points);

    this.dustMotes = {
      points,
      positions,
      baseXZ,
      phases,
      speeds,
      material,
    };
  }

  setQuality(quality: VisualQuality): void {
    if (this.disposed || this.quality === quality) return;
    this.quality = quality;

    const isHigh = quality === 'high' && this.reflectorEnabled;
    if (this.reflector) {
      this.reflector.visible = isHigh;
    }
    if (this.floorGlazeMaterial) {
      this.floorGlazeMaterial.transparent = isHigh;
      this.floorGlazeMaterial.opacity = isHigh ? 0.84 : 1.0;
      this.floorGlazeMaterial.roughness = isHigh ? 0.24 : 0.30;
      this.floorGlazeMaterial.metalness = isHigh ? 0.30 : 0.34;
      this.floorGlazeMaterial.needsUpdate = true;
    }
  }

  getQuality(): VisualQuality {
    return this.quality;
  }

  setArenaState(state: ArenaVisualState): void {
    this.targetState = {
      tension: THREE.MathUtils.clamp(state.tension, 0, 1),
      inCheck: state.inCheck,
      checkColor: state.checkColor,
      winner: state.winner,
    };
  }

  update(dt: number, elapsed: number): void {
    if (this.disposed) return;

    const clampedDt = Math.min(dt, 0.1);
    const lerpRate = 1.0 - Math.exp(-clampedDt * 2.8);

    // Smoothly track game tension & victory lighting balance
    this.currentTension = THREE.MathUtils.lerp(
      this.currentTension,
      this.targetState.tension,
      lerpRate,
    );

    const targetCheck = this.targetState.inCheck ? 1.0 : 0.0;
    this.currentCheckPulse = THREE.MathUtils.lerp(this.currentCheckPulse, targetCheck, lerpRate);

    let targetWarm = 1.0;
    let targetCool = 1.0;
    if (this.targetState.winner === 'w') {
      targetWarm = 1.48;
      targetCool = 0.2;
    } else if (this.targetState.winner === 'b') {
      targetWarm = 0.2;
      targetCool = 1.48;
    }
    this.currentWarmFactor = THREE.MathUtils.lerp(this.currentWarmFactor, targetWarm, lerpRate);
    this.currentCoolFactor = THREE.MathUtils.lerp(this.currentCoolFactor, targetCool, lerpRate);

    // 1. Volumetric light shafts
    for (const shaft of this.lightShafts) {
      const sideFactor = shaft.side === 'warm' ? this.currentWarmFactor : this.currentCoolFactor;
      shaft.material.uniforms.uTime.value = elapsed;
      shaft.material.uniforms.uIntensity.value =
        shaft.baseIntensity * sideFactor * (0.94 + 0.06 * Math.sin(elapsed * 0.7));
    }

    // 2. Low drifting stage smoke + subtle crimson pulse during check
    const checkWave = this.currentCheckPulse * (0.65 + 0.35 * Math.sin(elapsed * 5.2));
    for (const wisp of this.smokeWisps) {
      const sideFactor = wisp.side === 'warm' ? this.currentWarmFactor : this.currentCoolFactor;
      wisp.material.uniforms.uTime.value = elapsed * (1.0 + this.currentTension * 0.5);
      wisp.material.uniforms.uCheckMix.value = checkWave;
      wisp.material.uniforms.uOpacity.value =
        wisp.baseOpacity * (0.6 + 0.4 * Math.min(sideFactor, 1.2));
    }

    // Center crimson check rim atmosphere
    this.checkAtmosphereLight.intensity = checkWave * 4.8;

    // 3. Midline floor seam
    if (this.midlineSeamMaterial) {
      this.midlineSeamMaterial.uniforms.uTime.value = elapsed;
      this.midlineSeamMaterial.uniforms.uIntensity.value = 0.4 + this.currentTension * 0.25;
    }

    // 4. Orbiting 5-line luminous musical staff ribbons
    const orbitSpeed = 0.075 + this.currentTension * 0.16;
    this.ribbonAngle += clampedDt * orbitSpeed;
    this.ribbonOrbitGroup.rotation.y = this.ribbonAngle;
    this.ribbonOrbitGroup.position.y = Math.sin(elapsed * 0.4) * 0.18;

    // 5. Floating obsidian monolith shards on (-Z)
    if (this.floatingShardsMesh) {
      for (let i = 0; i < this.floatingShardStates.length; i++) {
        const s = this.floatingShardStates[i];
        this.shardDummy.position.set(
          s.basePos.x,
          s.basePos.y + Math.sin(elapsed * 0.8 + s.phase) * s.bobAmp,
          s.basePos.z,
        );
        this.shardDummy.rotation.set(
          s.baseRot.x + elapsed * s.rotSpeed * 0.35,
          s.baseRot.y + elapsed * s.rotSpeed,
          s.baseRot.z,
        );
        this.shardDummy.scale.copy(s.scale);
        this.shardDummy.updateMatrix();
        this.floatingShardsMesh.setMatrixAt(i, this.shardDummy.matrix);
      }
      this.floatingShardsMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.dataFilamentMaterial) {
      this.dataFilamentMaterial.opacity =
        (0.32 + 0.14 * Math.sin(elapsed * 1.9)) * this.currentCoolFactor;
    }

    // 6. 4 Floating Corner Rose Beacons
    for (const b of this.cornerBeacons) {
      const sideFactor = b.side === 'warm' ? this.currentWarmFactor : this.currentCoolFactor;
      const bob = Math.sin(elapsed * 1.35 + b.phase) * 0.065;
      b.roseGroup.position.y = b.baseY + bob;
      b.roseGroup.rotation.y = elapsed * (b.side === 'warm' ? 0.32 : -0.45) + b.phase;
      b.roseGroup.rotation.z = Math.sin(elapsed * 0.8 + b.phase) * 0.06;

      // Subtle organic flicker
      const flicker =
        0.92 +
        0.05 * Math.sin(elapsed * 6.3 + b.phase) +
        0.03 * Math.sin(elapsed * 11.7 + b.phase * 2.1);
      b.light.intensity = b.baseLightIntensity * sideFactor * flicker;

      for (const mat of b.emissiveMaterials) {
        const baseE = b.side === 'warm' ? 0.95 : 1.75;
        mat.emissiveIntensity = baseE * sideFactor * flicker;
      }
      for (const wMat of b.wireMaterials) {
        wMat.opacity = THREE.MathUtils.clamp(0.85 * sideFactor * flicker, 0.08, 1.0);
      }
      for (let m = 0; m < b.orbitMotes.length; m++) {
        const mote = b.orbitMotes[m];
        const a = elapsed * 1.15 + (m / b.orbitMotes.length) * Math.PI * 2 + b.phase;
        mote.position.set(
          Math.cos(a) * 0.48,
          Math.sin(elapsed * 2.1 + m) * 0.14,
          Math.sin(a) * 0.48,
        );
        mote.rotation.y = a * 1.5;
      }
    }

    // 7. Ambient Dust Motes
    if (this.dustMotes) {
      const { positions, baseXZ, phases, speeds, points, material } = this.dustMotes;
      const speedMult = 1.0 + this.currentTension * 1.1;
      const count = phases.length;
      for (let i = 0; i < count; i++) {
        const ix = i * 3;
        let y = positions[ix + 1] + clampedDt * speeds[i] * speedMult;
        if (y > 9.6) y = 0.15;
        const swirl = 0.22 + this.currentTension * 0.18;
        positions[ix] = baseXZ[i * 2] + Math.sin(elapsed * 0.42 + phases[i]) * swirl;
        positions[ix + 1] = y;
        positions[ix + 2] = baseXZ[i * 2 + 1] + Math.cos(elapsed * 0.37 + phases[i]) * swirl;
      }
      const posAttr = points.geometry.attributes.position as THREE.BufferAttribute;
      posAttr.needsUpdate = true;
      material.opacity = 0.62 + this.currentTension * 0.24;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();

    // Reflector needs explicit dispose() for renderTarget + material, AND geometry dispose!
    if (this.reflector) {
      const refGeo = this.reflector.geometry;
      const refMat = this.reflector.material;
      this.reflector.dispose();
      if (refGeo && !disposedGeos.has(refGeo)) {
        refGeo.dispose();
        disposedGeos.add(refGeo);
      }
      if (refMat && !Array.isArray(refMat)) {
        disposedMats.add(refMat);
      }
      this.reflector = null;
    }

    this.group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        obj.dispose();
      }
      const meshLike = obj as {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (meshLike.geometry && !disposedGeos.has(meshLike.geometry)) {
        meshLike.geometry.dispose();
        disposedGeos.add(meshLike.geometry);
      }
      if (meshLike.material) {
        const mats = Array.isArray(meshLike.material)
          ? meshLike.material
          : [meshLike.material];
        for (const mat of mats) {
          if (!mat || disposedMats.has(mat)) continue;
          const rec = mat as unknown as Record<string, unknown>;
          for (const slot of TEXTURE_SLOTS) {
            const tex = rec[slot];
            if (tex instanceof THREE.Texture && !disposedTexs.has(tex)) {
              tex.dispose();
              disposedTexs.add(tex);
            }
          }
          mat.dispose();
          disposedMats.add(mat);
        }
      }
    });

    for (const tex of this.ownedTextures) {
      if (!disposedTexs.has(tex)) {
        tex.dispose();
        disposedTexs.add(tex);
      }
    }
    this.ownedTextures = [];
    this.lightShafts = [];
    this.smokeWisps = [];
    this.cornerBeacons = [];
    this.floatingShardStates = [];
    this.floatingShardsMesh = null;
    this.dustMotes = null;
    this.group.clear();
  }
}
