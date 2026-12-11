import {
  ARENA_HALF_SIZE,
  MAP_ZONES,
  pickBestSpawn,
  pickTeamSpawn,
  raycastMapDistance,
  resolveEntityPhysics,
  WAYPOINTS,
} from '../shared/mapData';
import {
  COLOR_SWATCHES,
  computeAvatarEyeHeight,
  MAX_HEALTH,
  MAX_MEDKITS,
  MEDKIT_HEAL_AMOUNT,
  MEDKIT_USE_DURATION,
  RESPAWN_SECONDS,
  samplePlanePosition,
  TEXTURE_PATTERNS,
  VISOR_SWATCHES,
  type AvatarConfig,
  type BotSyncState,
  type BuiltStructure,
  type DropPhase,
  type HitZone,
  type LootItem,
  type MatchMode,
  type PlaneFlightPath,
  type TeamId,
} from '../shared/types';
import { getWeaponDef, pickWeightedWeaponId, type WeaponCategory, type WeaponId } from '../shared/weapons';

const BOT_CALLSIGNS = [
  'صقر', 'شهاب', 'برق', 'عاصف', 'نمر', 'ذئب', 'رعد', 'فارس', 'ظل', 'كاسر',
  'ليث', 'شجاع', 'صاعق', 'شاهين', 'حارس', 'مقدام', 'طيف', 'عقاب', 'جاسر', 'أسد',
  'باز', 'جواد', 'حازم', 'خالد', 'داهية', 'راصد', 'رياح', 'زعيم', 'ساهر', 'سيف',
  'شامخ', 'صامد', 'ضرغام', 'طارق', 'عازم', 'غالب', 'فاتح', 'قاهر', 'قناص', 'لهب',
  'ماهر', 'مجاهد', 'منصور', 'مهاجم', 'ناسر', 'نجم', 'هزيم', 'واثق', 'وميض', 'يعقوب',
];

function randRange(min: number, max: number): number {
  return Number((min + Math.random() * (max - min)).toFixed(2));
}

function randFloat(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function isPrimaryFirearm(category: WeaponCategory): boolean {
  return category !== 'melee' && category !== 'pistol';
}

function preferredEngageDistance(category: WeaponCategory): number {
  switch (category) {
    case 'shotgun':
      return 13;
    case 'smg':
    case 'pistol':
      return 22;
    case 'sniper':
      return 46;
    case 'lmg':
      return 32;
    case 'ar':
    default:
      return 29;
  }
}

export function generateBotAvatar(seedIndex: number): AvatarConfig {
  const archetypes = [
    { torsoW: [0.82, 0.96], torsoD: [0.78, 0.94], limbW: [0.8, 0.96], legH: [1.0, 1.18] },
    { torsoW: [1.0, 1.15], torsoD: [0.96, 1.14], limbW: [0.95, 1.12], legH: [0.94, 1.08] },
    { torsoW: [1.24, 1.46], torsoD: [1.22, 1.48], limbW: [1.18, 1.38], legH: [0.88, 1.02] },
  ];
  const arch = archetypes[seedIndex % archetypes.length];
  const primary = pick(COLOR_SWATCHES);
  const secondary = pick(COLOR_SWATCHES);
  const accent = pick(['#f59e0b', '#ef4444', '#38bdf8', '#e2e8f0', '#b45309', '#0f766e']);
  const pattern = pick(TEXTURE_PATTERNS).id;
  const armW = randRange(arch.limbW[0], arch.limbW[1]);
  const armH = randRange(0.88, 1.16);
  const legW = randRange(arch.limbW[0], arch.limbW[1]);
  const legH = randRange(arch.legH[0], arch.legH[1]);
  const headS = randRange(0.88, 1.18);

  return {
    head: { color: primary, accentColor: secondary, pattern: 'solid', width: headS, height: headS, depth: headS },
    torso: {
      color: primary,
      accentColor: accent,
      pattern,
      width: randRange(arch.torsoW[0], arch.torsoW[1]),
      height: randRange(0.92, 1.14),
      depth: randRange(arch.torsoD[0], arch.torsoD[1]),
    },
    leftArm: { color: secondary, accentColor: primary, pattern: 'solid', width: armW, height: armH, depth: armW },
    rightArm: { color: secondary, accentColor: accent, pattern: 'solid', width: armW, height: armH, depth: armW },
    leftLeg: { color: secondary, accentColor: primary, pattern, width: legW, height: legH, depth: legW },
    rightLeg: { color: secondary, accentColor: primary, pattern, width: legW, height: legH, depth: legW },
    visorColor: pick(VISOR_SWATCHES),
  };
}

export type BotAiState = 'patrol' | 'loot' | 'engage' | 'cover' | 'reload' | 'heal';

export interface BotAgent extends BotSyncState {
  vy: number;
  eyeHeight: number;
  aiState: BotAiState;
  targetWaypoint: number;
  patrolSteps: number;
  strafeDir: number;
  strafeTimer: number;
  jumpCooldown: number;
  tacticalPushBias: number;
  fireCooldown: number;
  burstLeft: number;
  reactionTimer: number;
  firstShotInEng: boolean;
  ammo: number;
  reserveAmmo: number;
  reloadTimer: number;
  medkits: number;
  healTimer: number;
  respawnTimer: number;
  stuckTimer: number;
  lastX: number;
  lastZ: number;
  lastTargetId: string | null;
  alertTimer: number;
  alertX: number;
  alertZ: number;
  /** Target plane progress [0.04..0.90] at which this bot jumps */
  jumpProgress: number;
  /** Independent randomized delay in seconds after plane flight begins */
  jumpDelay: number;
  /** Accumulated seconds spent riding aboard the live plane */
  planeTimeOnBoard: number;
  /** Independent randomized landing coordinate across the island */
  dropTargetX: number;
  dropTargetZ: number;
  /** Side of the transport ramp kicked out toward (-1 left, +1 right) */
  exitSide: -1 | 1;
  /** Decaying glide arc angle (radians) so parachutes fan out dynamically */
  glideCurveAngle: number;
  glideSpeedMult: number;
  descentRateMult: number;
  /** Safety fallback timer if all nearby ground weapons are exhausted */
  scavengeTimer: number;
  dryAmmoTimer: number;
}

export interface CombatTarget {
  id: string;
  name: string;
  team: TeamId;
  dropPhase: DropPhase;
  x: number;
  y: number;
  z: number;
  eyeHeight: number;
  alive: boolean;
}

export interface BotStepCallbacks {
  onShot: (
    bot: BotAgent,
    ox: number,
    oy: number,
    oz: number,
    hx: number,
    hy: number,
    hz: number,
    hitTarget: CombatTarget | null,
    hitZone: HitZone,
    hitBuildId: string | null,
  ) => void;
  onPickupLoot?: (bot: BotAgent, lootId: string) => void;
  onHeal?: (bot: BotAgent) => void;
}

export interface CreateBotsOptions {
  avoidPositions?: { x: number; z: number }[];
  matchMode?: MatchMode;
  planeFlight?: PlaneFlightPath | null;
  localTeam?: TeamId;
}

export interface BotStepOptions {
  matchMode: MatchMode;
  planePos: { x: number; y: number; z: number; yaw: number; progress: number; finished: boolean } | null;
  dynamicBuilds?: readonly BuiltStructure[];
  lootItems?: readonly LootItem[];
}

export function alertBotFromDamage(bot: BotAgent, attackerX: number, attackerZ: number): void {
  if (!bot.alive || bot.dropPhase !== 'ground') return;
  bot.alertTimer = 3.8;
  bot.alertX = attackerX;
  bot.alertZ = attackerZ;
  if (!bot.lastTargetId) {
    bot.reactionTimer = Math.min(bot.reactionTimer, randFloat(0.18, 0.36));
  }
  // Interrupt healing if caught closely in the open
  if (bot.healTimer > 0) {
    const dSq = (attackerX - bot.x) ** 2 + (attackerZ - bot.z) ** 2;
    if (dSq < 22 * 22) {
      bot.healTimer = 0;
      bot.aiState = bot.hp < 42 ? 'cover' : 'engage';
    }
  }
}

function findNearestWaypoint(x: number, y: number, z: number, coverOnly = false): number {
  let bestId = 0;
  let bestDist = Infinity;
  for (let i = 0; i < WAYPOINTS.length; i++) {
    const wp = WAYPOINTS[i];
    if (coverOnly && !wp.cover) continue;
    const dx = wp.x - x;
    const dy = (wp.y - y) * 2.2;
    const dz = wp.z - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bestDist) {
      bestDist = d;
      bestId = wp.id;
    }
  }
  return bestId;
}

function pickNextPatrolWaypoint(bot: BotAgent, matchMode: MatchMode): number {
  const cur = WAYPOINTS[bot.targetWaypoint] ?? WAYPOINTS[0];
  bot.patrolSteps += 1;

  // In large Battle Royale matches, periodically pull edge roamers gently inward so fights keep flowing
  if (matchMode === 'battle_royale' && bot.patrolSteps % 4 === 0 && Math.hypot(bot.x, bot.z) > 130) {
    let bestId = cur.id;
    let bestScore = Infinity;
    for (let i = 0; i < WAYPOINTS.length; i++) {
      const wp = WAYPOINTS[i];
      if (wp.id === cur.id) continue;
      const distToBot = Math.hypot(wp.x - bot.x, wp.z - bot.z);
      if (distToBot < 22 || distToBot > 115) continue;
      const distToCenter = Math.hypot(wp.x, wp.z);
      const score = distToCenter + randFloat(0, 55);
      if (score < bestScore) {
        bestScore = score;
        bestId = wp.id;
      }
    }
    if (bestId !== cur.id) return bestId;
  }

  if (cur.neighbors.length > 0) {
    return cur.neighbors[Math.floor(Math.random() * cur.neighbors.length)];
  }
  return Math.floor(Math.random() * WAYPOINTS.length);
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function assignBurstSize(category: WeaponCategory): number {
  if (category === 'sniper' || category === 'shotgun') return 1;
  if (category === 'pistol') return 2;
  return 3 + Math.floor(Math.random() * 3);
}

function findBestLoot(
  bot: BotAgent,
  lootItems: readonly LootItem[],
  claimedLootIds: Set<string>,
  predicate: (item: LootItem) => boolean,
  maxDist: number,
): { item: LootItem | null; distSq: number } {
  let best: LootItem | null = null;
  let bestSq = maxDist * maxDist;
  for (let i = 0; i < lootItems.length; i++) {
    const item = lootItems[i];
    if (item.taken || claimedLootIds.has(item.id)) continue;
    if (!predicate(item)) continue;
    const dx = item.x - bot.x;
    const dz = item.z - bot.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestSq) {
      bestSq = dSq;
      best = item;
    }
  }
  return { item: best, distSq: bestSq };
}

function consumeLootItem(bot: BotAgent, item: LootItem, callbacks: BotStepCallbacks): void {
  if (item.taken) return;
  if (item.kind === 'weapon' && item.weaponId) {
    const newDef = getWeaponDef(item.weaponId);
    const pickupReserve = item.ammoAmount ?? newDef.pickupAmmo;
    if (bot.weaponId === newDef.id) {
      bot.reserveAmmo = Math.min(newDef.maxReserve, bot.reserveAmmo + newDef.magSize + pickupReserve);
    } else {
      bot.weaponId = newDef.id;
      bot.ammo = Math.max(1, newDef.magSize);
      bot.reserveAmmo = Math.min(newDef.maxReserve, Math.max(newDef.magSize, pickupReserve));
      bot.reloadTimer = 0;
      bot.burstLeft = assignBurstSize(newDef.category);
    }
    bot.dryAmmoTimer = 0;
  } else if (item.kind === 'ammo') {
    const curDef = getWeaponDef(bot.weaponId);
    if (curDef.category !== 'melee') {
      const bonus = item.ammoAmount ?? 45;
      bot.reserveAmmo = Math.min(curDef.maxReserve, bot.reserveAmmo + Math.max(curDef.magSize, bonus));
      bot.dryAmmoTimer = 0;
    }
  } else if (item.kind === 'medkit') {
    bot.medkits = Math.min(MAX_MEDKITS, bot.medkits + 1);
  }
  item.taken = true;
  callbacks.onPickupLoot?.(bot, item.id);
}

export function createBots(count: number, options: CreateBotsOptions = {}): BotAgent[] {
  const { avoidPositions = [], matchMode = 'arena', planeFlight = null, localTeam = 1 } = options;
  const bots: BotAgent[] = [];
  const used = [...avoidPositions];
  const isBr = matchMode === 'battle_royale';
  const isDuel = matchMode === 'duel';

  const maxBound = ARENA_HALF_SIZE - 24;
  const chosenDropTargets: { x: number; z: number }[] = [];
  const flightDuration = planeFlight?.duration ?? 18.5;

  // Build stratified, shuffled jump slots spanning [0.04..0.90] so bots trickle out naturally over the entire flight
  const jumpSlots: number[] = [];
  const minProg = 0.04;
  const maxProg = 0.90;
  const slotSpan = count > 0 ? (maxProg - minProg) / count : 0.1;
  for (let i = 0; i < count; i++) {
    const jitter = randFloat(0.08, 0.92) * slotSpan;
    jumpSlots.push(Math.max(minProg, Math.min(maxProg, minProg + i * slotSpan + jitter)));
  }
  shuffleInPlace(jumpSlots);

  // Flight direction unit vector & perpendicular lateral axis for wide left/right drops
  const rawDx = planeFlight ? planeFlight.endX - planeFlight.startX : 1;
  const rawDz = planeFlight ? planeFlight.endZ - planeFlight.startZ : 0;
  const rawLen = Math.hypot(rawDx, rawDz) || 1;
  const dirX = rawDx / rawLen;
  const dirZ = rawDz / rawLen;
  const perpX = -dirZ;
  const perpZ = dirX;

  const shuffledZones = shuffleInPlace([...MAP_ZONES]);

  for (let i = 0; i < count; i++) {
    const team: TeamId = isDuel ? (i % 2 === 0 ? (localTeam === 1 ? 2 : 1) : localTeam) : 0;
    const sp = isDuel && (team === 1 || team === 2) ? pickTeamSpawn(team, used) : pickBestSpawn(used);
    used.push({ x: sp.x, z: sp.z });
    const avatar = generateBotAvatar(i);
    const label =
      BOT_CALLSIGNS[i % BOT_CALLSIGNS.length] +
      (i >= BOT_CALLSIGNS.length ? ` ${Math.floor(i / BOT_CALLSIGNS.length) + 1}` : '');

    const jumpProgress = jumpSlots[i] ?? randFloat(minProg, maxProg);
    const jumpDelay = Number((jumpProgress * flightDuration + randFloat(-0.18, 0.18)).toFixed(2));
    const clampedDelay = Math.max(0.45, Math.min(flightDuration * 0.94, jumpDelay));
    const exitSide: -1 | 1 = i % 2 === 0 ? (Math.random() < 0.85 ? -1 : 1) : (Math.random() < 0.85 ? 1 : -1);

    // Sample the plane exit coordinate at this bot's jump time so its landing target is naturally reachable
    const exitSample = planeFlight
      ? samplePlanePosition(planeFlight, jumpProgress * flightDuration)
      : { x: 0, y: 88, z: 0 };

    const preferredZone = shuffledZones[i % shuffledZones.length];
    let dropTargetX = sp.x;
    let dropTargetZ = sp.z;

    for (let attempt = 0; attempt < 12; attempt++) {
      let candX: number;
      let candZ: number;

      if (attempt < 5 && planeFlight) {
        // Fan out freely left or right of the exit point with generous glide spread
        const side: -1 | 1 = attempt === 0 ? exitSide : Math.random() < 0.5 ? -1 : 1;
        const lateralDist = randFloat(26, 205) * side;
        const alongOffset = randFloat(-78, 108);
        candX = exitSample.x + perpX * lateralDist + dirX * alongOffset;
        candZ = exitSample.z + perpZ * lateralDist + dirZ * alongOffset;
      } else if (attempt < 9) {
        // Anchor near a reachable named POI zone with randomized offset
        const zone = attempt === 5 ? preferredZone : pick(shuffledZones);
        const angle = randFloat(0, Math.PI * 2);
        const radius = randFloat(8, Math.max(24, zone.radius * 1.15));
        candX = zone.x + Math.cos(angle) * radius;
        candZ = zone.z + Math.sin(angle) * radius;
      } else {
        // Uniform random open-island scatter fallback
        candX = randFloat(-maxBound, maxBound);
        candZ = randFloat(-maxBound, maxBound);
      }

      candX = Math.max(-maxBound, Math.min(maxBound, candX));
      candZ = Math.max(-maxBound, Math.min(maxBound, candZ));

      const minSepSq = attempt < 6 ? 28 * 28 : 16 * 16;
      let crowded = false;
      for (let k = 0; k < chosenDropTargets.length; k++) {
        const ox = chosenDropTargets[k].x - candX;
        const oz = chosenDropTargets[k].z - candZ;
        if (ox * ox + oz * oz < minSepSq) {
          crowded = true;
          break;
        }
      }
      dropTargetX = Number(candX.toFixed(1));
      dropTargetZ = Number(candZ.toFixed(1));
      if (!crowded) break;
    }
    chosenDropTargets.push({ x: dropTargetX, z: dropTargetZ });

    const startWeapon: WeaponId = isBr ? 'knife' : pickWeightedWeaponId(Math.random);
    const wDef = getWeaponDef(startWeapon);
    const startX = isBr && planeFlight ? planeFlight.startX : sp.x;
    const startY = isBr && planeFlight ? planeFlight.altitude - 2 : sp.y;
    const startZ = isBr && planeFlight ? planeFlight.startZ : sp.z;

    bots.push({
      id: `bot-${i + 1}`,
      name: label,
      team,
      dropPhase: isBr && planeFlight ? 'plane' : 'ground',
      weaponId: startWeapon,
      x: startX,
      y: startY,
      z: startZ,
      vy: 0,
      yaw: isBr && planeFlight ? planeFlight.yaw : sp.yaw,
      pitch: 0,
      speed: 0,
      grounded: !(isBr && planeFlight),
      hp: MAX_HEALTH,
      alive: true,
      kills: 0,
      deaths: 0,
      avatar,
      eyeHeight: computeAvatarEyeHeight(avatar),
      aiState: isBr ? 'loot' : 'patrol',
      targetWaypoint: findNearestWaypoint(sp.x, sp.y, sp.z),
      patrolSteps: 0,
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      strafeTimer: randFloat(0.85, 1.55),
      jumpCooldown: randFloat(1.4, 3.6),
      tacticalPushBias: randFloat(-0.22, 0.34),
      fireCooldown: randFloat(0.25, 0.65),
      burstLeft: assignBurstSize(wDef.category),
      reactionTimer: randFloat(0.28, 0.5),
      firstShotInEng: true,
      ammo: isBr ? 0 : Math.max(6, wDef.magSize),
      reserveAmmo: isBr ? 0 : Math.max(wDef.magSize * 2, wDef.startReserve),
      reloadTimer: 0,
      medkits: isBr ? 0 : 1,
      healTimer: 0,
      respawnTimer: 0,
      stuckTimer: 0,
      lastX: startX,
      lastZ: startZ,
      lastTargetId: null,
      alertTimer: 0,
      alertX: startX,
      alertZ: startZ,
      jumpProgress,
      jumpDelay: clampedDelay,
      planeTimeOnBoard: 0,
      dropTargetX,
      dropTargetZ,
      exitSide,
      glideCurveAngle: exitSide * randFloat(0.14, 0.48),
      glideSpeedMult: randFloat(0.84, 1.18),
      descentRateMult: randFloat(0.86, 1.14),
      scavengeTimer: randFloat(12.0, 17.5),
      dryAmmoTimer: 0,
    });
  }
  return bots;
}

export function stepBots(
  bots: BotAgent[],
  allTargets: CombatTarget[],
  dt: number,
  callbacks: BotStepCallbacks,
  options: BotStepOptions,
): void {
  const { matchMode, planePos, dynamicBuilds, lootItems } = options;
  const claimedLootIds = new Set<string>();

  for (let i = 0; i < bots.length; i++) {
    const bot = bots[i];
    if (!bot.alive) {
      if (matchMode === 'battle_royale') continue;
      bot.respawnTimer -= dt;
      if (bot.respawnTimer <= 0) {
        const avoid = allTargets.filter((t) => t.alive && t.id !== bot.id);
        const sp =
          matchMode === 'duel' && (bot.team === 1 || bot.team === 2)
            ? pickTeamSpawn(bot.team, avoid)
            : pickBestSpawn(avoid);
        bot.x = sp.x;
        bot.y = sp.y;
        bot.z = sp.z;
        bot.vy = 0;
        bot.yaw = sp.yaw;
        bot.pitch = 0;
        bot.hp = MAX_HEALTH;
        bot.dropPhase = 'ground';
        const wDef = getWeaponDef(bot.weaponId === 'knife' ? 'm41c' : bot.weaponId);
        bot.weaponId = wDef.id;
        bot.ammo = wDef.magSize;
        bot.reserveAmmo = Math.max(wDef.magSize * 2, wDef.startReserve);
        bot.medkits = 1;
        bot.healTimer = 0;
        bot.reloadTimer = 0;
        bot.alive = true;
        bot.aiState = 'patrol';
        bot.targetWaypoint = findNearestWaypoint(sp.x, sp.y, sp.z);
        bot.lastTargetId = null;
        bot.alertTimer = 0;
        bot.firstShotInEng = true;
      }
      continue;
    }

    // 0. Waiting aboard the pre-match staging plane cabin during the 20s countdown
    if (bot.dropPhase === 'staging') {
      bot.speed = 0;
      bot.grounded = true;
      bot.planeTimeOnBoard = 0;
      continue;
    }

    // 1. Riding aboard the Battle Royale transport plane — wait for each bot's randomized timer/progress
    if (bot.dropPhase === 'plane') {
      if (!planePos) {
        // Hold safely inside the aircraft if plane telemetry isn't sampled yet on a transition frame
        bot.speed = 0;
        bot.grounded = false;
        continue;
      }
      bot.planeTimeOnBoard += dt;
      bot.x = planePos.x;
      bot.y = planePos.y - 2.4;
      bot.z = planePos.z;
      bot.yaw = planePos.yaw;
      bot.grounded = false;
      bot.speed = 0;

      const reachedDrop =
        planePos.finished ||
        (planePos.progress >= bot.jumpProgress && bot.planeTimeOnBoard >= bot.jumpDelay * 0.78);
      if (reachedDrop) {
        bot.dropPhase = 'parachuting';
        // Kick outward slightly to the left or right of the plane's flight vector
        const rightX = Math.cos(planePos.yaw);
        const rightZ = -Math.sin(planePos.yaw);
        const kick = randFloat(2.2, 5.2) * bot.exitSide;
        const trail = randFloat(-2.5, 2.5);
        bot.x += rightX * kick - Math.sin(planePos.yaw) * trail;
        bot.z += rightZ * kick - Math.cos(planePos.yaw) * trail;
        bot.vy = randFloat(-9.8, -7.2);
      }
      continue;
    }

    // 2. Smooth randomized parachute glide toward independent landing coordinate with decaying flare angle
    if (bot.dropPhase === 'parachuting') {
      const dx = bot.dropTargetX - bot.x;
      const dz = bot.dropTargetZ - bot.z;
      const dist = Math.hypot(dx, dz);
      const baseSpeed = dist > 5 ? (bot.y > 32 ? 25.5 : 18.0) : 3.2;
      const glideSpeed = baseSpeed * bot.glideSpeedMult;

      let mx = 0;
      let mz = 0;
      if (dist > 0.5) {
        const ndx = dx / dist;
        const ndz = dz / dist;
        // Gently decay lateral glide angle as altitude lowers so bots fan out visually yet land on target
        const altFactor = Math.max(0, Math.min(1, (bot.y - 16) / 68));
        const curve = dist > 18 ? bot.glideCurveAngle * altFactor : 0;
        const cosC = Math.cos(curve);
        const sinC = Math.sin(curve);
        mx = ndx * cosC - ndz * sinC;
        mz = ndx * sinC + ndz * cosC;
        const desiredYaw = Math.atan2(-mx, -mz);
        bot.yaw += normalizeAngle(desiredYaw - bot.yaw) * Math.min(1, dt * 4.2);
      }

      const baseDescent = bot.y > 34 ? -9.5 : -6.2;
      const descent = baseDescent * bot.descentRateMult;
      const res = resolveEntityPhysics(
        bot.x + mx * glideSpeed * dt,
        bot.y,
        bot.z + mz * glideSpeed * dt,
        descent,
        bot.eyeHeight + 0.16,
        dt,
        0,
        dynamicBuilds,
        bot.x,
        bot.z,
      );
      bot.x = res.x;
      bot.y = res.y;
      bot.z = res.z;
      bot.vy = res.vy;
      bot.grounded = res.grounded;
      bot.speed = glideSpeed * 0.3;
      if (res.grounded) {
        bot.dropPhase = 'ground';
        bot.vy = 0;
        bot.targetWaypoint = findNearestWaypoint(bot.x, bot.y, bot.z);
        bot.lastX = bot.x;
        bot.lastZ = bot.z;
      }
      continue;
    }

    // Timers on the ground
    bot.jumpCooldown = Math.max(0, bot.jumpCooldown - dt);
    bot.alertTimer = Math.max(0, bot.alertTimer - dt);

    // 3. Reload completion (draws from realistic reserveAmmo)
    if (bot.reloadTimer > 0) {
      bot.reloadTimer -= dt;
      if (bot.reloadTimer <= 0) {
        const curDef = getWeaponDef(bot.weaponId);
        const needed = Math.max(0, curDef.magSize - bot.ammo);
        const load = Math.min(needed, bot.reserveAmmo);
        if (load > 0) {
          bot.ammo += load;
          bot.reserveAmmo -= load;
        } else if (matchMode !== 'battle_royale') {
          bot.ammo = Math.max(6, curDef.magSize);
          bot.reserveAmmo = curDef.magSize * 2;
        }
        bot.reloadTimer = 0;
      }
    }

    // 4. Medkit pass-by collection so bots scoop up helpful supplies right at their feet
    if (lootItems) {
      const pickupRadSq = 3.1 * 3.1;
      for (let l = 0; l < lootItems.length; l++) {
        const item = lootItems[l];
        if (item.taken) continue;
        const dSq = (item.x - bot.x) ** 2 + (item.z - bot.z) ** 2;
        if (dSq > pickupRadSq) continue;
        if (item.kind === 'medkit' && bot.medkits < MAX_MEDKITS) {
          consumeLootItem(bot, item, callbacks);
        } else if (item.kind === 'ammo' && bot.weaponId !== 'knife') {
          const curDef = getWeaponDef(bot.weaponId);
          if (bot.reserveAmmo < curDef.maxReserve) {
            consumeLootItem(bot, item, callbacks);
          }
        } else if (item.kind === 'weapon' && item.weaponId) {
          const curDef = getWeaponDef(bot.weaponId);
          const candDef = getWeaponDef(item.weaponId);
          const wantsUpgrade =
            bot.weaponId === 'knife' ||
            (!isPrimaryFirearm(curDef.category) && isPrimaryFirearm(candDef.category)) ||
            (bot.ammo + bot.reserveAmmo <= 4 && item.weaponId !== bot.weaponId);
          if (wantsUpgrade) {
            consumeLootItem(bot, item, callbacks);
          }
        }
      }
    }

    const weaponDef = getWeaponDef(bot.weaponId);
    const hasFirearm = bot.weaponId !== 'knife';
    const totalAmmo = hasFirearm ? bot.ammo + bot.reserveAmmo : 0;
    const isOutOfAmmo = hasFirearm && totalAmmo <= 0;
    const isLowAmmo = hasFirearm && totalAmmo <= Math.max(8, Math.round(weaponDef.magSize * 0.65));
    const isArmed = hasFirearm && (bot.ammo > 0 || bot.reserveAmmo > 0);

    // Safety fallback only if a bot truly couldn't reach any ground weapon after landing
    if (!hasFirearm) {
      bot.scavengeTimer -= dt;
      if (bot.scavengeTimer <= 0) {
        const fallbackId = pick(['g19', 'ump45', 'mp5sd', 'm870', 'm41c'] as const);
        const fDef = getWeaponDef(fallbackId);
        bot.weaponId = fallbackId;
        bot.ammo = fDef.magSize;
        bot.reserveAmmo = Math.max(fDef.magSize * 2, fDef.pickupAmmo);
        bot.burstLeft = assignBurstSize(fDef.category);
      }
    } else if (isOutOfAmmo) {
      bot.dryAmmoTimer += dt;
      if (bot.dryAmmoTimer > 9.0) {
        bot.dryAmmoTimer = 0;
        bot.reserveAmmo = weaponDef.magSize * 2;
        bot.reloadTimer = Math.max(1.4, weaponDef.reloadTime);
      }
    } else {
      bot.dryAmmoTimer = 0;
    }

    // 5. Acquire nearest alive hostile target with clear line of sight
    const eyeY = bot.y + bot.eyeHeight * 0.92;
    let visibleTarget: CombatTarget | null = null;
    let visibleDist = Math.min(88, Math.max(56, weaponDef.range * 0.56));
    if (isArmed) {
      let visibleDistSq = visibleDist * visibleDist;
      for (let j = 0; j < allTargets.length; j++) {
        const t = allTargets[j];
        if (!t.alive || t.id === bot.id || t.dropPhase === 'plane' || t.dropPhase === 'staging') continue;
        if (bot.team !== 0 && t.team === bot.team) continue;
        const tx = t.x - bot.x;
        const tz = t.z - bot.z;
        const horizSq = tx * tx + tz * tz;
        if (horizSq >= visibleDistSq) continue;
        const ty = t.y + t.eyeHeight * 0.72 - eyeY;
        const distSq = horizSq + ty * ty;
        if (distSq >= visibleDistSq || distSq < 0.16) continue;
        const dist = Math.sqrt(distSq);
        const ray = raycastMapDistance(bot.x, eyeY, bot.z, tx / dist, ty / dist, tz / dist, dist - 0.35, dynamicBuilds);
        if (!ray.hit) {
          visibleDist = dist;
          visibleDistSq = distSq;
          visibleTarget = t;
        }
      }
    }

    if (visibleTarget) {
      bot.alertX = visibleTarget.x;
      bot.alertZ = visibleTarget.z;
      bot.alertTimer = 3.2;
    }

    // 6. Active ground loot search (weapons when unarmed/empty, upgrades, ammo, medkits)
    let lootGoal: LootItem | null = null;
    if (lootItems) {
      if (!hasFirearm) {
        const found = findBestLoot(
          bot,
          lootItems,
          claimedLootIds,
          (it) => it.kind === 'weapon' && Boolean(it.weaponId),
          108,
        );
        lootGoal = found.item;
      } else if (isOutOfAmmo) {
        const found = findBestLoot(
          bot,
          lootItems,
          claimedLootIds,
          (it) => it.kind === 'ammo' || (it.kind === 'weapon' && Boolean(it.weaponId)),
          96,
        );
        lootGoal = found.item;
      } else if (!visibleTarget) {
        if (bot.hp < 72 && bot.medkits < 3) {
          lootGoal = findBestLoot(bot, lootItems, claimedLootIds, (it) => it.kind === 'medkit', 58).item;
        }
        if (!lootGoal && isLowAmmo) {
          lootGoal = findBestLoot(
            bot,
            lootItems,
            claimedLootIds,
            (it) => it.kind === 'ammo' || (it.kind === 'weapon' && Boolean(it.weaponId)),
            72,
          ).item;
        }
        if (!lootGoal && !isPrimaryFirearm(weaponDef.category)) {
          lootGoal = findBestLoot(
            bot,
            lootItems,
            claimedLootIds,
            (it) => it.kind === 'weapon' && Boolean(it.weaponId) && isPrimaryFirearm(getWeaponDef(it.weaponId!).category),
            44,
          ).item;
        }
        if (!lootGoal && bot.medkits < 2) {
          lootGoal = findBestLoot(bot, lootItems, claimedLootIds, (it) => it.kind === 'medkit', 46).item;
        }
      }

      if (lootGoal) {
        claimedLootIds.add(lootGoal.id);
        const dSq = (lootGoal.x - bot.x) ** 2 + (lootGoal.z - bot.z) ** 2;
        if (dSq < 3.1 * 3.1) {
          consumeLootItem(bot, lootGoal, callbacks);
          lootGoal = null;
        }
      }
    }

    // 7. Tactical state selection (loot, heal when hurt & safe, cover, reload, engage, alert patrol)
    const safeToHeal = !visibleTarget || visibleDist >= 26;
    const wantsHeal = bot.hp <= 56 && bot.medkits > 0 && hasFirearm;

    if ((!hasFirearm || isOutOfAmmo) && lootGoal) {
      bot.healTimer = 0;
      bot.aiState = 'loot';
    } else if (bot.healTimer > 0) {
      if ((visibleTarget && visibleDist < 12) || bot.hp >= MAX_HEALTH || bot.medkits <= 0) {
        bot.healTimer = 0;
        bot.aiState = visibleTarget ? (bot.hp < 40 ? 'cover' : 'engage') : 'patrol';
      } else {
        bot.aiState = 'heal';
        bot.healTimer -= dt;
        if (bot.healTimer <= 0) {
          bot.healTimer = 0;
          bot.medkits = Math.max(0, bot.medkits - 1);
          bot.hp = Math.min(MAX_HEALTH, bot.hp + MEDKIT_HEAL_AMOUNT);
          callbacks.onHeal?.(bot);
          bot.aiState = visibleTarget ? 'engage' : 'patrol';
        }
      }
    } else if (wantsHeal && safeToHeal && bot.reloadTimer <= 0) {
      bot.healTimer = MEDKIT_USE_DURATION;
      bot.aiState = 'heal';
    } else if (bot.reloadTimer > 0) {
      bot.aiState = 'reload';
    } else if (hasFirearm && bot.ammo <= 0 && bot.reserveAmmo > 0) {
      bot.reloadTimer = Math.max(1.35, weaponDef.reloadTime);
      bot.targetWaypoint = findNearestWaypoint(bot.x, bot.y, bot.z, true);
      bot.aiState = 'reload';
    } else if (visibleTarget) {
      if (bot.lastTargetId !== visibleTarget.id) {
        bot.reactionTimer = bot.alertTimer > 0.5 ? randFloat(0.2, 0.38) : randFloat(0.28, 0.52);
        bot.firstShotInEng = true;
        bot.lastTargetId = visibleTarget.id;
      }
      if ((bot.hp < 40 || (wantsHeal && !safeToHeal)) && visibleDist > 9) {
        if (bot.aiState !== 'cover') {
          bot.targetWaypoint = findNearestWaypoint(bot.x, bot.y, bot.z, true);
        }
        bot.aiState = 'cover';
      } else {
        bot.aiState = 'engage';
      }
    } else if (lootGoal) {
      bot.lastTargetId = null;
      bot.aiState = 'loot';
    } else {
      bot.lastTargetId = null;
      bot.aiState = 'patrol';
    }

    // 8. Steering & tactical movement
    let moveX = 0;
    let moveZ = 0;
    let moveSpeed = 5.6;
    let desiredYaw = bot.yaw;
    let desiredPitch = 0;

    if (bot.aiState === 'heal') {
      // Slow crouch-like sidestep behind cover while applying medkit
      moveSpeed = 1.25;
      if (bot.alertTimer > 0) {
        desiredYaw = Math.atan2(-(bot.alertX - bot.x), -(bot.alertZ - bot.z));
      }
      const rightX = Math.cos(desiredYaw) * bot.strafeDir;
      const rightZ = -Math.sin(desiredYaw) * bot.strafeDir;
      moveX = rightX * 0.5;
      moveZ = rightZ * 0.5;
    } else if (bot.aiState === 'loot' && lootGoal) {
      const dx = lootGoal.x - bot.x;
      const dz = lootGoal.z - bot.z;
      const hDist = Math.hypot(dx, dz);
      if (hDist > 0.1) {
        moveX = dx / hDist;
        moveZ = dz / hDist;
        desiredYaw = Math.atan2(-moveX, -moveZ);
      }
      moveSpeed = !hasFirearm ? 7.2 : 6.4;
    } else if (bot.aiState === 'patrol' || bot.aiState === 'cover' || bot.aiState === 'reload') {
      if (bot.aiState === 'patrol' && bot.alertTimer > 0 && isArmed) {
        // Cautiously turn and advance toward recent threat / incoming gunfire
        const ax = bot.alertX - bot.x;
        const az = bot.alertZ - bot.z;
        const aDist = Math.hypot(ax, az);
        if (aDist > 3.5) {
          moveX = ax / aDist;
          moveZ = az / aDist;
          desiredYaw = Math.atan2(-moveX, -moveZ);
          moveSpeed = 6.1;
        } else {
          bot.alertTimer = 0;
        }
      } else {
        const wp = WAYPOINTS[bot.targetWaypoint] ?? WAYPOINTS[0];
        const dx = wp.x - bot.x;
        const dz = wp.z - bot.z;
        const horizDist = Math.hypot(dx, dz);

        if (horizDist < 2.2 && Math.abs(wp.y - bot.y) < 1.8) {
          bot.targetWaypoint = pickNextPatrolWaypoint(bot, matchMode);
        } else if (horizDist > 0.05) {
          moveX = dx / horizDist;
          moveZ = dz / horizDist;
          desiredYaw = Math.atan2(-moveX, -moveZ);
        }
        moveSpeed = bot.aiState === 'cover' ? 6.8 : bot.aiState === 'reload' ? 6.0 : 5.7;

        if (visibleTarget && (bot.aiState === 'cover' || bot.aiState === 'reload')) {
          desiredYaw = Math.atan2(-(visibleTarget.x - bot.x), -(visibleTarget.z - bot.z));
        }
      }
    }

    if (bot.aiState === 'engage' && visibleTarget) {
      const ex = visibleTarget.x - bot.x;
      const ey = visibleTarget.y + visibleTarget.eyeHeight * 0.72 - eyeY;
      const ez = visibleTarget.z - bot.z;
      const hDist = Math.max(0.01, Math.hypot(ex, ez));
      const fwdX = ex / hDist;
      const fwdZ = ez / hDist;
      desiredYaw = Math.atan2(-fwdX, -fwdZ);
      desiredPitch = Math.atan2(ey, hDist);

      bot.strafeTimer -= dt;
      if (bot.strafeTimer <= 0) {
        bot.strafeTimer = randFloat(0.72, 1.42);
        bot.strafeDir = -bot.strafeDir;
        // Occasional tactical jump during mid/close gunfights
        if (bot.grounded && bot.jumpCooldown <= 0 && hDist < 34 && Math.random() < 0.22) {
          bot.vy = 7.5;
          bot.jumpCooldown = randFloat(2.4, 4.8);
        }
      }
      const rightX = -fwdZ * bot.strafeDir;
      const rightZ = fwdX * bot.strafeDir;
      const prefDist = preferredEngageDistance(weaponDef.category);
      let radial = bot.tacticalPushBias;
      if (hDist > prefDist * 1.12) radial = 0.78;
      else if (hDist < prefDist * 0.45) radial = -0.68;

      moveX = rightX * 0.85 + fwdX * radial;
      moveZ = rightZ * 0.85 + fwdZ * radial;
      const mLen = Math.hypot(moveX, moveZ);
      if (mLen > 0.01) {
        moveX /= mLen;
        moveZ /= mLen;
      }
      moveSpeed = 4.65 * weaponDef.moveSpeedMult;
    }

    const turnRate = bot.aiState === 'engage' ? 9.6 : 8.2;
    const yawDiff = normalizeAngle(desiredYaw - bot.yaw);
    bot.yaw += yawDiff * Math.min(1, dt * turnRate);
    bot.pitch += (desiredPitch - bot.pitch) * Math.min(1, dt * turnRate);

    const res = resolveEntityPhysics(
      bot.x + moveX * moveSpeed * dt,
      bot.y,
      bot.z + moveZ * moveSpeed * dt,
      bot.vy,
      bot.eyeHeight + 0.16,
      dt,
      24,
      dynamicBuilds,
      bot.x,
      bot.z,
    );
    bot.x = res.x;
    bot.y = res.y;
    bot.z = res.z;
    bot.vy = res.vy;
    bot.grounded = res.grounded;
    bot.speed = Math.hypot(moveX, moveZ) * moveSpeed;

    const moved = Math.hypot(bot.x - bot.lastX, bot.z - bot.lastZ);
    if (moved < 0.018 && bot.speed > 1.5) {
      bot.stuckTimer += dt;
      if (res.hitWall && bot.grounded && bot.stuckTimer > 0.32) {
        bot.vy = 8.4;
      }
      if (bot.stuckTimer > 1.1) {
        bot.stuckTimer = 0;
        bot.strafeDir = -bot.strafeDir;
        bot.alertTimer = 0;
        bot.targetWaypoint = Math.floor(Math.random() * WAYPOINTS.length);
      }
    } else {
      bot.stuckTimer = 0;
    }
    bot.lastX = bot.x;
    bot.lastZ = bot.z;

    // 9. Medium-skill weapon firing (reaction delay, controlled bursts, fair accuracy & slight spread)
    bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
    if (
      isArmed &&
      bot.ammo > 0 &&
      visibleTarget &&
      bot.reloadTimer <= 0 &&
      bot.healTimer <= 0 &&
      (bot.aiState === 'engage' || bot.aiState === 'cover')
    ) {
      bot.reactionTimer -= dt;
      if (bot.reactionTimer <= 0 && bot.fireCooldown <= 0 && Math.abs(yawDiff) < 0.3) {
        bot.ammo -= 1;
        bot.burstLeft -= 1;
        const shotGap = Math.max(0.1, Math.min(1.12, (60 / weaponDef.fireRateRpm) * 1.38));
        bot.fireCooldown = bot.burstLeft <= 0 ? randFloat(0.46, 0.88) : shotGap;
        if (bot.burstLeft <= 0) {
          bot.burstLeft = assignBurstSize(weaponDef.category);
        }
        if (bot.ammo <= 0 && bot.reserveAmmo > 0) {
          bot.reloadTimer = Math.max(1.35, weaponDef.reloadTime);
          bot.targetWaypoint = findNearestWaypoint(bot.x, bot.y, bot.z, true);
        }

        const ox = bot.x - Math.sin(bot.yaw) * 0.48 + Math.cos(bot.yaw) * 0.22;
        const oy = eyeY - 0.16;
        const oz = bot.z - Math.cos(bot.yaw) * 0.48 - Math.sin(bot.yaw) * 0.22;

        const targetCenterY = visibleTarget.y + visibleTarget.eyeHeight * 0.68;
        const tx = visibleTarget.x - ox;
        const ty = targetCenterY - oy;
        const tz = visibleTarget.z - oz;
        const dist = Math.max(0.1, Math.hypot(tx, ty, tz));

        // Fair medium-skill hit probability with slight penalty on opening reaction shot or mid-jump
        let hitChance = Math.max(0.14, Math.min(0.44, 0.5 - dist * 0.0056));
        if (bot.firstShotInEng) {
          hitChance *= 0.78;
          bot.firstShotInEng = false;
        }
        if (!bot.grounded) hitChance *= 0.76;
        if (bot.aiState === 'cover') hitChance *= 0.82;
        const didHit = Math.random() < hitChance;

        let hx = visibleTarget.x;
        let hy = targetCenterY;
        let hz = visibleTarget.z;
        let hitZone: HitZone = 'torso';
        let hitBuildId: string | null = null;
        if (didHit) {
          const r = Math.random();
          if (r < 0.12) {
            hitZone = 'head';
            hy = visibleTarget.y + visibleTarget.eyeHeight;
          } else if (r < 0.7) {
            hitZone = 'torso';
          } else if (r < 0.86) {
            hitZone = 'arm';
          } else {
            hitZone = 'leg';
            hy = visibleTarget.y + visibleTarget.eyeHeight * 0.3;
          }
        } else {
          const spread = 0.042 + dist * 0.0016;
          const dx = tx / dist + (Math.random() - 0.5) * spread * 2;
          const dy = ty / dist + (Math.random() - 0.5) * spread * 1.4;
          const dz = tz / dist + (Math.random() - 0.5) * spread * 2;
          const len = Math.hypot(dx, dy, dz);
          const ray = raycastMapDistance(ox, oy, oz, dx / len, dy / len, dz / len, 98, dynamicBuilds);
          hx = ox + (dx / len) * ray.dist;
          hy = oy + (dy / len) * ray.dist;
          hz = oz + (dz / len) * ray.dist;
          hitBuildId = ray.buildId;
        }

        callbacks.onShot(bot, ox, oy, oz, hx, hy, hz, didHit ? visibleTarget : null, hitZone, hitBuildId);
      }
    }
  }
}

export function serializeBot(bot: BotAgent): BotSyncState {
  return {
    id: bot.id,
    name: bot.name,
    team: bot.team,
    dropPhase: bot.dropPhase,
    weaponId: bot.weaponId,
    x: Number(bot.x.toFixed(2)),
    y: Number(bot.y.toFixed(2)),
    z: Number(bot.z.toFixed(2)),
    yaw: Number(bot.yaw.toFixed(3)),
    pitch: Number(bot.pitch.toFixed(3)),
    speed: Number(bot.speed.toFixed(2)),
    grounded: bot.grounded,
    hp: bot.hp,
    alive: bot.alive,
    kills: bot.kills,
    deaths: bot.deaths,
    avatar: bot.avatar,
  };
}

export function respawnTimerValue(): number {
  return RESPAWN_SECONDS;
}
