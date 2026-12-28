import * as THREE from 'three';
import type { ChessColor, LegalMove, SquareName } from '../chess/types';
import { resolveAssetUrl } from '../utils/assetUrl';
import {
  BOARD_SIZE,
  SQUARE_SIZE,
  coordsToSquare,
  isLightSquare,
  squareToWorld,
} from './types';

const AMBER_HEX = 0xffb84d;
const GOLD_HEX = 0xc9a050;
const CYAN_HEX = 0x2ae6d5;
const LEGAL_CYAN_HEX = 0x38e8ff;
const CAPTURE_CRIMSON_HEX = 0xff4a38;
const CHECK_CRIMSON_HEX = 0xff2238;
const TRAINER_FROM_HEX = 0x34d399;
const TRAINER_TO_HEX = 0x10b981;
const TRAINER_TO_ACCENT_HEX = 0x6ee7b7;

const HIGHLIGHT_Y = 0.008;
const RIPPLE_Y = 0.011;
const RIPPLE_DURATION = 0.75;
const MAX_LEGAL_MARKERS = 32;
const RIPPLE_POOL_SIZE = 6;

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
] as const;

interface RippleEntry {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  active: boolean;
  age: number;
}

interface LegalMarkerEntry {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

function createBeveledTileBaseGeometry(): THREE.BufferGeometry {
  const bevelSize = 0.014;
  const bevelThickness = 0.014;
  const tileGap = 0.016;
  const innerHalf = (SQUARE_SIZE - tileGap) * 0.5 - bevelSize;

  const shape = new THREE.Shape();
  shape.moveTo(-innerHalf, -innerHalf);
  shape.lineTo(innerHalf, -innerHalf);
  shape.lineTo(innerHalf, innerHalf);
  shape.lineTo(-innerHalf, innerHalf);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.082,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness,
  });

  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const centerX = (geo.boundingBox.min.x + geo.boundingBox.max.x) * 0.5;
    const centerZ = (geo.boundingBox.min.z + geo.boundingBox.max.z) * 0.5;
    // Align top playable surface strictly to y = 0.0
    geo.translate(-centerX, -geo.boundingBox.max.y, -centerZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function createTileGeometryWithUVVariation(
  baseGeo: THREE.BufferGeometry,
  file: number,
  rank: number,
): THREE.BufferGeometry {
  const geo = baseGeo.clone();
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  // Deterministic per-tile offset + 90° rotation so 64 marble/obsidian tiles never repeat identically
  const seed = file * 17 + rank * 31;
  const rotSteps = (file * 3 + rank * 5) % 4;
  const offsetU = ((seed * 0.193) % 1.0);
  const offsetV = ((seed * 0.317) % 1.0);
  const uvScale = 0.52;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    let u = x / SQUARE_SIZE + 0.5;
    let v = z / SQUARE_SIZE + 0.5;

    if (rotSteps === 1) {
      const tmp = u;
      u = 1.0 - v;
      v = tmp;
    } else if (rotSteps === 2) {
      u = 1.0 - u;
      v = 1.0 - v;
    } else if (rotSteps === 3) {
      const tmp = u;
      u = v;
      v = 1.0 - tmp;
    }

    uv.setXY(i, u * uvScale + offsetU, v * uvScale + offsetV);
  }
  uv.needsUpdate = true;
  return geo;
}

function createFileEdgeCanvasTexture(
  labels: readonly string[],
  side: 'warm' | 'cool',
): THREE.CanvasTexture {
  const width = 1024;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);

    // Abstract glowing inlaid musical-line (warm) or harmonic waveform (cool), zero quotes/text
    ctx.save();
    if (side === 'warm') {
      ctx.strokeStyle = 'rgba(255, 184, 77, 0.34)';
      ctx.lineWidth = 1.3;
      for (let line = 0; line < 5; line++) {
        const baseY = 92 + (line - 2) * 5.2;
        ctx.beginPath();
        for (let x = 16; x <= width - 16; x += 12) {
          const u = x / width;
          const y = baseY + Math.sin(u * Math.PI * 6.0 + line * 0.25) * 3.2;
          if (x === 16) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(42, 230, 213, 0.38)';
      ctx.lineWidth = 1.5;
      for (let line = 0; line < 3; line++) {
        const baseY = 92 + (line - 1) * 8.0;
        ctx.beginPath();
        for (let x = 16; x <= width - 16; x += 6) {
          const u = x / width;
          const amp = 4.5 + 3.5 * Math.sin(u * Math.PI * 4.0);
          const y = baseY + Math.sin(u * Math.PI * 24.0 + line * 1.4) * amp * 0.55;
          if (x === 16) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    ctx.restore();

    // Understated antique-gold algebraic file labels centered over each square
    ctx.font = '600 42px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#d4b068';
    ctx.shadowColor = side === 'warm' ? 'rgba(255, 184, 77, 0.4)' : 'rgba(42, 230, 213, 0.35)';
    ctx.shadowBlur = 8;

    for (let i = 0; i < 8; i++) {
      const cx = ((i + 0.5) / 8) * width;
      ctx.fillText(labels[i], cx, 46);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createRankEdgeCanvasTexture(
  labels: readonly string[],
  warmOnBottom: boolean,
): THREE.CanvasTexture {
  const width = 128;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);

    // Split inlaid vertical border accent: warm amber on +Z half, cyan waveform on -Z half
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    if (warmOnBottom) {
      grad.addColorStop(0.0, 'rgba(42, 230, 213, 0.42)');
      grad.addColorStop(0.46, 'rgba(42, 230, 213, 0.34)');
      grad.addColorStop(0.54, 'rgba(255, 184, 77, 0.34)');
      grad.addColorStop(1.0, 'rgba(255, 184, 77, 0.42)');
    } else {
      grad.addColorStop(0.0, 'rgba(255, 184, 77, 0.42)');
      grad.addColorStop(0.46, 'rgba(255, 184, 77, 0.34)');
      grad.addColorStop(0.54, 'rgba(42, 230, 213, 0.34)');
      grad.addColorStop(1.0, 'rgba(42, 230, 213, 0.42)');
    }

    ctx.save();
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.5;
    for (let line = 0; line < 3; line++) {
      const baseX = 28 + line * 7;
      ctx.beginPath();
      for (let y = 16; y <= height - 16; y += 8) {
        const u = y / height;
        const isCool = warmOnBottom ? u < 0.5 : u > 0.5;
        const freq = isCool ? 26.0 : 8.0;
        const x = baseX + Math.sin(u * Math.PI * freq + line * 1.1) * (isCool ? 3.2 : 2.2);
        if (y === 16) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Understated antique-gold rank numerals centered beside each rank
    ctx.font = '600 42px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#d4b068';
    ctx.shadowColor = 'rgba(212, 176, 104, 0.35)';
    ctx.shadowBlur = 7;

    for (let i = 0; i < 8; i++) {
      const cy = ((i + 0.5) / 8) * height;
      ctx.fillText(labels[i], 82, cy);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createSquareHighlightMaterial(
  colorHex: number,
  mode: number,
  intensity: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uMode: { value: mode }, // 0: hover, 1: selected, 2: lastMove
      uIntensity: { value: intensity },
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
      uniform float uTime;
      uniform float uMode;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        vec2 p = abs(vUv - 0.5) * 2.0; // 0 at center, 1 at edge
        float edge = max(p.x, p.y);
        float minAxis = min(p.x, p.y);

        // Soft outer frame
        float border = smoothstep(0.76, 0.93, edge) * smoothstep(1.0, 0.94, edge);
        // Crisp corner brackets
        float cornerMask = smoothstep(0.45, 0.62, minAxis) * smoothstep(0.78, 0.91, edge) * smoothstep(1.0, 0.95, edge);
        float innerWash = smoothstep(0.95, 0.15, edge) * 0.22;

        float alpha = 0.0;
        if (uMode < 0.5) {
          // Hover: clean corner brackets + subtle rim
          float pulse = 0.85 + 0.15 * sin(uTime * 3.8);
          alpha = (border * 0.45 + cornerMask * 0.85 + innerWash * 0.45) * pulse;
        } else if (uMode < 1.5) {
          // Selected: bright pulsing full frame + inner radial energy
          float pulse = 0.82 + 0.18 * sin(uTime * 4.6);
          float ring = smoothstep(0.08, 0.0, abs(length(vUv - 0.5) - 0.34));
          alpha = (border * 0.95 + cornerMask * 0.7 + innerWash * 0.8 + ring * 0.45) * pulse;
        } else {
          // Last move: understated persistent frame
          alpha = border * 0.52 + innerWash * 0.55;
        }

        gl_FragColor = vec4(uColor, clamp(alpha * uIntensity, 0.0, 1.0));
      }
    `,
  });
}

function createLegalMoveMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uNormalColor: { value: new THREE.Color(LEGAL_CYAN_HEX) },
      uCaptureColor: { value: new THREE.Color(CAPTURE_CRIMSON_HEX) },
      uCaptureAccent: { value: new THREE.Color(AMBER_HEX) },
      uIsCapture: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uNormalColor;
      uniform vec3 uCaptureColor;
      uniform vec3 uCaptureAccent;
      uniform float uIsCapture;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        vec2 c = vUv - 0.5;
        float r = length(c);
        vec2 p = abs(c) * 2.0;

        if (uIsCapture < 0.5) {
          // Luminous azure-cyan pulsing ring + soft inner orb
          float pulse = 0.5 + 0.5 * sin(uTime * 3.6);
          float ringR = 0.24 + 0.025 * pulse;
          float ring = smoothstep(0.048, 0.008, abs(r - ringR));
          float dotCore = smoothstep(0.11, 0.02, r) * (0.48 + 0.24 * pulse);
          float halo = smoothstep(0.38, 0.12, r) * 0.22;
          float alpha = (ring * 0.85 + dotCore + halo) * 0.92;
          gl_FragColor = vec4(uNormalColor, clamp(alpha, 0.0, 1.0));
        } else {
          // Molten crimson-amber capture crosshair & outer target ring
          float pulse = 0.5 + 0.5 * sin(uTime * 5.8);
          float ringR = 0.37 + 0.02 * pulse;
          float ring = smoothstep(0.045, 0.008, abs(r - ringR));

          // 4 diagonal corner brackets
          float edge = max(p.x, p.y);
          float minAxis = min(p.x, p.y);
          float corner = smoothstep(0.50, 0.64, minAxis) * smoothstep(0.74, 0.88, edge) * smoothstep(0.98, 0.90, edge);

          // Subtle cardinal crosshair ticks
          float crossH = smoothstep(0.032, 0.008, abs(c.y)) * smoothstep(0.20, 0.28, abs(c.x)) * smoothstep(0.45, 0.36, abs(c.x));
          float crossV = smoothstep(0.032, 0.008, abs(c.x)) * smoothstep(0.20, 0.28, abs(c.y)) * smoothstep(0.45, 0.36, abs(c.y));
          float cross = max(crossH, crossV);

          float innerGlow = smoothstep(0.44, 0.06, r) * (0.28 + 0.14 * pulse);
          vec3 col = mix(uCaptureColor, uCaptureAccent, ring * 0.45 + cross * 0.55);
          float alpha = (ring * 0.92 + corner * 0.95 + cross * 0.85 + innerGlow) * (0.86 + 0.14 * pulse);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        }
      }
    `,
  });
}

function createCheckBeaconMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(CHECK_CRIMSON_HEX) },
      uTime: { value: 0 },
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
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float r = length(vUv - 0.5);
        float beat = 0.55 + 0.45 * sin(uTime * 7.2);
        float waveR = fract(uTime * 0.95) * 0.46;
        float expandingRing = smoothstep(0.055, 0.008, abs(r - waveR)) * (1.0 - waveR / 0.48);
        float core = smoothstep(0.48, 0.05, r) * (0.58 + 0.34 * beat);
        float outerBorder = smoothstep(0.38, 0.46, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)))
          * smoothstep(0.50, 0.46, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)));

        float alpha = clamp(core + expandingRing * 0.9 + outerBorder * 0.85 * beat, 0.0, 1.0);
        vec3 col = uColor * (1.1 + 0.45 * beat);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createTrainerHintMaterial(
  colorHex: number,
  accentHex: number,
  mode: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uAccent: { value: new THREE.Color(accentHex) },
      uTime: { value: 0 },
      uMode: { value: mode }, // 0: from ring, 1: to target beacon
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
      uniform vec3 uAccent;
      uniform float uTime;
      uniform float uMode;
      varying vec2 vUv;

      void main() {
        vec2 c = vUv - 0.5;
        float r = length(c);
        vec2 p = abs(c) * 2.0;
        float edge = max(p.x, p.y);
        float minAxis = min(p.x, p.y);

        float border = smoothstep(0.76, 0.92, edge) * smoothstep(1.0, 0.94, edge);
        float corner = smoothstep(0.46, 0.62, minAxis) * smoothstep(0.74, 0.90, edge) * smoothstep(1.0, 0.94, edge);

        if (uMode < 0.5) {
          // Soft emerald-gold pulsing ring around source piece
          float pulse = 0.72 + 0.28 * sin(uTime * 3.8);
          float ringR = 0.36 + 0.018 * sin(uTime * 3.8);
          float ring = smoothstep(0.052, 0.008, abs(r - ringR));
          float wash = smoothstep(0.46, 0.16, r) * 0.20;
          vec3 col = mix(uColor, uAccent, corner * 0.45 + border * 0.25);
          float alpha = (ring * 0.92 + corner * 0.75 + border * 0.38 + wash) * pulse;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        } else {
          // Bright emerald-gold pulsing destination beacon
          float pulse = 0.68 + 0.32 * sin(uTime * 5.0);
          float waveR = fract(uTime * 0.78) * 0.44;
          float waveRing = smoothstep(0.052, 0.008, abs(r - waveR)) * (1.0 - waveR / 0.46);
          float steadyRing = smoothstep(0.044, 0.008, abs(r - 0.26));
          float core = smoothstep(0.16, 0.02, r) * (0.62 + 0.28 * pulse);
          float halo = smoothstep(0.46, 0.08, r) * 0.32;
          vec3 col = mix(uColor, uAccent, clamp(core + waveRing * 0.6 + steadyRing * 0.4, 0.0, 1.0));
          float alpha = (core + steadyRing * 0.85 + waveRing * 0.9 + border * 0.78 + corner * 0.8 + halo) * (0.84 + 0.16 * pulse);
          gl_FragColor = vec4(col * 1.15, clamp(alpha, 0.0, 1.0));
        }
      }
    `,
  });
}

function createEchoRippleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(AMBER_HEX) },
      uProgress: { value: 0 },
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
      uniform float uProgress;
      varying vec2 vUv;

      void main() {
        float r = length(vUv - 0.5);
        // Ease-out expansion from pedestal radius outward across neighboring squares
        float eased = 1.0 - pow(max(1e-4, 1.0 - clamp(uProgress, 0.0, 1.0)), 2.4);
        float ringRadius = mix(0.09, 0.48, eased);
        float thickness = mix(0.024, 0.009, uProgress);
        float ring = smoothstep(thickness, 0.002, abs(r - ringRadius));
        float trail = smoothstep(ringRadius, max(0.0, ringRadius - 0.085), r) * step(r, ringRadius) * 0.35;
        float fade = (1.0 - smoothstep(0.25, 1.0, uProgress)) * smoothstep(0.0, 0.06, uProgress);

        float alpha = (ring * 1.15 + trail) * fade;
        gl_FragColor = vec4(uColor * 1.35, clamp(alpha, 0.0, 1.0));
      }
    `,
  });
}

export class ChessBoard3D {
  readonly group: THREE.Group;

  private pickableSquares: THREE.Mesh[] = [];
  private squareMeshes = new Map<SquareName, THREE.Mesh>();

  private hoverMesh!: THREE.Mesh;
  private hoverMaterial!: THREE.ShaderMaterial;

  private selectedMesh!: THREE.Mesh;
  private selectedMaterial!: THREE.ShaderMaterial;

  private lastMoveFromMesh!: THREE.Mesh;
  private lastMoveToMesh!: THREE.Mesh;
  private lastMoveMaterial!: THREE.ShaderMaterial;

  private checkMesh!: THREE.Mesh;
  private checkMaterial!: THREE.ShaderMaterial;

  private trainerFromMesh!: THREE.Mesh;
  private trainerFromMaterial!: THREE.ShaderMaterial;
  private trainerToMesh!: THREE.Mesh;
  private trainerToMaterial!: THREE.ShaderMaterial;

  private legalMarkers: LegalMarkerEntry[] = [];
  private ripples: RippleEntry[] = [];
  private nextRippleIdx = 0;

  private ownedTextures: THREE.Texture[] = [];
  private disposed = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'ChessBoard3D';

    const textures = this.loadBoardTextures();
    this.buildMonumentalPlinth(textures);
    this.buildSquares(textures);
    this.buildHighlightsAndRipples();
  }

  private loadBoardTextures(): {
    marbleAlbedo: THREE.Texture;
    marbleNormal: THREE.Texture;
    obsidianAlbedo: THREE.Texture;
    obsidianRoughness: THREE.Texture;
    obsidianNormal: THREE.Texture;
    goldRoughness: THREE.Texture;
  } {
    const loader = new THREE.TextureLoader();

    const loadTex = (path: string, isColor: boolean, repeat = 1): THREE.Texture => {
      const tex = loader.load(resolveAssetUrl(path));
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeat, repeat);
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = 8;
      this.ownedTextures.push(tex);
      return tex;
    };

    return {
      marbleAlbedo: loadTex('assets/textures/parchment_marble_albedo.webp', true),
      marbleNormal: loadTex('assets/textures/parchment_marble_normal.webp', false),
      obsidianAlbedo: loadTex('assets/textures/obsidian_stone_albedo.webp', true),
      obsidianRoughness: loadTex('assets/textures/obsidian_stone_roughness.webp', false),
      obsidianNormal: loadTex('assets/textures/obsidian_stone_normal.webp', false),
      goldRoughness: loadTex('assets/textures/antique_gold_roughness.webp', false, 3),
    };
  }

  private buildMonumentalPlinth(
    textures: ReturnType<ChessBoard3D['loadBoardTextures']>,
  ): void {
    const plinthGroup = new THREE.Group();
    plinthGroup.name = 'AltarPlinth';
    this.group.add(plinthGroup);

    const obsidianPlinthMat = new THREE.MeshStandardMaterial({
      color: 0x131720,
      map: textures.obsidianAlbedo,
      roughnessMap: textures.obsidianRoughness,
      normalMap: textures.obsidianNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.34,
      metalness: 0.36,
    });

    const groutBedMat = new THREE.MeshStandardMaterial({
      color: 0x090c12,
      roughness: 0.65,
      metalness: 0.25,
    });

    const antiqueGoldMat = new THREE.MeshStandardMaterial({
      color: GOLD_HEX,
      roughnessMap: textures.goldRoughness,
      roughness: 0.42,
      metalness: 0.88,
      emissive: new THREE.Color(AMBER_HEX),
      emissiveIntensity: 0.04,
    });

    const warmGlowStripMat = new THREE.MeshStandardMaterial({
      color: AMBER_HEX,
      emissive: new THREE.Color(AMBER_HEX),
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.3,
    });

    const coolGlowStripMat = new THREE.MeshStandardMaterial({
      color: CYAN_HEX,
      emissive: new THREE.Color(CYAN_HEX),
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.3,
    });

    // 1. Dark recessed grout bed directly beneath the 64 beveled squares
    const groutBed = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_SIZE + 0.06, 0.09, BOARD_SIZE + 0.06),
      groutBedMat,
    );
    groutBed.position.y = -0.072;
    groutBed.receiveShadow = true;
    plinthGroup.add(groutBed);

    // 2. Stepped altar tiers (y = -0.34 up to y = -0.012)
    // Upper frame deck holding labels & inlaid border
    const frameDeckSize = BOARD_SIZE + 1.32; // 10.28
    const upperDeck = new THREE.Mesh(
      new THREE.BoxGeometry(frameDeckSize, 0.18, frameDeckSize),
      obsidianPlinthMat,
    );
    upperDeck.position.y = -0.104; // top at -0.014, bottom at -0.194
    upperDeck.receiveShadow = true;
    upperDeck.castShadow = true;
    plinthGroup.add(upperDeck);

    // Lower wide monumental step resting on floor (y = -0.34)
    const lowerStepSize = BOARD_SIZE + 2.04; // 11.00
    const lowerStep = new THREE.Mesh(
      new THREE.BoxGeometry(lowerStepSize, 0.146, lowerStepSize),
      obsidianPlinthMat,
    );
    lowerStep.position.y = -0.267; // top at -0.194, bottom at -0.340
    lowerStep.receiveShadow = true;
    lowerStep.castShadow = true;
    plinthGroup.add(lowerStep);

    // 3. Brushed antique-gold chamfered perimeter trim rails (inner & outer)
    const addGoldPerimeter = (halfSpan: number, thickness: number, height: number, y: number) => {
      const length = halfSpan * 2 + thickness;
      const barH = new THREE.BoxGeometry(length, height, thickness);
      const barV = new THREE.BoxGeometry(thickness, height, length);

      const north = new THREE.Mesh(barH, antiqueGoldMat);
      north.position.set(0, y, -halfSpan);
      const south = new THREE.Mesh(barH, antiqueGoldMat);
      south.position.set(0, y, halfSpan);
      const west = new THREE.Mesh(barV, antiqueGoldMat);
      west.position.set(-halfSpan, y, 0);
      const east = new THREE.Mesh(barV, antiqueGoldMat);
      east.position.set(halfSpan, y, 0);

      plinthGroup.add(north, south, west, east);
    };

    const innerRimHalf = BOARD_SIZE * 0.5 + 0.045;
    const outerRimHalf = frameDeckSize * 0.5 + 0.01;
    addGoldPerimeter(innerRimHalf, 0.055, 0.028, -0.012);
    addGoldPerimeter(outerRimHalf, 0.075, 0.036, -0.022);

    // 4. Split glowing under-rim strip (+Z half warm amber, -Z half cyan)
    const underRimHalf = frameDeckSize * 0.5 + 0.025;
    const underRimY = -0.192;
    const stripThick = 0.036;
    const stripHeight = 0.026;

    // +Z full warm front strip
    const warmFront = new THREE.Mesh(
      new THREE.BoxGeometry(underRimHalf * 2 + stripThick, stripHeight, stripThick),
      warmGlowStripMat,
    );
    warmFront.position.set(0, underRimY, underRimHalf);

    // -Z full cool back strip
    const coolBack = new THREE.Mesh(
      new THREE.BoxGeometry(underRimHalf * 2 + stripThick, stripHeight, stripThick),
      coolGlowStripMat,
    );
    coolBack.position.set(0, underRimY, -underRimHalf);

    // Split left & right side strips (meeting cleanly at Z = 0)
    const halfSideGeo = new THREE.BoxGeometry(stripThick, stripHeight, underRimHalf);
    const warmLeft = new THREE.Mesh(halfSideGeo, warmGlowStripMat);
    warmLeft.position.set(-underRimHalf, underRimY, underRimHalf * 0.5);
    const warmRight = new THREE.Mesh(halfSideGeo, warmGlowStripMat);
    warmRight.position.set(underRimHalf, underRimY, underRimHalf * 0.5);

    const coolLeft = new THREE.Mesh(halfSideGeo, coolGlowStripMat);
    coolLeft.position.set(-underRimHalf, underRimY, -underRimHalf * 0.5);
    const coolRight = new THREE.Mesh(halfSideGeo, coolGlowStripMat);
    coolRight.position.set(underRimHalf, underRimY, -underRimHalf * 0.5);

    plinthGroup.add(warmFront, coolBack, warmLeft, warmRight, coolLeft, coolRight);

    // 5. Algebraic Coordinates (A-H, 1-8) + Abstract Musical-Line/Waveform Border Inlays
    const stripWidth = 0.54;
    const labelOffset = BOARD_SIZE * 0.5 + 0.35;
    const labelY = -0.011;

    // +Z (White side): A..H left-to-right, upright from White's camera
    const whiteFileTex = createFileEdgeCanvasTexture(
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
      'warm',
    );
    this.ownedTextures.push(whiteFileTex);
    const whiteFileStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD_SIZE, stripWidth),
      new THREE.MeshBasicMaterial({
        map: whiteFileTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    whiteFileStrip.rotation.x = -Math.PI / 2;
    whiteFileStrip.position.set(0, labelY, labelOffset);

    // -Z (Black side): H..A left-to-right after rotY = PI so A aligns with a8 and H with h8
    const blackFileTex = createFileEdgeCanvasTexture(
      ['H', 'G', 'F', 'E', 'D', 'C', 'B', 'A'],
      'cool',
    );
    this.ownedTextures.push(blackFileTex);
    const blackFileStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD_SIZE, stripWidth),
      new THREE.MeshBasicMaterial({
        map: blackFileTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    blackFileStrip.rotation.order = 'YXZ';
    blackFileStrip.rotation.x = -Math.PI / 2;
    blackFileStrip.rotation.y = Math.PI;
    blackFileStrip.position.set(0, labelY, -labelOffset);

    // -X (a-file side): 8..1 top(-Z) to bottom(+Z), upright from White's camera
    const westRankTex = createRankEdgeCanvasTexture(
      ['8', '7', '6', '5', '4', '3', '2', '1'],
      true,
    );
    this.ownedTextures.push(westRankTex);
    const westRankStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(stripWidth, BOARD_SIZE),
      new THREE.MeshBasicMaterial({
        map: westRankTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    westRankStrip.rotation.x = -Math.PI / 2;
    westRankStrip.position.set(-labelOffset, labelY, 0);

    // +X (h-file side): 1..8 top(+Z) to bottom(-Z) after rotY = PI, upright from Black's camera
    const eastRankTex = createRankEdgeCanvasTexture(
      ['1', '2', '3', '4', '5', '6', '7', '8'],
      false,
    );
    this.ownedTextures.push(eastRankTex);
    const eastRankStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(stripWidth, BOARD_SIZE),
      new THREE.MeshBasicMaterial({
        map: eastRankTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    eastRankStrip.rotation.order = 'YXZ';
    eastRankStrip.rotation.x = -Math.PI / 2;
    eastRankStrip.rotation.y = Math.PI;
    eastRankStrip.position.set(labelOffset, labelY, 0);

    plinthGroup.add(whiteFileStrip, blackFileStrip, westRankStrip, eastRankStrip);
  }

  private buildSquares(
    textures: ReturnType<ChessBoard3D['loadBoardTextures']>,
  ): void {
    const squaresGroup = new THREE.Group();
    squaresGroup.name = 'ChessSquares';
    this.group.add(squaresGroup);

    // Matte mid-tone stone separation: bright ivory White pieces pop off warm travertine,
    // and deep ink-obsidian + cyan Black pieces pop cleanly off matte charcoal-slate.
    // Omit low-roughness maps on tiles so true 0.74 / 0.64 matte shading eliminates overhead glare.
    const lightMarbleMat = new THREE.MeshStandardMaterial({
      color: 0xa89b86,
      map: textures.marbleAlbedo,
      normalMap: textures.marbleNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.74,
      metalness: 0.02,
    });

    const darkObsidianMat = new THREE.MeshStandardMaterial({
      color: 0x252d3a,
      normalMap: textures.obsidianNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.64,
      metalness: 0.08,
    });

    const baseGeo = createBeveledTileBaseGeometry();

    for (let rank = 0; rank < 8; rank++) {
      for (let file = 0; file < 8; file++) {
        const sqName = coordsToSquare(file, rank);
        const light = isLightSquare(file, rank);
        const tileGeo = createTileGeometryWithUVVariation(baseGeo, file, rank);

        const mesh = new THREE.Mesh(tileGeo, light ? lightMarbleMat : darkObsidianMat);
        const worldPos = squareToWorld(sqName, 0);
        mesh.position.set(worldPos.x, 0, worldPos.z);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.name = `Tile_${sqName}`;
        mesh.userData.square = sqName;
        mesh.userData.isLight = light;

        squaresGroup.add(mesh);
        this.pickableSquares.push(mesh);
        this.squareMeshes.set(sqName, mesh);
      }
    }

    baseGeo.dispose();
  }

  private buildHighlightsAndRipples(): void {
    const overlayGroup = new THREE.Group();
    overlayGroup.name = 'BoardHighlights';
    this.group.add(overlayGroup);

    const tilePlaneGeo = new THREE.PlaneGeometry(SQUARE_SIZE * 0.98, SQUARE_SIZE * 0.98);
    tilePlaneGeo.rotateX(-Math.PI / 2);

    // Hover highlight
    this.hoverMaterial = createSquareHighlightMaterial(0xddeeff, 0, 0.65);
    this.hoverMesh = new THREE.Mesh(tilePlaneGeo, this.hoverMaterial);
    this.hoverMesh.position.y = HIGHLIGHT_Y;
    this.hoverMesh.visible = false;
    this.hoverMesh.renderOrder = 3;
    overlayGroup.add(this.hoverMesh);

    // Selected square highlight
    this.selectedMaterial = createSquareHighlightMaterial(AMBER_HEX, 1, 0.95);
    this.selectedMesh = new THREE.Mesh(tilePlaneGeo, this.selectedMaterial);
    this.selectedMesh.position.y = HIGHLIGHT_Y + 0.001;
    this.selectedMesh.visible = false;
    this.selectedMesh.renderOrder = 4;
    overlayGroup.add(this.selectedMesh);

    // Last move highlights (from & to)
    this.lastMoveMaterial = createSquareHighlightMaterial(GOLD_HEX, 2, 0.55);
    this.lastMoveFromMesh = new THREE.Mesh(tilePlaneGeo, this.lastMoveMaterial);
    this.lastMoveFromMesh.position.y = HIGHLIGHT_Y - 0.001;
    this.lastMoveFromMesh.visible = false;
    this.lastMoveFromMesh.renderOrder = 2;

    this.lastMoveToMesh = new THREE.Mesh(tilePlaneGeo, this.lastMoveMaterial);
    this.lastMoveToMesh.position.y = HIGHLIGHT_Y - 0.001;
    this.lastMoveToMesh.visible = false;
    this.lastMoveToMesh.renderOrder = 2;
    overlayGroup.add(this.lastMoveFromMesh, this.lastMoveToMesh);

    // Check beacon
    this.checkMaterial = createCheckBeaconMaterial();
    this.checkMesh = new THREE.Mesh(tilePlaneGeo, this.checkMaterial);
    this.checkMesh.position.y = HIGHLIGHT_Y + 0.002;
    this.checkMesh.visible = false;
    this.checkMesh.renderOrder = 5;
    overlayGroup.add(this.checkMesh);

    // Opening Trainer from & to hint planes (kept separate from clearHighlights)
    this.trainerFromMaterial = createTrainerHintMaterial(
      TRAINER_FROM_HEX,
      GOLD_HEX,
      0,
    );
    this.trainerFromMesh = new THREE.Mesh(tilePlaneGeo, this.trainerFromMaterial);
    this.trainerFromMesh.position.y = HIGHLIGHT_Y + 0.002;
    this.trainerFromMesh.visible = false;
    this.trainerFromMesh.renderOrder = 5;

    this.trainerToMaterial = createTrainerHintMaterial(
      TRAINER_TO_HEX,
      TRAINER_TO_ACCENT_HEX,
      1,
    );
    this.trainerToMesh = new THREE.Mesh(tilePlaneGeo, this.trainerToMaterial);
    this.trainerToMesh.position.y = HIGHLIGHT_Y + 0.002;
    this.trainerToMesh.visible = false;
    this.trainerToMesh.renderOrder = 5;
    overlayGroup.add(this.trainerFromMesh, this.trainerToMesh);

    // Pooled legal move markers (32 covers any possible single-piece move count)
    for (let i = 0; i < MAX_LEGAL_MARKERS; i++) {
      const mat = createLegalMoveMaterial();
      const mesh = new THREE.Mesh(tilePlaneGeo, mat);
      mesh.position.y = HIGHLIGHT_Y + 0.0015;
      mesh.visible = false;
      mesh.renderOrder = 4;
      overlayGroup.add(mesh);
      this.legalMarkers.push({ mesh, material: mat });
    }

    // Pooled landing echo ripples
    const rippleGeo = new THREE.PlaneGeometry(SQUARE_SIZE * 3.4, SQUARE_SIZE * 3.4);
    rippleGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < RIPPLE_POOL_SIZE; i++) {
      const mat = createEchoRippleMaterial();
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.position.y = RIPPLE_Y;
      mesh.visible = false;
      mesh.renderOrder = 6;
      overlayGroup.add(mesh);
      this.ripples.push({
        mesh,
        material: mat,
        active: false,
        age: 0,
      });
    }
  }

  getPickableSquares(): THREE.Object3D[] {
    return this.pickableSquares;
  }

  setHoverSquare(square: SquareName | null): void {
    if (this.disposed) return;
    if (!square) {
      this.hoverMesh.visible = false;
      return;
    }
    const pos = squareToWorld(square, HIGHLIGHT_Y);
    this.hoverMesh.position.copy(pos);
    this.hoverMesh.visible = true;
  }

  setSelectedSquare(square: SquareName | null, color?: ChessColor): void {
    if (this.disposed) return;
    if (!square) {
      this.selectedMesh.visible = false;
      return;
    }
    const pos = squareToWorld(square, HIGHLIGHT_Y + 0.001);
    this.selectedMesh.position.copy(pos);
    const hex = color === 'b' ? CYAN_HEX : AMBER_HEX;
    (this.selectedMaterial.uniforms.uColor.value as THREE.Color).setHex(hex);
    this.selectedMesh.visible = true;
  }

  setLegalMoves(moves: LegalMove[]): void {
    if (this.disposed) return;
    // Deduplicate destination squares (e.g., 4 promotion moves to the same target square)
    const uniqueTargets = new Map<SquareName, boolean>();
    for (const move of moves) {
      const isCapture = Boolean(move.captured) || move.isEnPassant;
      const existing = uniqueTargets.get(move.to);
      uniqueTargets.set(move.to, existing || isCapture);
    }

    let idx = 0;
    for (const [sq, isCapture] of uniqueTargets.entries()) {
      if (idx >= this.legalMarkers.length) break;
      const entry = this.legalMarkers[idx++];
      const pos = squareToWorld(sq, HIGHLIGHT_Y + 0.0015);
      entry.mesh.position.copy(pos);
      entry.material.uniforms.uIsCapture.value = isCapture ? 1.0 : 0.0;
      entry.mesh.visible = true;
    }

    for (; idx < this.legalMarkers.length; idx++) {
      this.legalMarkers[idx].mesh.visible = false;
    }
  }

  setLastMove(from: SquareName | null, to: SquareName | null): void {
    if (this.disposed) return;
    if (from) {
      this.lastMoveFromMesh.position.copy(squareToWorld(from, HIGHLIGHT_Y - 0.001));
      this.lastMoveFromMesh.visible = true;
    } else {
      this.lastMoveFromMesh.visible = false;
    }

    if (to) {
      this.lastMoveToMesh.position.copy(squareToWorld(to, HIGHLIGHT_Y - 0.001));
      this.lastMoveToMesh.visible = true;
    } else {
      this.lastMoveToMesh.visible = false;
    }
  }

  setCheckSquare(square: SquareName | null): void {
    if (this.disposed) return;
    if (!square) {
      this.checkMesh.visible = false;
      return;
    }
    this.checkMesh.position.copy(squareToWorld(square, HIGHLIGHT_Y + 0.002));
    this.checkMesh.visible = true;
  }

  public setTrainerHint(from: SquareName | null, to: SquareName | null): void {
    if (this.disposed) return;
    if (from) {
      this.trainerFromMesh.position.copy(squareToWorld(from, HIGHLIGHT_Y + 0.002));
      this.trainerFromMesh.visible = true;
    } else {
      this.trainerFromMesh.visible = false;
    }

    if (to) {
      this.trainerToMesh.position.copy(squareToWorld(to, HIGHLIGHT_Y + 0.002));
      this.trainerToMesh.visible = true;
    } else {
      this.trainerToMesh.visible = false;
    }
  }

  public clearTrainerHint(): void {
    this.setTrainerHint(null, null);
  }

  clearHighlights(): void {
    this.setHoverSquare(null);
    this.setSelectedSquare(null);
    this.setLegalMoves([]);
    this.setLastMove(null, null);
    this.setCheckSquare(null);
  }

  triggerRipple(square: SquareName, color: ChessColor): void {
    if (this.disposed) return;
    const entry = this.ripples[this.nextRippleIdx];
    this.nextRippleIdx = (this.nextRippleIdx + 1) % this.ripples.length;

    const pos = squareToWorld(square, RIPPLE_Y);
    entry.mesh.position.copy(pos);
    (entry.material.uniforms.uColor.value as THREE.Color).setHex(
      color === 'w' ? AMBER_HEX : CYAN_HEX,
    );
    entry.material.uniforms.uProgress.value = 0;
    entry.active = true;
    entry.age = 0;
    entry.mesh.visible = true;
  }

  update(dt: number, elapsed: number): void {
    if (this.disposed) return;
    const clampedDt = Math.min(dt, 0.1);

    this.hoverMaterial.uniforms.uTime.value = elapsed;
    this.selectedMaterial.uniforms.uTime.value = elapsed;
    this.lastMoveMaterial.uniforms.uTime.value = elapsed;
    this.checkMaterial.uniforms.uTime.value = elapsed;
    if (this.trainerFromMesh.visible) {
      this.trainerFromMaterial.uniforms.uTime.value = elapsed;
    }
    if (this.trainerToMesh.visible) {
      this.trainerToMaterial.uniforms.uTime.value = elapsed;
    }

    for (const marker of this.legalMarkers) {
      if (marker.mesh.visible) {
        marker.material.uniforms.uTime.value = elapsed;
      }
    }

    for (const ripple of this.ripples) {
      if (!ripple.active) continue;
      ripple.age += clampedDt;
      const progress = ripple.age / RIPPLE_DURATION;
      if (progress >= 1.0) {
        ripple.active = false;
        ripple.mesh.visible = false;
        ripple.material.uniforms.uProgress.value = 1.0;
      } else {
        ripple.material.uniforms.uProgress.value = progress;
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();

    this.group.traverse((obj) => {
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
    this.pickableSquares = [];
    this.squareMeshes.clear();
    this.legalMarkers = [];
    this.ripples = [];
    this.group.clear();
  }
}
