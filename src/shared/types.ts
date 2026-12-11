export type BodyPartId =
  | 'head'
  | 'torso'
  | 'leftArm'
  | 'rightArm'
  | 'leftLeg'
  | 'rightLeg';

export type TexturePattern =
  | 'solid'
  | 'urbanCamo'
  | 'woodlandCamo'
  | 'digital'
  | 'hexTech'
  | 'stripes'
  | 'carbon';

export type HitZone = 'head' | 'torso' | 'arm' | 'leg';

export interface PartCustomization {
  color: string;
  accentColor: string;
  pattern: TexturePattern;
  /** Relative horizontal width multiplier */
  width: number;
  /** Relative vertical height/length multiplier */
  height: number;
  /** Relative front-to-back depth/thickness multiplier */
  depth: number;
}

export interface AvatarConfig {
  head: PartCustomization;
  torso: PartCustomization;
  leftArm: PartCustomization;
  rightArm: PartCustomization;
  leftLeg: PartCustomization;
  rightLeg: PartCustomization;
  visorColor: string;
}

export interface PartBounds {
  width: [number, number];
  height: [number, number];
  depth: [number, number];
  labels: { width: string; height: string; depth: string };
}

export const BODY_PART_IDS: BodyPartId[] = [
  'head',
  'torso',
  'leftArm',
  'rightArm',
  'leftLeg',
  'rightLeg',
];

export const BODY_PART_LABELS: Record<BodyPartId, string> = {
  head: 'الرأس',
  torso: 'الجذع',
  leftArm: 'الذراع اليسرى',
  rightArm: 'الذراع اليمنى',
  leftLeg: 'الساق اليسرى',
  rightLeg: 'الساق اليمنى',
};

export const PART_BOUNDS: Record<BodyPartId, PartBounds> = {
  head: {
    width: [0.7, 1.55],
    height: [0.72, 1.45],
    depth: [0.7, 1.5],
    labels: { width: 'العرض', height: 'الطول', depth: 'العمق' },
  },
  torso: {
    width: [0.68, 1.6],
    height: [0.78, 1.35],
    depth: [0.62, 1.65],
    labels: { width: 'الأكتاف', height: 'الطول', depth: 'السماكة' },
  },
  leftArm: {
    width: [0.62, 1.55],
    height: [0.72, 1.38],
    depth: [0.62, 1.55],
    labels: { width: 'العرض', height: 'الطول', depth: 'السماكة' },
  },
  rightArm: {
    width: [0.62, 1.55],
    height: [0.72, 1.38],
    depth: [0.62, 1.55],
    labels: { width: 'العرض', height: 'الطول', depth: 'السماكة' },
  },
  leftLeg: {
    width: [0.65, 1.55],
    height: [0.72, 1.36],
    depth: [0.65, 1.55],
    labels: { width: 'العرض', height: 'الطول', depth: 'السماكة' },
  },
  rightLeg: {
    width: [0.65, 1.55],
    height: [0.72, 1.36],
    depth: [0.65, 1.55],
    labels: { width: 'العرض', height: 'الطول', depth: 'السماكة' },
  },
};

export const TEXTURE_PATTERNS: { id: TexturePattern; label: string }[] = [
  { id: 'solid', label: 'مطفي' },
  { id: 'urbanCamo', label: 'تمويه حضري' },
  { id: 'woodlandCamo', label: 'تمويه غابات' },
  { id: 'digital', label: 'رقمي' },
  { id: 'hexTech', label: 'سداسي' },
  { id: 'stripes', label: 'مخطط' },
  { id: 'carbon', label: 'كربون' },
];

export const COLOR_SWATCHES = [
  '#334155', // Tactical Slate
  '#1e293b', // Night Graphite
  '#e2e8f0', // Arctic Chalk
  '#64748b', // Concrete Mist
  '#4d5d44', // Field Olive
  '#2f3e2e', // Deep Pine
  '#9c8566', // Arid Sand
  '#7c5c3e', // Coyote Tan
  '#b45309', // Signal Amber
  '#b91c1c', // Crimson Unit
  '#1d4ed8', // Cobalt Guard
  '#0f766e', // Maritime Teal
];

export const VISOR_SWATCHES = [
  '#f59e0b', // Polarized Amber
  '#38bdf8', // Sky Mirror
  '#10b981', // Recon Emerald
  '#ef4444', // Crimson Tint
  '#e2e8f0', // Silver Chrome
  '#0f172a', // Smoked Obsidian
];

export const DEFAULT_AVATAR: AvatarConfig = {
  head: { color: '#334155', accentColor: '#1e293b', pattern: 'solid', width: 1, height: 1, depth: 1 },
  torso: { color: '#475569', accentColor: '#f59e0b', pattern: 'hexTech', width: 1.05, height: 1, depth: 1.02 },
  leftArm: { color: '#334155', accentColor: '#64748b', pattern: 'carbon', width: 1, height: 1, depth: 1 },
  rightArm: { color: '#334155', accentColor: '#64748b', pattern: 'carbon', width: 1, height: 1, depth: 1 },
  leftLeg: { color: '#1e293b', accentColor: '#475569', pattern: 'solid', width: 1, height: 1, depth: 1 },
  rightLeg: { color: '#1e293b', accentColor: '#475569', pattern: 'solid', width: 1, height: 1, depth: 1 },
  visorColor: '#f59e0b',
};

export const AVATAR_PRESETS: { name: string; config: AvatarConfig }[] = [
  { name: 'طليعي', config: DEFAULT_AVATAR },
  {
    name: 'استطلاع',
    config: {
      head: { color: '#1e293b', accentColor: '#0f766e', pattern: 'carbon', width: 0.9, height: 0.95, depth: 0.92 },
      torso: { color: '#334155', accentColor: '#0f766e', pattern: 'urbanCamo', width: 0.85, height: 1.05, depth: 0.8 },
      leftArm: { color: '#1e293b', accentColor: '#334155', pattern: 'solid', width: 0.84, height: 1.08, depth: 0.84 },
      rightArm: { color: '#1e293b', accentColor: '#334155', pattern: 'solid', width: 0.84, height: 1.08, depth: 0.84 },
      leftLeg: { color: '#1e293b', accentColor: '#0f766e', pattern: 'urbanCamo', width: 0.86, height: 1.12, depth: 0.86 },
      rightLeg: { color: '#1e293b', accentColor: '#0f766e', pattern: 'urbanCamo', width: 0.86, height: 1.12, depth: 0.86 },
      visorColor: '#38bdf8',
    },
  },
  {
    name: 'ثقيل',
    config: {
      head: { color: '#4d5d44', accentColor: '#2f3e2e', pattern: 'solid', width: 1.14, height: 1.05, depth: 1.14 },
      torso: { color: '#4d5d44', accentColor: '#b45309', pattern: 'woodlandCamo', width: 1.42, height: 1.08, depth: 1.45 },
      leftArm: { color: '#2f3e2e', accentColor: '#4d5d44', pattern: 'stripes', width: 1.35, height: 0.98, depth: 1.35 },
      rightArm: { color: '#2f3e2e', accentColor: '#4d5d44', pattern: 'stripes', width: 1.35, height: 0.98, depth: 1.35 },
      leftLeg: { color: '#2f3e2e', accentColor: '#1e293b', pattern: 'solid', width: 1.32, height: 0.96, depth: 1.32 },
      rightLeg: { color: '#2f3e2e', accentColor: '#1e293b', pattern: 'solid', width: 1.32, height: 0.96, depth: 1.32 },
      visorColor: '#ef4444',
    },
  },
  {
    name: 'صحراوي',
    config: {
      head: { color: '#9c8566', accentColor: '#7c5c3e', pattern: 'digital', width: 0.98, height: 1, depth: 1 },
      torso: { color: '#9c8566', accentColor: '#334155', pattern: 'digital', width: 1.06, height: 1, depth: 1.08 },
      leftArm: { color: '#7c5c3e', accentColor: '#9c8566', pattern: 'solid', width: 1.02, height: 1, depth: 1.02 },
      rightArm: { color: '#9c8566', accentColor: '#b45309', pattern: 'stripes', width: 1.02, height: 1, depth: 1.02 },
      leftLeg: { color: '#7c5c3e', accentColor: '#334155', pattern: 'digital', width: 1.04, height: 1.02, depth: 1.04 },
      rightLeg: { color: '#7c5c3e', accentColor: '#334155', pattern: 'digital', width: 1.04, height: 1.02, depth: 1.04 },
      visorColor: '#0f172a',
    },
  },
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_PATTERNS = new Set<string>(TEXTURE_PATTERNS.map((p) => p.id));

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : 1;
}

function cleanColor(c: unknown, fallback: string): string {
  return typeof c === 'string' && HEX_RE.test(c) ? c.toLowerCase() : fallback;
}

export function sanitizeAvatarConfig(raw: unknown): AvatarConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<AvatarConfig>;
  const out = {} as AvatarConfig;
  for (const part of BODY_PART_IDS) {
    const def = DEFAULT_AVATAR[part];
    const bounds = PART_BOUNDS[part];
    const candidate = (src[part] && typeof src[part] === 'object' ? src[part] : {}) as Partial<PartCustomization>;
    out[part] = {
      color: cleanColor(candidate.color, def.color),
      accentColor: cleanColor(candidate.accentColor, def.accentColor),
      pattern:
        typeof candidate.pattern === 'string' && VALID_PATTERNS.has(candidate.pattern)
          ? (candidate.pattern as TexturePattern)
          : def.pattern,
      width: Number(clamp(Number(candidate.width ?? def.width), bounds.width[0], bounds.width[1]).toFixed(2)),
      height: Number(clamp(Number(candidate.height ?? def.height), bounds.height[0], bounds.height[1]).toFixed(2)),
      depth: Number(clamp(Number(candidate.depth ?? def.depth), bounds.depth[0], bounds.depth[1]).toFixed(2)),
    };
  }
  out.visorColor = cleanColor(src.visorColor, DEFAULT_AVATAR.visorColor);
  return out;
}

export function computeAvatarEyeHeight(avatar: AvatarConfig): number {
  const legLen = Math.max(avatar.leftLeg.height, avatar.rightLeg.height) * 0.84;
  const torsoLen = avatar.torso.height * 0.62;
  const headH = avatar.head.height * 0.34;
  return clamp(legLen + torsoLen + headH * 0.56, 1.32, 2.22);
}

// Match & weapon constants
export const MAX_ROOM_PLAYERS = 20;
export const MAGAZINE_SIZE = 30;
export const RELOAD_DURATION = 1.85; // seconds
export const FIRE_INTERVAL = 60 / 650; // 650 RPM automatic
export const RESPAWN_SECONDS = 3.0;
export const MAX_HEALTH = 100;

export const HIT_ZONE_DAMAGE: Record<HitZone, number> = {
  head: 55,
  torso: 25,
  arm: 19,
  leg: 19,
};

// Medkit & healing constants
export const MEDKIT_HEAL_AMOUNT = 60;
export const MEDKIT_USE_DURATION = 3.2; // seconds
export const MAX_MEDKITS = 5;

// Match mode & battle-royale plane drop constants
export const RANKED_MAX_PLAYERS = 50;
export const RANKED_STAGING_SECONDS = 20;
export type MatchMode = 'battle_royale' | 'arena' | 'duel';
export type TeamId = 0 | 1 | 2; // 0 = Free-For-All, 1 = Alpha, 2 = Bravo
export type DropPhase = 'staging' | 'plane' | 'parachuting' | 'ground';

export const MATCH_MODE_META: Record<MatchMode, { label: string; shortLabel: string; description: string }> = {
  battle_royale: {
    label: 'إنزال باتل رويال',
    shortLabel: 'باتل رويال',
    description: 'اركب الطائرة، اضغط T للقفز بدون سلاح ناري، واجمع الأسلحة وحقائب الإسعاف. حياة واحدة فقط.',
  },
  arena: {
    label: 'الساحة الفورية',
    shortLabel: 'ساحة فورية',
    description: 'انزل مباشرة على الأرض بسلاحك الكامل مع عودة سريعة بعد الإقصاء.',
  },
  duel: {
    label: 'مبارزة 1 ضد 1 / فرق',
    shortLabel: 'مبارزة فرق',
    description: 'مواجهة مباشرة بين فريقي ألفا وبرافو بحجم غرفة مخصص وعودة فورية.',
  },
};

export interface PlaneFlightPath {
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  altitude: number;
  duration: number;
  /** Heading yaw in game convention where forward = (-sin(yaw), -cos(yaw)) */
  yaw: number;
  /** Elapsed server/match seconds when sent or local anchor */
  elapsed: number;
}

export function createPlaneFlightPath(seedRand: () => number = Math.random): PlaneFlightPath {
  const angle = seedRand() * Math.PI * 2;
  const radius = 268;
  // Pass near the central island so players can easily glide toward any POI
  const lateralOffset = (seedRand() - 0.5) * 90;
  const dirX = Math.cos(angle);
  const dirZ = Math.sin(angle);
  const perpX = -dirZ;
  const perpZ = dirX;
  const startX = Number((-dirX * radius + perpX * lateralOffset).toFixed(1));
  const startZ = Number((-dirZ * radius + perpZ * lateralOffset).toFixed(1));
  const endX = Number((dirX * radius + perpX * lateralOffset).toFixed(1));
  const endZ = Number((dirZ * radius + perpZ * lateralOffset).toFixed(1));
  const yaw = Number(Math.atan2(-(endX - startX), -(endZ - startZ)).toFixed(4));
  return { startX, startZ, endX, endZ, altitude: 88, duration: 18.5, yaw, elapsed: 0 };
}

export function samplePlanePosition(
  flight: PlaneFlightPath,
  elapsedSec: number,
): { x: number; y: number; z: number; progress: number; finished: boolean } {
  const raw = flight.duration > 0 ? elapsedSec / flight.duration : 1;
  const t = Math.max(0, Math.min(1, raw));
  return {
    x: flight.startX + (flight.endX - flight.startX) * t,
    y: flight.altitude,
    z: flight.startZ + (flight.endZ - flight.startZ) * t,
    progress: t,
    finished: raw >= 1,
  };
}

// Ground loot pickups
export type LootKind = 'weapon' | 'ammo' | 'medkit';

export interface LootItem {
  id: string;
  kind: LootKind;
  weaponId?: import('./weapons').WeaponId;
  ammoAmount?: number;
  x: number;
  y: number;
  z: number;
  taken: boolean;
}

// Quick-build constants
export type BuildPieceKind = 'wall' | 'ramp' | 'barrier';

export interface BuildPieceSpec {
  kind: BuildPieceKind;
  label: string;
  cost: number;
  maxHp: number;
  width: number;
  height: number;
  depth: number;
}

export const BUILD_GRID_SIZE = 3.2;
export const START_BUILD_MATS = 120;
export const MAX_BUILD_MATS = 200;
export const KILL_BUILD_MATS_REWARD = 35;
export const BUILD_COOLDOWN = 0.18;
export const MAX_ROOM_BUILDS = 120;
export const BUILD_BULLET_DAMAGE = 28;

export const BUILD_PIECE_SPECS: Record<BuildPieceKind, BuildPieceSpec> = {
  wall: { kind: 'wall', label: 'جدار', cost: 10, maxHp: 140, width: 3.2, height: 2.8, depth: 0.28 },
  ramp: { kind: 'ramp', label: 'منحدر', cost: 10, maxHp: 140, width: 3.2, height: 2.8, depth: 3.2 },
  barrier: { kind: 'barrier', label: 'حاجز', cost: 5, maxHp: 180, width: 3.2, height: 1.35, depth: 0.52 },
};

export interface BuiltStructure {
  id: string;
  kind: BuildPieceKind;
  x: number;
  /** Bottom Y */
  y: number;
  z: number;
  /** Cardinal rotation step: 0 (-Z), 1 (+X), 2 (+Z), 3 (-X) */
  rot: 0 | 1 | 2 | 3;
  hp: number;
  maxHp: number;
  ownerId: string;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  isBot: boolean;
  team: TeamId;
  dropPhase: DropPhase;
  weaponId: import('./weapons').WeaponId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
  grounded: boolean;
  sliding: boolean;
  ads: boolean;
  reloading: boolean;
  hp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  avatar: AvatarConfig;
}

export interface KillFeedEntry {
  id: string;
  killerName: string;
  victimName: string;
  weaponName?: string;
  headshot: boolean;
  timestamp: number;
}

export interface CompactTransform {
  id: string;
  team: TeamId;
  dropPhase: DropPhase;
  weaponId: import('./weapons').WeaponId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
  grounded: boolean;
  sliding: boolean;
  ads: boolean;
  reloading: boolean;
}

export interface BotSyncState {
  id: string;
  name: string;
  team: TeamId;
  dropPhase: DropPhase;
  weaponId: import('./weapons').WeaponId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
  grounded: boolean;
  hp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  avatar: AvatarConfig;
}

export type WsClientMessage =
  | {
      type: 'create_room';
      name: string;
      avatar: AvatarConfig;
      botCount: number;
      matchMode?: MatchMode;
      maxPlayers?: number;
      weaponId?: import('./weapons').WeaponId;
    }
  | {
      type: 'join_room';
      roomCode: string;
      name: string;
      avatar: AvatarConfig;
    }
  | {
      type: 'update_state';
      dropPhase: DropPhase;
      weaponId: import('./weapons').WeaponId;
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      speed: number;
      grounded: boolean;
      sliding: boolean;
      ads: boolean;
      reloading: boolean;
    }
  | {
      type: 'update_avatar';
      avatar: AvatarConfig;
    }
  | {
      type: 'shoot';
      shooterId?: string;
      weaponId?: import('./weapons').WeaponId;
      ox: number;
      oy: number;
      oz: number;
      hx: number;
      hy: number;
      hz: number;
    }
  | {
      type: 'hit';
      targetId: string;
      hitZone: HitZone;
      weaponId?: import('./weapons').WeaponId;
      shooterId?: string;
      sx?: number;
      sz?: number;
    }
  | {
      type: 'loot_pickup';
      lootId: string;
    }
  | {
      type: 'player_heal';
      amount: number;
    }
  | {
      type: 'restart_match';
    }
  | {
      type: 'switch_team';
    }
  | {
      type: 'build_place';
      kind: BuildPieceKind;
      x: number;
      y: number;
      z: number;
      rot: 0 | 1 | 2 | 3;
    }
  | {
      type: 'build_damage';
      buildId: string;
      damage: number;
    }
  | {
      type: 'bots_sync';
      bots: BotSyncState[];
    }
  | {
      type: 'client_ping';
      t: number;
    };

export type WsServerMessage =
  | {
      type: 'room_joined';
      roomCode: string;
      playerId: string;
      hostId: string;
      matchMode: MatchMode;
      botCount: number;
      maxPlayers: number;
      planeFlight: PlaneFlightPath | null;
      players: PlayerSnapshot[];
      bots: BotSyncState[];
      builds: BuiltStructure[];
      loot: LootItem[];
    }
  | {
      type: 'match_restarted';
      matchMode: MatchMode;
      planeFlight: PlaneFlightPath | null;
      players: PlayerSnapshot[];
      loot: LootItem[];
    }
  | {
      type: 'error';
      message: string;
    }
  | {
      type: 'player_joined';
      player: PlayerSnapshot;
    }
  | {
      type: 'player_left';
      playerId: string;
      hostId: string;
    }
  | {
      type: 'avatar_updated';
      playerId: string;
      avatar: AvatarConfig;
    }
  | {
      type: 'player_team_changed';
      playerId: string;
      team: TeamId;
    }
  | {
      type: 'state_snapshot';
      players: CompactTransform[];
      bots?: BotSyncState[];
    }
  | {
      type: 'shot_fired';
      shooterId: string;
      weaponId?: import('./weapons').WeaponId;
      ox: number;
      oy: number;
      oz: number;
      hx: number;
      hy: number;
      hz: number;
    }
  | {
      type: 'player_damaged';
      targetId: string;
      hp: number;
      attackerId: string;
      attackerX: number;
      attackerZ: number;
      hitZone: HitZone;
    }
  | {
      type: 'player_healed';
      playerId: string;
      hp: number;
    }
  | {
      type: 'player_killed';
      victimId: string;
      victimName: string;
      killerId: string;
      killerName: string;
      weaponName?: string;
      headshot: boolean;
      scores: { id: string; kills: number; deaths: number }[];
    }
  | {
      type: 'player_respawned';
      playerId: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      hp: number;
    }
  | {
      type: 'bot_damage_request';
      botId: string;
      attackerId: string;
      attackerName: string;
      hitZone: HitZone;
      weaponId?: import('./weapons').WeaponId;
    }
  | {
      type: 'loot_taken';
      lootId: string;
      playerId: string;
    }
  | {
      type: 'build_spawned';
      build: BuiltStructure;
      removedId?: string;
    }
  | {
      type: 'build_updated';
      buildId: string;
      hp: number;
    }
  | {
      type: 'build_destroyed';
      buildId: string;
    }
  | {
      type: 'server_pong';
      t: number;
    };
