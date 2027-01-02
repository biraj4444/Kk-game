export type GameMode = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type CharacterGender = 'man' | 'woman';

export type DressCodeId =
  | 'tactical'
  | 'urban'
  | 'ranger'
  | 'formal'
  | 'cyber'
  | 'crimson'
  | 'arctic'
  | 'desert';

export type WeaponId = 'pistol' | 'rifle' | 'shotgun' | 'sniper';

export type MissionPhase = 'investigate' | 'shadow' | 'ambush' | 'cleared';

export interface DressCodeSpec {
  id: DressCodeId;
  label: string;
  description: string;
  swatch: string;
  jacketColor: number;
  shirtColor: number;
  pantsColor: number;
  bootsColor: number;
  accentColor: number;
  vestColor?: number;
  jacketRoughness: number;
  pantsRoughness: number;
  hasVest: boolean;
  hasCoatTail: boolean;
  hasPack: boolean;
  hasScarf: boolean;
}

export const DRESS_CODES: Record<DressCodeId, DressCodeSpec> = {
  tactical: {
    id: 'tactical',
    label: 'Tactical',
    description: 'Armored vest & combat fatigues',
    swatch: '#3a4650',
    jacketColor: 0x2a333b,
    shirtColor: 0x1b2126,
    pantsColor: 0x232b32,
    bootsColor: 0x121416,
    accentColor: 0x8b6f4e,
    vestColor: 0x1c2125,
    jacketRoughness: 0.78,
    pantsRoughness: 0.85,
    hasVest: true,
    hasCoatTail: false,
    hasPack: true,
    hasScarf: false,
  },
  urban: {
    id: 'urban',
    label: 'Urban Shadow',
    description: 'Leather trench & street denim',
    swatch: '#3f2e25',
    jacketColor: 0x241d1a,
    shirtColor: 0x3b4248,
    pantsColor: 0x1e2c3d,
    bootsColor: 0x161414,
    accentColor: 0x8c3a2b,
    jacketRoughness: 0.42,
    pantsRoughness: 0.9,
    hasVest: false,
    hasCoatTail: true,
    hasPack: false,
    hasScarf: true,
  },
  ranger: {
    id: 'ranger',
    label: 'Forest Ranger',
    description: 'Olive parka & trail harness',
    swatch: '#46543a',
    jacketColor: 0x3c4a32,
    shirtColor: 0x625641,
    pantsColor: 0x4b4333,
    bootsColor: 0x2a1f18,
    accentColor: 0xc28a3d,
    vestColor: 0x4a3d2b,
    jacketRoughness: 0.86,
    pantsRoughness: 0.9,
    hasVest: true,
    hasCoatTail: false,
    hasPack: true,
    hasScarf: false,
  },
  formal: {
    id: 'formal',
    label: 'Night Formal',
    description: 'Tailored dark suit & overcoat',
    swatch: '#232833',
    jacketColor: 0x181c24,
    shirtColor: 0xcfd6dc,
    pantsColor: 0x14171f,
    bootsColor: 0x0c0e11,
    accentColor: 0x992626,
    jacketRoughness: 0.62,
    pantsRoughness: 0.66,
    hasVest: false,
    hasCoatTail: true,
    hasPack: false,
    hasScarf: false,
  },
  cyber: {
    id: 'cyber',
    label: 'Neon Cyber',
    description: 'Stealth tech shell & cyan accents',
    swatch: '#06b6d4',
    jacketColor: 0x111827,
    shirtColor: 0x0891b2,
    pantsColor: 0x0f172a,
    bootsColor: 0x050911,
    accentColor: 0x22d3ee,
    vestColor: 0x162233,
    jacketRoughness: 0.34,
    pantsRoughness: 0.48,
    hasVest: true,
    hasCoatTail: false,
    hasPack: true,
    hasScarf: false,
  },
  crimson: {
    id: 'crimson',
    label: 'Crimson Spec',
    description: 'Blood-red armor coat & gold trim',
    swatch: '#b91c1c',
    jacketColor: 0x7f1d1d,
    shirtColor: 0x171416,
    pantsColor: 0x1c191c,
    bootsColor: 0x0e0b0d,
    accentColor: 0xf59e0b,
    vestColor: 0x271519,
    jacketRoughness: 0.5,
    pantsRoughness: 0.72,
    hasVest: true,
    hasCoatTail: true,
    hasPack: false,
    hasScarf: false,
  },
  arctic: {
    id: 'arctic',
    label: 'Arctic Ghost',
    description: 'Snow-white parka & ice trim',
    swatch: '#e2e8f0',
    jacketColor: 0xdbe3ec,
    shirtColor: 0x475569,
    pantsColor: 0x9aa9b8,
    bootsColor: 0x1e293b,
    accentColor: 0x38bdf8,
    vestColor: 0x64748b,
    jacketRoughness: 0.76,
    pantsRoughness: 0.82,
    hasVest: true,
    hasCoatTail: false,
    hasPack: true,
    hasScarf: true,
  },
  desert: {
    id: 'desert',
    label: 'Desert Mirage',
    description: 'Sand-tan field jacket & bronze vest',
    swatch: '#c29b61',
    jacketColor: 0xb08d57,
    shirtColor: 0x5f513b,
    pantsColor: 0x786246,
    bootsColor: 0x3a2b1c,
    accentColor: 0xd97706,
    vestColor: 0x524833,
    jacketRoughness: 0.88,
    pantsRoughness: 0.9,
    hasVest: true,
    hasCoatTail: false,
    hasPack: true,
    hasScarf: true,
  },
};

export const DRESS_CODE_LIST: DressCodeSpec[] = [
  DRESS_CODES.tactical,
  DRESS_CODES.urban,
  DRESS_CODES.ranger,
  DRESS_CODES.formal,
  DRESS_CODES.cyber,
  DRESS_CODES.crimson,
  DRESS_CODES.arctic,
  DRESS_CODES.desert,
];

export type CarColorId =
  | 'factory'
  | 'midnight'
  | 'crimson'
  | 'cyan'
  | 'stealth'
  | 'toxic'
  | 'gold'
  | 'arctic';

export interface CarColorSpec {
  id: CarColorId;
  label: string;
  swatch: string;
  hex: number | null; // null = keep each car's factory paint
  metalness?: number;
  roughness?: number;
}

export const CAR_COLOR_LIST: CarColorSpec[] = [
  { id: 'factory', label: 'Factory', swatch: '#526275', hex: null },
  { id: 'midnight', label: 'Midnight Blue', swatch: '#1d4ed8', hex: 0x1e40af, metalness: 0.88, roughness: 0.16 },
  { id: 'crimson', label: 'Crimson Red', swatch: '#dc2626', hex: 0x991b1b, metalness: 0.84, roughness: 0.18 },
  { id: 'cyan', label: 'Neon Cyan', swatch: '#06b6d4', hex: 0x0891b2, metalness: 0.82, roughness: 0.14 },
  { id: 'stealth', label: 'Matte Black', swatch: '#171717', hex: 0x14171a, metalness: 0.45, roughness: 0.52 },
  { id: 'toxic', label: 'Toxic Lime', swatch: '#65a30d', hex: 0x4d7c0f, metalness: 0.78, roughness: 0.2 },
  { id: 'gold', label: 'Desert Gold', swatch: '#d97706', hex: 0xb45309, metalness: 0.92, roughness: 0.18 },
  { id: 'arctic', label: 'Arctic White', swatch: '#e5e7eb', hex: 0xe2e8f0, metalness: 0.65, roughness: 0.2 },
];

export type GunSkinId =
  | 'factory'
  | 'gold'
  | 'arctic'
  | 'crimson'
  | 'cyber'
  | 'desert'
  | 'emerald'
  | 'chrome';

export interface GunSkinSpec {
  id: GunSkinId;
  label: string;
  swatch: string;
  color: number | null; // null = default weapon metals
  emissive?: number;
  emissiveIntensity?: number;
  metalness?: number;
  roughness?: number;
}

export const GUN_SKIN_LIST: GunSkinSpec[] = [
  { id: 'factory', label: 'Factory', swatch: '#475569', color: null },
  { id: 'gold', label: 'Gold Luxe', swatch: '#eab308', color: 0xd9a429, metalness: 0.94, roughness: 0.2 },
  { id: 'arctic', label: 'Arctic', swatch: '#cbd5e1', color: 0xcbd5e1, metalness: 0.45, roughness: 0.48 },
  { id: 'crimson', label: 'Crimson', swatch: '#b91c1c', color: 0x991b1b, metalness: 0.72, roughness: 0.28 },
  { id: 'cyber', label: 'Cyber Neon', swatch: '#06b6d4', color: 0x164e63, emissive: 0x06b6d4, emissiveIntensity: 0.45, metalness: 0.8, roughness: 0.22 },
  { id: 'desert', label: 'Desert Tan', swatch: '#a8895f', color: 0xa8895f, metalness: 0.3, roughness: 0.78 },
  { id: 'emerald', label: 'Emerald Ops', swatch: '#059669', color: 0x065f46, metalness: 0.76, roughness: 0.28 },
  { id: 'chrome', label: 'Obsidian Chrome', swatch: '#64748b', color: 0x94a3b8, metalness: 0.98, roughness: 0.12 },
];

const STYLE_KEY = 'hidden_underworld_style_v1';

export function loadStylePrefs(): { carColor: CarColorId; gunSkin: GunSkinId } {
  try {
    const raw = localStorage.getItem(STYLE_KEY);
    if (!raw) return { carColor: 'factory', gunSkin: 'factory' };
    const p = JSON.parse(raw) as Partial<{ carColor: CarColorId; gunSkin: GunSkinId }>;
    const validCar = CAR_COLOR_LIST.some((c) => c.id === p.carColor) ? p.carColor! : 'factory';
    const validGun = GUN_SKIN_LIST.some((g) => g.id === p.gunSkin) ? p.gunSkin! : 'factory';
    return { carColor: validCar, gunSkin: validGun };
  } catch {
    return { carColor: 'factory', gunSkin: 'factory' };
  }
}

export function saveStylePrefs(prefs: { carColor: CarColorId; gunSkin: GunSkinId }): void {
  try {
    localStorage.setItem(STYLE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export interface WeaponSpec {
  id: WeaponId;
  slot: number;
  label: string;
  shortLabel: string;
  damage: number;
  headshotMult: number;
  fireRate: number; // shots per second
  reloadTime: number; // seconds
  magSize: number;
  maxReserve: number;
  pellets: number;
  spreadHip: number; // radians
  spreadAds: number; // radians
  range: number;
  recoilKick: number;
  adsFov: number;
  noiseRadius: number;
  isAuto: boolean;
  hasScope: boolean;
  sightType: 'iron' | 'reflex' | 'ghost' | 'sniper';
  muzzleLength: number;
  moveSpeedMult: number;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    slot: 1,
    label: '9mm Tactical',
    shortLabel: '9MM',
    damage: 28,
    headshotMult: 2.2,
    fireRate: 4.5,
    reloadTime: 1.15,
    magSize: 15,
    maxReserve: 90,
    pellets: 1,
    spreadHip: 0.014,
    spreadAds: 0.004,
    range: 85,
    recoilKick: 0.018,
    adsFov: 52,
    noiseRadius: 20, // Suppressed sidearm
    isAuto: false,
    hasScope: false,
    sightType: 'iron',
    muzzleLength: 0.34,
    moveSpeedMult: 1.0,
  },
  rifle: {
    id: 'rifle',
    slot: 2,
    label: 'M4A1 Carbine',
    shortLabel: 'M4A1',
    damage: 25,
    headshotMult: 2.1,
    fireRate: 9.2,
    reloadTime: 1.75,
    magSize: 30,
    maxReserve: 120,
    pellets: 1,
    spreadHip: 0.026,
    spreadAds: 0.0038,
    range: 135,
    recoilKick: 0.018,
    adsFov: 40,
    noiseRadius: 68,
    isAuto: true,
    hasScope: false,
    sightType: 'reflex',
    muzzleLength: 0.72,
    moveSpeedMult: 0.94,
  },
  shotgun: {
    id: 'shotgun',
    slot: 3,
    label: 'M870 Breach',
    shortLabel: 'M870',
    damage: 17,
    headshotMult: 1.65,
    fireRate: 1.35,
    reloadTime: 2.1,
    magSize: 8,
    maxReserve: 32,
    pellets: 6,
    spreadHip: 0.072,
    spreadAds: 0.036,
    range: 38,
    recoilKick: 0.052,
    adsFov: 50,
    noiseRadius: 82,
    isAuto: false,
    hasScope: false,
    sightType: 'ghost',
    muzzleLength: 0.74,
    moveSpeedMult: 0.92,
  },
  sniper: {
    id: 'sniper',
    slot: 4,
    label: 'M24 Big-Scope',
    shortLabel: 'SNIPER',
    damage: 115,
    headshotMult: 2.8,
    fireRate: 0.85,
    reloadTime: 2.2,
    magSize: 5,
    maxReserve: 25,
    pellets: 1,
    spreadHip: 0.042,
    spreadAds: 0.0002,
    range: 280,
    recoilKick: 0.052,
    adsFov: 12,
    noiseRadius: 115,
    isAuto: false,
    hasScope: true,
    sightType: 'sniper',
    muzzleLength: 0.98,
    moveSpeedMult: 0.86,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'rifle', 'shotgun', 'sniper'];

export type ActionState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'crouch_idle'
  | 'crouch_walk'
  | 'jump'
  | 'aim'
  | 'shoot'
  | 'reload'
  | 'melee'
  | 'throw_grenade'
  | 'heal'
  | 'drive'
  | 'interact'
  | 'death';

export const ACTION_STATE_LIST: { id: ActionState; label: string; group: 'locomotion' | 'combat' | 'activity' }[] = [
  { id: 'idle', label: 'Idle', group: 'locomotion' },
  { id: 'walk', label: 'Walk', group: 'locomotion' },
  { id: 'run', label: 'Run', group: 'locomotion' },
  { id: 'sprint', label: 'Sprint', group: 'locomotion' },
  { id: 'crouch_idle', label: 'Crouch Idle', group: 'locomotion' },
  { id: 'crouch_walk', label: 'Crouch Walk', group: 'locomotion' },
  { id: 'jump', label: 'Jump', group: 'locomotion' },
  { id: 'aim', label: 'Aim', group: 'combat' },
  { id: 'shoot', label: 'Shoot', group: 'combat' },
  { id: 'reload', label: 'Reload', group: 'combat' },
  { id: 'melee', label: 'Melee', group: 'combat' },
  { id: 'throw_grenade', label: 'Throw', group: 'combat' },
  { id: 'heal', label: 'Heal', group: 'activity' },
  { id: 'drive', label: 'Drive', group: 'activity' },
  { id: 'interact', label: 'Interact', group: 'activity' },
  { id: 'death', label: 'Death', group: 'activity' },
];

export interface AnimationSettings {
  enableRetargeting: boolean;
  preferUploadedClips: boolean;
  playbackSpeed: number;
  blendDuration: number;
  stripRootMotion: boolean;
  activePackId: string | null;
}

export const DEFAULT_ANIMATION_SETTINGS: AnimationSettings = {
  enableRetargeting: true,
  preferUploadedClips: true,
  playbackSpeed: 1.0,
  blendDuration: 0.16,
  stripRootMotion: true,
  activePackId: null,
};

export interface SharedAnimPackRecord {
  id: string;
  name: string;
  sizeBytes: number;
  clipNames: string[];
  mappedActions: Partial<Record<ActionState, string>>;
  uploadedAt: number;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'enemy' | 'supplier' | 'civilian' | 'animal' | 'loot' | 'objective' | 'box' | 'vehicle' | 'teammate';
  alert?: boolean;
}

export interface HudSnapshot {
  mode: GameMode;
  health: number;
  maxHealth: number;
  armor: number;
  stamina: number;
  weapon: WeaponId;
  ammoInMag: Record<WeaponId, number>;
  ammoReserve: Record<WeaponId, number>;
  reloading: boolean;
  reloadProgress: number;
  isAds: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  phase: MissionPhase;
  objectiveLabel: string;
  objectiveDistance: number;
  objectiveBearing: number; // radians relative to camera forward (-PI..PI)
  enemiesAlive: number;
  enemiesTotal: number;
  kills: number;
  headshots: number;
  score: number;
  intelCollected: number;
  suspicion: number; // 0..1 when shadowing supplier
  supplierSpotted: boolean;
  supplierDistance: number;
  zoneName: string;
  promptText: string | null;
  damageFlash: number; // 0..1
  hitMarker: number; // 0..1
  hitMarkerKill: boolean;
  crosshairSpread: number; // px offset
  muted: boolean;
  gender: CharacterGender;
  dressCode: DressCodeId;
  bestScore: number;
  bestTime: number | null;
  elapsedTime: number;
  stealthBonus: boolean;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  minimapEntities: MinimapEntity[];
  bannerText: string | null;
  cameraMode: 'fpp' | 'tpp';
  timeOfDay: 'day' | 'twilight' | 'night';
  level: number;
  levelName?: string;
  coins: number;
  levelRewardCoins: number;
  medkits: number;
  grenades: number;
  boxesCollected: number;
  boxesTotal: number;
  inVehicle: boolean;
  vehicleSpeedKmh: number;
  vehicleName: string | null;
  vehicleFlying?: boolean;
  vehicleAltitude?: number;
  isUnderground: boolean;
  activeAction?: ActionState;
  coopStatus?: 'connecting' | 'connected' | 'offline';
  coopRoom?: string;
  coopOnlineCount?: number;
  coopEnemiesDefeated?: number;
}

export interface HeroAppearance {
  gender: CharacterGender;
  dressCode: DressCodeId;
}

export interface ControlsInput {
  moveX: number; // -1..1 (right)
  moveY: number; // -1..1 (forward positive)
  sprint: boolean;
  crouch: boolean;
  ads: boolean;
  firing: boolean;
}

export interface PersistentRecords {
  bestScore: number;
  bestKills: number;
  bestTime: number | null;
  coins: number;
  highestLevel: number;
}

export const STORAGE_KEY = 'hidden_underworld_records_v1';

export function loadRecords(): PersistentRecords {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { bestScore: 0, bestKills: 0, bestTime: null, coins: 0, highestLevel: 1 };
    const parsed = JSON.parse(raw) as Partial<PersistentRecords>;
    return {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      bestKills: typeof parsed.bestKills === 'number' ? parsed.bestKills : 0,
      bestTime: typeof parsed.bestTime === 'number' ? parsed.bestTime : null,
      coins: typeof parsed.coins === 'number' ? parsed.coins : 0,
      highestLevel: typeof parsed.highestLevel === 'number' ? Math.max(1, parsed.highestLevel) : 1,
    };
  } catch {
    return { bestScore: 0, bestKills: 0, bestTime: null, coins: 0, highestLevel: 1 };
  }
}

export function saveRecords(rec: PersistentRecords): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
  } catch {
    // ignore storage quota errors
  }
}

export type ModCategory = 'map' | 'character' | 'graphics' | 'gameplay';

export interface ModFileRecord {
  id: string;
  name: string;
  category: ModCategory;
  code: string;
  enabled: boolean;
  description: string;
  updatedAt: number;
  teleportTarget?: { x: number; z: number; label: string };
}

export interface ModRuntimeStatus {
  id: string;
  status: 'active' | 'disabled' | 'error';
  error?: string;
  logs: string[];
  colliderCount: number;
  meshCount: number;
}

export type ModelFormatId = 'glb' | 'gltf' | 'fbx' | 'obj' | 'stl' | 'ply' | 'dae' | 'zip' | 'unknown';

export interface ModelDiagnosticsSummary {
  format: ModelFormatId;
  detectedExtensions: string[];
  decodersUsed: string[];
  meshCount: number;
  vertexCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
  animationCount: number;
  animationNames: string[];
  originalDimensions: [number, number, number];
  warnings: string[];
  missingAssets: string[];
  companionCount: number;
  generator?: string;
}

export interface CustomModelRecord {
  id: string;
  name: string;
  sizeBytes: number;
  scale: number;
  yOffset: number;
  yawOffsetDeg: number;
  uploadedAt: number;
  target: 'hero';
  format?: ModelFormatId;
  mainFileName?: string;
  revision?: number;
  companionFiles?: string[];
  diagnostics?: ModelDiagnosticsSummary;
}

export interface GraphicsOverrides {
  exposure: number;
  fogDensity: number;
  sunIntensity: number;
  hemiIntensity: number;
  bloomStrength: number;
  grainStrength: number;
  vignetteStrength: number;
  fogColor: string;
}

export const DEFAULT_GRAPHICS_OVERRIDES: GraphicsOverrides = {
  exposure: 1.05,
  fogDensity: 0.0078,
  sunIntensity: 1.45,
  hemiIntensity: 0.95,
  bloomStrength: 0.34,
  grainStrength: 0.022,
  vignetteStrength: 0.34,
  fogColor: '#1a2430',
};

export interface CoreModuleInfo {
  path: string;
  category: ModCategory | 'core';
  role: string;
  status: 'running';
  protected: true;
}

