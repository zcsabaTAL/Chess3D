export type ThemeId = 'white' | 'black';

export type PieceType = 'pawn' | 'rook' | 'knight' | 'bishop' | 'queen' | 'king';

export type AnimationName = 'idle' | 'move' | 'attack' | 'shatter';

export type ViewMode = 'single' | 'pair';

export type LoadingStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ManifestBBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  width: number;
  height: number;
  depth: number;
}

export interface ManifestTheme {
  id: ThemeId;
  label: string;
}

export interface ManifestPiece {
  id: string;
  theme: ThemeId;
  pieceType: PieceType;
  label: string;
  themeLabel: string;
  modelPath: string;
  conceptPath: string;
  fileSizeBytes: number;
  triangleCount: number;
  jointCount: number;
  animations: AnimationName[];
  bbox: ManifestBBox;
}

export interface AssetManifest {
  version: number;
  generatedAt: string;
  themes: ManifestTheme[];
  pieceOrder: PieceType[];
  pieces: ManifestPiece[];
}

export interface RuntimeBBox {
  minY: number;
  maxY: number;
  width: number;
  height: number;
  depth: number;
}

export interface InspectorOptions {
  showSkeleton: boolean;
  wireframe: boolean;
  bloom: boolean;
  showBoardTile: boolean;
  showAxes: boolean;
  autoRotate: boolean;
  loopAll: boolean;
}

export interface InspectorTelemetry {
  status: LoadingStatus;
  errorMessage: string | null;
  errorCount: number;
  viewMode: ViewMode;
  activePieceId: string;
  pairedPieceIds: string[];
  activeAnimation: AnimationName;
  isPaused: boolean;
  triangleCount: number;
  meshCount: number;
  boneCount: number;
  materialCount: number;
  textureCount: number;
  loadedClips: string[];
  bbox: RuntimeBBox | null;
  fps: number;
}

export interface InspectorSelection {
  theme: ThemeId;
  pieceType: PieceType;
  viewMode: ViewMode;
  animation: AnimationName;
}

export interface InspectorUIHandlers {
  onSelectTheme: (theme: ThemeId) => void;
  onSelectPiece: (pieceType: PieceType) => void;
  onToggleViewMode: () => void;
  onPlayAnimation: (animation: AnimationName, forceReplay?: boolean) => void;
  onToggleLoopAll: () => void;
  onTogglePause: () => void;
  onToggleSkeleton: () => void;
  onToggleWireframe: () => void;
  onToggleBloom: () => void;
  onToggleBoardTile: () => void;
  onToggleAxes: () => void;
  onToggleAutoRotate: () => void;
  onResetCamera: () => void;
}

export const PIECE_ORDER: readonly PieceType[] = [
  'pawn',
  'rook',
  'knight',
  'bishop',
  'queen',
  'king',
] as const;

export const ANIMATION_ORDER: readonly AnimationName[] = [
  'idle',
  'move',
  'attack',
  'shatter',
] as const;
