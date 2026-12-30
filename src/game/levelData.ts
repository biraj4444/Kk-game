import { TimeOfDayPreset } from './gameConfig';
import { WeaponId } from './types';

export interface LevelBoxSpec {
  x: number;
  z: number;
  y?: number;
  label: string;
}

export interface LevelLootSpec {
  x: number;
  z: number;
  y?: number;
  kind: 'ammo' | 'medkit' | 'grenade';
}

export interface LevelBarrierSpec {
  x: number;
  z: number;
  y?: number;
  rotY: number;
  width?: number;
}

export interface LevelBeaconSpec {
  x: number;
  z: number;
  y?: number;
  color: number;
}

export interface LevelBarrelSpec {
  x: number;
  z: number;
  y?: number;
}

export interface LevelExtraEnemySpec {
  x: number;
  z: number;
  y?: number;
  role: 'guard' | 'dealer' | 'heavy';
  zone: 'forest' | 'city' | 'warehouse' | 'underground';
  weaponId: WeaponId;
  hpBonus?: number;
  patrol: { x: number; z: number }[];
  jacketColor?: number;
  vestColor?: number;
}

export interface LevelConfig {
  level: number;
  name: string;
  shortName: string;
  subtitle: string;
  recommendedTime: TimeOfDayPreset | null;
  spawn: { x: number; z: number; yaw: number };
  startMedkits: number;
  startGrenades: number;
  startReserveMult: number;
  enemyHpScale: number;
  accentColor: number;
  boxes: LevelBoxSpec[];
  extraLoot: LevelLootSpec[];
  barriers: LevelBarrierSpec[];
  beacons: LevelBeaconSpec[];
  barrels: LevelBarrelSpec[];
  extraEnemies: LevelExtraEnemySpec[];
  briefing: string;
}

const BUNKER_Y = -6.8;

export const LEVEL_1_CONFIG: LevelConfig = {
  level: 1,
  name: 'Timberline Shadow',
  shortName: 'L1 · Timberline',
  subtitle: 'Track the supplier from the forest hideout into the syndicate depot & underground vault.',
  recommendedTime: null,
  spawn: { x: -14, z: 1.5, yaw: Math.PI * 0.52 },
  startMedkits: 2,
  startGrenades: 3,
  startReserveMult: 1,
  enemyHpScale: 1.0,
  accentColor: 0xe28d34,
  boxes: [
    { x: -68, z: -28, label: 'Hideout Box' },
    { x: 82, z: -26, label: 'Depot Box' },
    { x: 92, z: 122, y: BUNKER_Y, label: 'Underground Vault Box' },
  ],
  extraLoot: [],
  barriers: [],
  beacons: [],
  barrels: [],
  extraEnemies: [],
  briefing: 'Level 1 — Timberline Shadow: Secure 3 protected boxes & clear hostiles',
};

export const LEVEL_2_CONFIG: LevelConfig = {
  level: 2,
  name: 'Red Sector Lockdown',
  shortName: 'L2 · Red Sector',
  subtitle: 'Night checkpoint assault — barricaded streets, sniper overwatch, explosive fuel drums & reinforced bunker.',
  recommendedTime: 'night',
  spawn: { x: 18, z: 2, yaw: Math.PI * 0.5 },
  startMedkits: 3,
  startGrenades: 4,
  startReserveMult: 1.35,
  enemyHpScale: 1.24,
  accentColor: 0xef4444,
  boxes: [
    { x: 38, z: -24, label: 'Diner Cache Box' },
    { x: 82, z: 18, label: 'Watchtower Relay Box' },
    { x: 64, z: 128, y: BUNKER_Y, label: 'Bunker Core Vault Box' },
  ],
  extraLoot: [
    { x: 24, z: 6, kind: 'medkit' },
    { x: 31, z: -8, kind: 'ammo' },
    { x: 66, z: 4, kind: 'grenade' },
    { x: 76, z: 12, kind: 'ammo' },
    { x: 54, z: 118, y: BUNKER_Y, kind: 'grenade' },
    { x: 88, z: 132, y: BUNKER_Y, kind: 'medkit' },
  ],
  barriers: [
    // Checkpoint roadblock outside player spawn
    { x: 29, z: -3, rotY: Math.PI * 0.42, width: 3.6 },
    { x: 32, z: 9, rotY: -Math.PI * 0.35, width: 3.4 },
    // Boulevard ambush cover
    { x: 48, z: -18, rotY: 0.15, width: 3.8 },
    { x: 56, z: -2, rotY: Math.PI * 0.5, width: 3.4 },
    // Depot & Watchtower perimeter barricades
    { x: 68, z: -14, rotY: 0.3, width: 3.8 },
    { x: 75, z: 16, rotY: Math.PI * 0.48, width: 3.6 },
    { x: 88, z: 8, rotY: 0.0, width: 3.4 },
    // Sub-Level 04 Underground Vault lockdown cover
    { x: 68, z: 112, y: BUNKER_Y, rotY: 0.0, width: 3.8 },
    { x: 84, z: 126, y: BUNKER_Y, rotY: Math.PI * 0.5, width: 3.6 },
  ],
  beacons: [
    { x: 31, z: -10, color: 0xff3b30 },
    { x: 50, z: -24, color: 0xf59e0b },
    { x: 74, z: 18, color: 0xff3b30 },
    { x: 64, z: 122, y: BUNKER_Y, color: 0xff3b30 },
    { x: 96, z: 124, y: BUNKER_Y, color: 0xf59e0b },
  ],
  barrels: [
    { x: 36, z: -14 },
    { x: 54, z: -12 },
    { x: 70, z: -22 },
    { x: 80, z: 12 },
    { x: 84, z: -18 },
    { x: 76, z: 118, y: BUNKER_Y },
    { x: 96, z: 116, y: BUNKER_Y },
  ],
  extraEnemies: [
    // Boulevard Sniper Overwatch
    {
      x: 46,
      z: -30,
      role: 'guard',
      zone: 'city',
      weaponId: 'sniper',
      hpBonus: 20,
      jacketColor: 0x3b181c,
      vestColor: 0x6b1d24,
      patrol: [
        { x: 46, z: -30 },
        { x: 54, z: -28 },
      ],
    },
    // Watchtower Relay Heavy Enforcer
    {
      x: 78,
      z: 20,
      role: 'heavy',
      zone: 'warehouse',
      weaponId: 'shotgun',
      hpBonus: 45,
      jacketColor: 0x261718,
      vestColor: 0x802020,
      patrol: [
        { x: 78, z: 20 },
        { x: 84, z: 14 },
      ],
    },
    // Depot Flank Sniper
    {
      x: 90,
      z: -10,
      role: 'dealer',
      zone: 'warehouse',
      weaponId: 'sniper',
      hpBonus: 15,
      jacketColor: 0x2e1a22,
      vestColor: 0x5f1d2d,
      patrol: [
        { x: 90, z: -10 },
        { x: 86, z: -24 },
      ],
    },
    // Underground Vault Core Commander
    {
      x: 72,
      z: 128,
      y: BUNKER_Y,
      role: 'heavy',
      zone: 'underground',
      weaponId: 'rifle',
      hpBonus: 65,
      jacketColor: 0x2a1414,
      vestColor: 0x991b1b,
      patrol: [
        { x: 72, z: 128 },
        { x: 60, z: 124 },
      ],
    },
  ],
  briefing: 'Level 2 — Red Sector Lockdown: Shoot red fuel drums, watch for snipers & secure 3 boxes!',
};

export function getLevelConfig(level: number): LevelConfig {
  if (level <= 1) return LEVEL_1_CONFIG;
  if (level === 2) return LEVEL_2_CONFIG;
  // Level 3+: Escalating Red Sector variant cycling box sets & tougher hostiles
  const base = level % 2 === 0 ? LEVEL_2_CONFIG : LEVEL_1_CONFIG;
  return {
    ...LEVEL_2_CONFIG,
    level,
    name: `Blackout Sector ${level}`,
    shortName: `L${level} · Sector ${level}`,
    subtitle: `Escalated lockdown wave ${level} — heavily armored syndicate squads guarding 3 vaults.`,
    enemyHpScale: 1 + (level - 1) * 0.22,
    boxes: base.boxes,
    briefing: `Level ${level} — Blackout Sector: Hostiles reinforced — Secure all 3 boxes!`,
  };
}
