export type CameraPerspective = 'tpp' | 'fpp';
export type TimeOfDayPreset = 'day' | 'twilight' | 'night';

export interface MotionSettings {
  cameraMode: CameraPerspective;
  aimSensitivity: number; // multiplier 0.4 .. 2.5
  moveSpeedMult: number; // multiplier 0.5 .. 1.8
  sprintSpeedMult: number; // multiplier 0.6 .. 1.8
  jumpPower: number; // default 8.6
  recoilMult: number; // multiplier 0.0 .. 1.5
  invertY: boolean;
}

export interface WorldMoodSettings {
  timeOfDay: TimeOfDayPreset;
  autoCycle: boolean;
  cycleSpeed: number; // cycles per minute (default subtle 0.15)
}

export const DEFAULT_MOTION_SETTINGS: MotionSettings = {
  cameraMode: 'fpp',
  aimSensitivity: 1.0,
  moveSpeedMult: 1.0,
  sprintSpeedMult: 1.0,
  jumpPower: 8.6,
  recoilMult: 0.65,
  invertY: false,
};

export const DEFAULT_WORLD_MOOD: WorldMoodSettings = {
  timeOfDay: 'twilight',
  autoCycle: false,
  cycleSpeed: 0.15,
};

export interface TimeOfDayLightingSpec {
  label: string;
  skyColor: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  exposure: number;
  bloomStrength: number;
  lampFactor: number;
}

export const TIME_OF_DAY_PRESETS: Record<TimeOfDayPreset, TimeOfDayLightingSpec> = {
  day: {
    label: 'Day',
    skyColor: '#6d9ec8',
    fogColor: '#9ab7cf',
    fogDensity: 0.0042,
    sunColor: '#fff1d6',
    sunIntensity: 2.35,
    sunPos: [48, 86, 36],
    hemiSky: '#b7d6f2',
    hemiGround: '#4a523e',
    hemiIntensity: 1.25,
    rimColor: '#dceeff',
    rimIntensity: 0.45,
    exposure: 1.02,
    bloomStrength: 0.14,
    lampFactor: 0.25,
  },
  twilight: {
    label: 'Twilight',
    skyColor: '#1a2736',
    fogColor: '#1a2430',
    fogDensity: 0.0074,
    sunColor: '#ffcb91',
    sunIntensity: 1.48,
    sunPos: [-45, 68, 42],
    hemiSky: '#6c8eb3',
    hemiGround: '#26291e',
    hemiIntensity: 0.96,
    rimColor: '#6f9ed1',
    rimIntensity: 0.55,
    exposure: 1.05,
    bloomStrength: 0.34,
    lampFactor: 1.0,
  },
  night: {
    label: 'Night',
    skyColor: '#070b12',
    fogColor: '#0a1019',
    fogDensity: 0.0095,
    sunColor: '#9bbbe0',
    sunIntensity: 0.85,
    sunPos: [-32, 74, -36],
    hemiSky: '#2c4260',
    hemiGround: '#101410',
    hemiIntensity: 0.62,
    rimColor: '#4c73a8',
    rimIntensity: 0.42,
    exposure: 0.98,
    bloomStrength: 0.46,
    lampFactor: 1.65,
  },
};

const MOTION_KEY = 'hidden_underworld_motion_v1';
const MOOD_KEY = 'hidden_underworld_mood_v1';

export function loadMotionSettings(): MotionSettings {
  try {
    const raw = localStorage.getItem(MOTION_KEY);
    if (!raw) return { ...DEFAULT_MOTION_SETTINGS };
    const p = JSON.parse(raw) as Partial<MotionSettings>;
    return {
      cameraMode: p.cameraMode === 'tpp' || p.cameraMode === 'fpp' ? p.cameraMode : DEFAULT_MOTION_SETTINGS.cameraMode,
      aimSensitivity: typeof p.aimSensitivity === 'number' ? p.aimSensitivity : DEFAULT_MOTION_SETTINGS.aimSensitivity,
      moveSpeedMult: typeof p.moveSpeedMult === 'number' ? p.moveSpeedMult : DEFAULT_MOTION_SETTINGS.moveSpeedMult,
      sprintSpeedMult: typeof p.sprintSpeedMult === 'number' ? p.sprintSpeedMult : DEFAULT_MOTION_SETTINGS.sprintSpeedMult,
      jumpPower: typeof p.jumpPower === 'number' ? p.jumpPower : DEFAULT_MOTION_SETTINGS.jumpPower,
      recoilMult: typeof p.recoilMult === 'number' ? p.recoilMult : DEFAULT_MOTION_SETTINGS.recoilMult,
      invertY: typeof p.invertY === 'boolean' ? p.invertY : DEFAULT_MOTION_SETTINGS.invertY,
    };
  } catch {
    return { ...DEFAULT_MOTION_SETTINGS };
  }
}

export function saveMotionSettings(m: MotionSettings): void {
  try {
    localStorage.setItem(MOTION_KEY, JSON.stringify(m));
  } catch {
    // ignore storage quota errors
  }
}

export function loadWorldMood(): WorldMoodSettings {
  try {
    const raw = localStorage.getItem(MOOD_KEY);
    if (!raw) return { ...DEFAULT_WORLD_MOOD };
    const p = JSON.parse(raw) as Partial<WorldMoodSettings>;
    return {
      timeOfDay: p.timeOfDay === 'day' || p.timeOfDay === 'twilight' || p.timeOfDay === 'night' ? p.timeOfDay : DEFAULT_WORLD_MOOD.timeOfDay,
      autoCycle: typeof p.autoCycle === 'boolean' ? p.autoCycle : DEFAULT_WORLD_MOOD.autoCycle,
      cycleSpeed: typeof p.cycleSpeed === 'number' ? p.cycleSpeed : DEFAULT_WORLD_MOOD.cycleSpeed,
    };
  } catch {
    return { ...DEFAULT_WORLD_MOOD };
  }
}

export function saveWorldMood(w: WorldMoodSettings): void {
  try {
    localStorage.setItem(MOOD_KEY, JSON.stringify(w));
  } catch {
    // ignore storage quota errors
  }
}

export interface BalanceSettings {
  playerMaxHealth: number; // 60 .. 300
  playerStartArmor: number; // 0 .. 150
  damageMult: number; // 0.5 .. 3.0
  reloadSpeedMult: number; // 0.5 .. 2.5
  enemyHealthMult: number; // 0.4 .. 3.0
  enemyDamageMult: number; // 0.2 .. 2.5
  infiniteAmmo: boolean;
}

export const DEFAULT_BALANCE_SETTINGS: BalanceSettings = {
  playerMaxHealth: 100,
  playerStartArmor: 65,
  damageMult: 1.0,
  reloadSpeedMult: 1.0,
  enemyHealthMult: 1.0,
  enemyDamageMult: 1.0,
  infiniteAmmo: false,
};

export interface StudioEditorSettings {
  fontSize: number; // 11 .. 17
  wordWrap: boolean;
  showLineNumbers: boolean;
  showSidebar: boolean;
  showPreview: boolean;
  tabSize: 2 | 4;
}

export const DEFAULT_EDITOR_SETTINGS: StudioEditorSettings = {
  fontSize: 12,
  wordWrap: false,
  showLineNumbers: true,
  showSidebar: true,
  showPreview: true,
  tabSize: 2,
};

const BALANCE_KEY = 'hidden_underworld_balance_v1';
const EDITOR_SETTINGS_KEY = 'hidden_underworld_editor_settings_v1';

export function loadBalanceSettings(): BalanceSettings {
  try {
    const raw = localStorage.getItem(BALANCE_KEY);
    if (!raw) return { ...DEFAULT_BALANCE_SETTINGS };
    const p = JSON.parse(raw) as Partial<BalanceSettings>;
    return {
      playerMaxHealth:
        typeof p.playerMaxHealth === 'number'
          ? Math.max(60, Math.min(300, p.playerMaxHealth))
          : DEFAULT_BALANCE_SETTINGS.playerMaxHealth,
      playerStartArmor:
        typeof p.playerStartArmor === 'number'
          ? Math.max(0, Math.min(150, p.playerStartArmor))
          : DEFAULT_BALANCE_SETTINGS.playerStartArmor,
      damageMult:
        typeof p.damageMult === 'number'
          ? Math.max(0.4, Math.min(3.5, p.damageMult))
          : DEFAULT_BALANCE_SETTINGS.damageMult,
      reloadSpeedMult:
        typeof p.reloadSpeedMult === 'number'
          ? Math.max(0.5, Math.min(3.0, p.reloadSpeedMult))
          : DEFAULT_BALANCE_SETTINGS.reloadSpeedMult,
      enemyHealthMult:
        typeof p.enemyHealthMult === 'number'
          ? Math.max(0.3, Math.min(3.5, p.enemyHealthMult))
          : DEFAULT_BALANCE_SETTINGS.enemyHealthMult,
      enemyDamageMult:
        typeof p.enemyDamageMult === 'number'
          ? Math.max(0.2, Math.min(3.0, p.enemyDamageMult))
          : DEFAULT_BALANCE_SETTINGS.enemyDamageMult,
      infiniteAmmo: typeof p.infiniteAmmo === 'boolean' ? p.infiniteAmmo : DEFAULT_BALANCE_SETTINGS.infiniteAmmo,
    };
  } catch {
    return { ...DEFAULT_BALANCE_SETTINGS };
  }
}

export function saveBalanceSettings(b: BalanceSettings): void {
  try {
    localStorage.setItem(BALANCE_KEY, JSON.stringify(b));
  } catch {
    // ignore storage quota errors
  }
}

export function loadEditorSettings(): StudioEditorSettings {
  try {
    const raw = localStorage.getItem(EDITOR_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_EDITOR_SETTINGS };
    const p = JSON.parse(raw) as Partial<StudioEditorSettings>;
    return {
      fontSize:
        typeof p.fontSize === 'number'
          ? Math.max(11, Math.min(17, Math.round(p.fontSize)))
          : DEFAULT_EDITOR_SETTINGS.fontSize,
      wordWrap: typeof p.wordWrap === 'boolean' ? p.wordWrap : DEFAULT_EDITOR_SETTINGS.wordWrap,
      showLineNumbers:
        typeof p.showLineNumbers === 'boolean' ? p.showLineNumbers : DEFAULT_EDITOR_SETTINGS.showLineNumbers,
      showSidebar: typeof p.showSidebar === 'boolean' ? p.showSidebar : DEFAULT_EDITOR_SETTINGS.showSidebar,
      showPreview: typeof p.showPreview === 'boolean' ? p.showPreview : DEFAULT_EDITOR_SETTINGS.showPreview,
      tabSize: p.tabSize === 4 ? 4 : 2,
    };
  } catch {
    return { ...DEFAULT_EDITOR_SETTINGS };
  }
}

export function saveEditorSettings(e: StudioEditorSettings): void {
  try {
    localStorage.setItem(EDITOR_SETTINGS_KEY, JSON.stringify(e));
  } catch {
    // ignore storage quota errors
  }
}

