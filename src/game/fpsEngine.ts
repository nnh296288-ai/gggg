import * as THREE from 'three';
import {
  CHUNK_LOAD_RADIUS,
  generateMapLoot,
  pickBestSpawn,
  pickTeamSpawn,
  raycastMapDistance,
  resolveEntityPhysics,
  TOTAL_CHUNKS,
  worldToChunkCoord,
} from '../shared/mapData';
import {
  BUILD_COOLDOWN,
  BUILD_PIECE_SPECS,
  computeAvatarEyeHeight,
  createPlaneFlightPath,
  KILL_BUILD_MATS_REWARD,
  MAX_BUILD_MATS,
  MAX_HEALTH,
  MAX_MEDKITS,
  MAX_ROOM_BUILDS,
  MAX_ROOM_PLAYERS,
  MEDKIT_HEAL_AMOUNT,
  MEDKIT_USE_DURATION,
  RANKED_MAX_PLAYERS,
  RANKED_STAGING_SECONDS,
  RESPAWN_SECONDS,
  samplePlanePosition,
  START_BUILD_MATS,
  type AvatarConfig,
  type BotSyncState,
  type BuildPieceKind,
  type BuiltStructure,
  type CompactTransform,
  type DropPhase,
  type HitZone,
  type KillFeedEntry,
  type LootItem,
  type MatchMode,
  type PlaneFlightPath,
  type PlayerSnapshot,
  type TeamId,
  type WsClientMessage,
  type WsServerMessage,
} from '../shared/types';
import {
  computeWeaponHitDamage,
  getWeaponDef,
  RARITY_COLORS,
  type WeaponId,
} from '../shared/weapons';
import { SoundEngine } from './audio';
import {
  alertBotFromDamage,
  createBots,
  respawnTimerValue,
  serializeBot,
  stepBots,
  type BotAgent,
  type CombatTarget,
} from './botController';
import { BuildVisualSystem, type BuildPreview } from './buildSystem';
import {
  animateCombatRig,
  animateVictoryDance,
  applyAvatarConfig,
  createCharacterRig,
  updateRigNameplate,
  type CharacterHitboxUserData,
  type CharacterRig,
} from './characterRig';
import {
  afterDraw,
  applyStudioEnvironment,
  cancelFrameHandle,
  createConfiguredRenderer,
  detectSoftwareGl,
  type FrameHandle,
} from './glUtils';
import { LootVisualSystem } from './lootSystem';
import { buildUrbanArena, type BuiltArena, type StreamingStats } from './mapBuilder';
import { TransportPlaneVisual } from './planeVisual';
import {
  createStagingCabinVisual,
  createVictoryFxVisual,
  STAGING_CABIN_Y,
  STAGING_HALF_L,
  STAGING_HALF_W,
  type StagingCabinVisual,
  type VictoryFxVisual,
} from './stagingCabin';
import { createWeaponViewModel, type WeaponViewModel } from './weaponViewModel';

export type DeviceMode = 'pc' | 'mobile';

export interface RadarDot {
  x: number;
  z: number;
  alive: boolean;
  isBot: boolean;
  team: TeamId;
  dropPhase: DropPhase;
}

export interface RadarBuildDot {
  x: number;
  z: number;
  kind: BuildPieceKind;
  rot: 0 | 1 | 2 | 3;
}

export interface WeaponSlotHud {
  index: 0 | 1 | 2;
  id: WeaponId | null;
  shortName: string;
  categoryLabel: string;
  rarityCss: string;
  ammo: number;
  reserve: number;
}

export interface LootPromptHud {
  id: string;
  kind: LootItem['kind'];
  title: string;
  subtitle: string;
  rarityCss: string;
}

export interface PlaneHudState {
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  x: number;
  z: number;
  yaw: number;
  progress: number;
  altitude: number;
}

export interface ScoreRow {
  id: string;
  name: string;
  team: TeamId;
  kills: number;
  deaths: number;
  alive: boolean;
  isLocal: boolean;
  isBot: boolean;
}

export interface SpectatingHudInfo {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  weaponName: string;
  weaponRarityCss: string;
  kills: number;
  alive: boolean;
}

export interface HudSnapshot {
  mode: 'menu' | 'solo' | 'multiplayer';
  matchMode: MatchMode;
  isRanked: boolean;
  stagingRemaining: number;
  spectatingName: string | null;
  spectatingInfo: SpectatingHudInfo | null;
  spectateNotice: string | null;
  isHost: boolean;
  localTeam: TeamId;
  alphaScore: number;
  bravoScore: number;
  roomCode: string | null;
  playerCount: number;
  maxPlayers: number;
  aliveCount: number;
  totalCombatants: number;
  brPlacement: number | null;
  brWinnerName: string | null;
  dropPhase: DropPhase;
  altitude: number;
  chuteDeployed: boolean;
  plane: PlaneHudState | null;
  hp: number;
  alive: boolean;
  respawnRemaining: number;
  killedBy: string | null;
  killedByHeadshot: boolean;
  activeSlot: 0 | 1 | 2;
  weaponId: WeaponId;
  weaponName: string;
  weaponCategory: string;
  weaponRarityCss: string;
  isMelee: boolean;
  scoped: boolean;
  preferredPrimary: WeaponId;
  slots: [WeaponSlotHud, WeaponSlotHud, WeaponSlotHud];
  ammo: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  medkits: number;
  maxMedkits: number;
  healing: boolean;
  healProgress: number;
  nearbyLoot: LootPromptHud | null;
  pickupNotice: string | null;
  ads: boolean;
  sliding: boolean;
  slideCooldownRatio: number;
  buildMode: boolean;
  buildPiece: BuildPieceKind;
  buildMaterials: number;
  maxBuildMaterials: number;
  buildValid: boolean;
  spreadPx: number;
  pointerLocked: boolean;
  hitmarker: 'none' | 'body' | 'head' | 'kill';
  damageFlash: number;
  damageAngleRad: number;
  currentZone: string;
  fps: number;
  pingMs: number | null;
  activeChunks: number;
  totalChunks: number;
  scoreboard: ScoreRow[];
  killFeed: KillFeedEntry[];
  radar: {
    localX: number;
    localZ: number;
    localYaw: number;
    enemies: RadarDot[];
    builds: RadarBuildDot[];
  };
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'error';
  connectionError: string | null;
}

interface WeaponSlotState {
  id: WeaponId;
  ammo: number;
  reserve: number;
}

interface RemoteEntity {
  id: string;
  name: string;
  isBot: boolean;
  team: TeamId;
  dropPhase: DropPhase;
  weaponId: WeaponId;
  rig: CharacterRig;
  avatar: AvatarConfig;
  curX: number;
  curY: number;
  curZ: number;
  curYaw: number;
  curPitch: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  targetPitch: number;
  speed: number;
  grounded: boolean;
  sliding: boolean;
  hp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  eyeHeight: number;
}

interface PooledTracer {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
}

interface PooledSpark {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

const SLIDE_DURATION = 0.68;
const SLIDE_COOLDOWN = 1.05;
const BUILD_ORDER: BuildPieceKind[] = ['wall', 'ramp', 'barrier'];

const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _hitPoint = new THREE.Vector3();
const _midPoint = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _raycaster = new THREE.Raycaster();

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

export class FpsGameEngine {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envTex: THREE.Texture;
  private arena: BuiltArena;
  private buildVisuals: BuildVisualSystem;
  private lootVisuals: LootVisualSystem;
  private planeVisual: TransportPlaneVisual;
  private stagingCabin: StagingCabinVisual;
  private victoryFx: VictoryFxVisual;
  private victoryRig: CharacterRig;
  private weapon: WeaponViewModel;
  private sound = new SoundEngine();

  private onHudUpdate: (snap: HudSnapshot) => void;
  private frameHandle: FrameHandle | null = null;
  private lastTime = 0;
  private worldTime = 0;
  private disposed = false;
  private hudEmitAccum = 0;
  private netEmitAccum = 0;
  private botSyncAccum = 0;
  private pingAccum = 0;
  private menuOrbitAngle = 0.65;

  // Performance metrics
  private fpsSamples = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private pingMs: number | null = null;
  private streamStats: StreamingStats = {
    activeChunks: 25,
    totalChunks: TOTAL_CHUNKS,
    currentZone: 'بلدة الطليعة',
  };

  // Match & room state
  private deviceMode: DeviceMode = 'pc';
  private mobileMoveX = 0;
  private mobileMoveY = 0;
  private mobileSprint = false;
  private mobileJumpQueued = false;
  private mode: 'menu' | 'solo' | 'multiplayer' = 'menu';
  private matchMode: MatchMode = 'battle_royale';
  private isRanked = false;
  private stagingRemaining = 0;
  private lastStagingWholeSec = 0;
  private spectateTargetId: string | null = null;
  private lastKillerId: string | null = null;
  private killerChain = new Map<string, string>();
  private spectateNotice: string | null = null;
  private spectateNoticeTimer = 0;
  private specCamInitialized = false;
  private specCamPos = new THREE.Vector3();
  private specCamLook = new THREE.Vector3();
  private victoryWinnerId: string | null = null;
  private victoryPlayed = false;
  private localId = 'local';
  private localName = 'مقاتل';
  private localTeam: TeamId = 0;
  private localAvatar: AvatarConfig;
  private localEyeHeight = 1.68;
  private currentEyeHeight = 1.68;
  private landDip = 0;
  private cameraRoll = 0;
  private hostId: string | null = null;
  private roomCode: string | null = null;
  private roomBotCount = 0;
  private maxPlayers = MAX_ROOM_PLAYERS;
  private brPlacement: number | null = null;
  private brWinnerName: string | null = null;
  private connectionStatus: HudSnapshot['connectionStatus'] = 'idle';
  private connectionError: string | null = null;
  private ws: WebSocket | null = null;

  // Plane drop & parachute state
  private dropPhase: DropPhase = 'ground';
  private planeFlight: PlaneFlightPath | null = null;
  private planeElapsed = 0;
  private chuteDeployed = false;

  // Local player physics & slide state
  private px = 0;
  private py = 0;
  private pz = 38;
  private vy = 0;
  private yaw = 0;
  private pitch = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private moveSpeed = 0;
  private footstepAccum = 0;

  private sliding = false;
  private slideTimer = 0;
  private slideCooldown = 0;
  private slideSpeed = 0;
  private slideDirX = 0;
  private slideDirZ = -1;
  private slideTiltSign = 1;

  // Quick-build state
  private buildMode = false;
  private buildPiece: BuildPieceKind = 'wall';
  private buildRotOffset = 0;
  private buildMaterials = START_BUILD_MATS;
  private buildCooldown = 0;
  private buildRegenAccum = 0;
  private buildPreview: BuildPreview | null = null;
  private builds: BuiltStructure[] = [];
  private localBuildSeq = 1;

  // Loot & medkit healing state
  private loot: LootItem[] = [];
  private nearbyLoot: LootItem | null = null;
  private medkits = 0;
  private healing = false;
  private healElapsed = 0;
  private pickupNotice: string | null = null;
  private pickupNoticeTimer = 0;

  // Health, inventory (Primary, Secondary, Combat Knife) & combat state
  private hp = MAX_HEALTH;
  private alive = true;
  private respawnRemaining = 0;
  private killedBy: string | null = null;
  private killedByHeadshot = false;
  private kills = 0;
  private deaths = 0;

  private preferredPrimary: WeaponId = 'm41c';
  private slots: [WeaponSlotState | null, WeaponSlotState | null, WeaponSlotState] = [
    null,
    null,
    { id: 'knife', ammo: 0, reserve: 0 },
  ];
  private activeSlot: 0 | 1 | 2 = 2;
  private fireCooldown = 0;
  private dryFireCooldown = 0;
  private triggerConsumed = false;
  private reloading = false;
  private reloadElapsed = 0;
  private recoilKickPitch = 0;
  private recoilKickYaw = 0;
  private dynamicSpread = 0;
  private sensitivity = 0.0021;

  // Feedback HUD state
  private hitmarker: HudSnapshot['hitmarker'] = 'none';
  private hitmarkerTimer = 0;
  private damageFlash = 0;
  private damageSourceX = 0;
  private damageSourceZ = 0;
  private killFeed: KillFeedEntry[] = [];
  private feedSeq = 1;

  // Input tracking
  private keys = new Set<string>();
  private firing = false;
  private ads = false;
  private pointerLocked = false;
  private hadPointerLock = false;
  private paused = false;
  private dragLooking = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pendingSwayX = 0;
  private pendingSwayY = 0;
  private activeContext = true;

  // Entities & pre-allocated VFX pools
  private remotes = new Map<string, RemoteEntity>();
  private botAgents: BotAgent[] = [];
  private tracerPool: PooledTracer[] = [];
  private sparkPool: PooledSpark[] = [];
  private tracerGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 4);
  private tracerMatLocal = new THREE.MeshBasicMaterial({ color: 0xffe49e });
  private tracerMatEnemy = new THREE.MeshBasicMaterial({ color: 0xff8a5b });
  private sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xffcf70 });

  constructor(
    container: HTMLElement,
    initialName: string,
    initialAvatar: AvatarConfig,
    onHudUpdate: (snap: HudSnapshot) => void,
  ) {
    this.container = container;
    this.localName = initialName;
    this.localAvatar = initialAvatar;
    this.localEyeHeight = computeAvatarEyeHeight(initialAvatar);
    this.currentEyeHeight = this.localEyeHeight;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = createConfiguredRenderer(container, this.isSoftwareGl);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      78,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.2,
      1500,
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.envTex = applyStudioEnvironment(this.renderer, this.scene, 0.55);
    this.arena = buildUrbanArena(
      this.scene,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.isSoftwareGl,
    );
    this.buildVisuals = new BuildVisualSystem(
      this.scene,
      this.arena.textures.buildPanel,
      this.isSoftwareGl,
    );
    this.lootVisuals = new LootVisualSystem(this.scene);
    this.planeVisual = new TransportPlaneVisual(this.scene);
    this.stagingCabin = createStagingCabinVisual(this.scene);
    this.victoryFx = createVictoryFxVisual(this.scene);
    this.victoryRig = createCharacterRig('local-victory', initialAvatar, {
      withWeapon: false,
      withNameplate: false,
      showHitboxes: false,
      castShadow: !this.isSoftwareGl,
    });
    this.victoryRig.root.visible = false;
    this.scene.add(this.victoryRig.root);
    this.weapon = createWeaponViewModel('m41c');
    this.weapon.root.visible = false;
    this.camera.add(this.weapon.root);

    for (let i = 0; i < 36; i++) {
      const mesh = new THREE.Mesh(this.tracerGeo, this.tracerMatLocal);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.tracerPool.push({ mesh, active: false, life: 0 });
    }
    for (let i = 0; i < 48; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparkPool.push({ mesh, active: false, vx: 0, vy: 0, vz: 0, life: 0 });
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastTime = performance.now();
    this.emitHud();
    this.loop();
  }

  public setActiveRender(active: boolean): void {
    this.activeContext = active;
    if (!active && this.pointerLocked) {
      document.exitPointerLock?.();
    }
  }

  public setLocalProfile(name: string, avatar: AvatarConfig): void {
    this.localName = name.trim() || 'مقاتل';
    this.localAvatar = avatar;
    this.localEyeHeight = computeAvatarEyeHeight(avatar);
    applyAvatarConfig(this.victoryRig, avatar, false);
    if (this.mode === 'multiplayer' && this.ws?.readyState === WebSocket.OPEN) {
      this.sendWs({ type: 'update_avatar', avatar });
    }
  }

  public setPreferredPrimary(weaponId: WeaponId): void {
    if (weaponId === 'knife') return;
    this.preferredPrimary = weaponId;
    // In Arena & Duel modes, allow immediate hot-swap to any of the 20 firearms
    if (this.mode !== 'menu' && this.matchMode !== 'battle_royale' && this.alive) {
      const def = getWeaponDef(weaponId);
      this.slots[0] = { id: def.id, ammo: def.magSize, reserve: def.startReserve };
      this.selectSlot(0);
      this.emitHud();
    }
  }

  public setSensitivity(sens: number): void {
    this.sensitivity = THREE.MathUtils.clamp(sens, 0.0007, 0.0055);
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  public setDeviceMode(mode: DeviceMode): void {
    this.deviceMode = mode;
    this.mobileMoveX = 0;
    this.mobileMoveY = 0;
    this.mobileSprint = false;
    this.mobileJumpQueued = false;
    this.firing = false;
    this.triggerConsumed = false;
    this.ads = false;
    this.dragLooking = false;
    if (mode === 'mobile' && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
      this.pointerLocked = false;
    }
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (this.mode === 'menu') return;
    this.paused = paused;
    if (paused) {
      this.firing = false;
      this.triggerConsumed = false;
      this.ads = false;
      this.dragLooking = false;
      this.mobileMoveX = 0;
      this.mobileMoveY = 0;
      this.mobileSprint = false;
      this.keys.clear();
      if (this.pointerLocked) {
        document.exitPointerLock?.();
      }
    }
    this.emitHud();
  }

  public setMobileMove(right: number, forward: number, sprint: boolean): void {
    this.mobileMoveX = THREE.MathUtils.clamp(right, -1, 1);
    this.mobileMoveY = THREE.MathUtils.clamp(forward, -1, 1);
    this.mobileSprint = sprint;
  }

  public applyMobileLook(dx: number, dy: number): void {
    if (this.mode === 'menu' || this.paused || !this.alive || !this.activeContext) return;
    const def = getWeaponDef(this.getActiveWeaponId());
    const mult =
      this.ads && !this.buildMode && this.dropPhase === 'ground'
        ? def.scopeOverlay
          ? 0.28
          : 0.58
        : 1.0;
    const touchScale = 1.45;
    this.yaw -= dx * this.sensitivity * touchScale * mult;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * this.sensitivity * touchScale * mult, -1.46, 1.46);
    this.pendingSwayX = dx * 0.00045;
    this.pendingSwayY = dy * 0.00045;
  }

  public setMobileFire(active: boolean): void {
    if (this.mode === 'menu' || this.paused || !this.alive || this.dropPhase !== 'ground') {
      this.firing = false;
      this.triggerConsumed = false;
      return;
    }
    if (this.buildMode) {
      if (active) this.tryPlaceBuild();
      return;
    }
    this.firing = active;
    if (active) {
      this.triggerConsumed = false;
    } else {
      this.triggerConsumed = false;
    }
  }

  public toggleMobileAds(): void {
    if (this.mode === 'menu' || this.paused || !this.alive || this.dropPhase !== 'ground' || this.buildMode) return;
    this.ads = !this.ads;
    this.emitHud();
  }

  public setMobileAds(active: boolean): void {
    if (this.mode === 'menu' || this.paused || !this.alive || this.dropPhase !== 'ground' || this.buildMode) {
      this.ads = false;
      return;
    }
    this.ads = active;
  }

  public triggerMobileJump(): void {
    if (this.mode === 'menu' || this.paused || !this.alive) return;
    if (this.dropPhase === 'parachuting' && !this.chuteDeployed) {
      this.jumpFromPlane();
      return;
    }
    if (this.dropPhase === 'ground') {
      this.mobileJumpQueued = true;
    }
  }

  public triggerMobileSlide(): void {
    this.tryStartSlide();
  }

  public triggerMobileReload(): void {
    if (this.mode === 'menu' || this.paused || !this.alive || this.dropPhase !== 'ground') return;
    if (this.buildMode) {
      this.buildRotOffset = (this.buildRotOffset + 1) % 4;
    } else {
      this.startReload();
    }
  }

  public triggerMobileBuildToggle(): void {
    if (this.mode === 'menu' || this.paused || !this.alive || this.dropPhase !== 'ground') return;
    this.toggleBuildMode();
  }

  public triggerMobileExitBuild(): void {
    if (this.buildMode) {
      this.exitBuildMode();
    }
  }

  public selectBuildPiece(kind: BuildPieceKind): void {
    this.buildPiece = kind;
    this.emitHud();
  }

  public selectWeaponSlot(slot: 0 | 1 | 2): void {
    if (this.buildMode) this.exitBuildMode();
    this.selectSlot(slot);
  }

  public triggerMobileLoot(): void {
    if (this.mode === 'menu' || this.paused || !this.alive || this.dropPhase !== 'ground') return;
    if (this.nearbyLoot) {
      this.pickupLootItem(this.nearbyLoot);
    }
  }

  public triggerMobileHeal(): void {
    this.tryStartHeal();
  }

  public requestPointerLock(): void {
    if (this.mode === 'menu') return;
    this.paused = false;
    if (this.deviceMode === 'mobile') {
      this.pointerLocked = false;
      this.emitHud();
      return;
    }
    try {
      const promise = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {});
      }
    } catch {
      // Safe fallback handled via mouse drag
    }
    this.emitHud();
  }

  public startSoloMatch(botCount: number, matchMode: MatchMode = 'battle_royale', primaryWeapon?: WeaponId): void {
    if (primaryWeapon && primaryWeapon !== 'knife') {
      this.preferredPrimary = primaryWeapon;
    }
    this.closeSocket();
    this.clearEntities();
    this.mode = 'solo';
    this.matchMode = matchMode;
    this.isRanked = false;
    this.stagingRemaining = 0;
    this.stagingCabin.setVisible(false);
    this.roomCode = null;
    this.localId = 'local';
    this.hostId = 'local';
    this.localTeam = matchMode === 'duel' ? 1 : 0;
    this.roomBotCount = Math.max(1, Math.min(RANKED_MAX_PLAYERS - 1, botCount));
    this.maxPlayers = this.roomBotCount + 1;
    this.pingMs = null;
    this.connectionStatus = 'idle';
    this.connectionError = null;
    this.paused = false;

    this.planeFlight = matchMode === 'battle_royale' ? createPlaneFlightPath() : null;
    this.planeElapsed = 0;
    this.loot = generateMapLoot(matchMode, Date.now());
    this.lootVisuals.setItems(this.loot);

    this.resetLocalMatchStats();
    this.applyInitialLoadout();
    if (matchMode === 'battle_royale' && this.planeFlight) {
      this.boardPlane(this.planeFlight);
    } else {
      this.spawnLocalOnGround([]);
    }

    this.botAgents = createBots(this.roomBotCount, {
      avoidPositions: [{ x: this.px, z: this.pz }],
      matchMode,
      planeFlight: this.planeFlight,
      localTeam: this.localTeam,
    });
    for (const bot of this.botAgents) {
      this.upsertRemoteEntity(serializeBot(bot), true);
    }

    this.streamStats = this.arena.updateStreaming(this.px, this.pz, true);
    this.emitHud();
    this.requestPointerLock();
  }

  public createMultiplayerRoom(
    botCount: number,
    matchMode: MatchMode = 'battle_royale',
    maxPlayers = matchMode === 'battle_royale' ? RANKED_MAX_PLAYERS : MAX_ROOM_PLAYERS,
    primaryWeapon?: WeaponId,
  ): void {
    if (primaryWeapon && primaryWeapon !== 'knife') {
      this.preferredPrimary = primaryWeapon;
    }
    const modeCap = matchMode === 'battle_royale' ? RANKED_MAX_PLAYERS : MAX_ROOM_PLAYERS;
    const clampedMax = Math.max(2, Math.min(modeCap, maxPlayers));
    const botCap = matchMode === 'battle_royale' ? RANKED_MAX_PLAYERS - 1 : 14;
    this.connectMultiplayer({
      type: 'create_room',
      name: this.localName,
      avatar: this.localAvatar,
      matchMode,
      maxPlayers: clampedMax,
      botCount: Math.max(0, Math.min(Math.min(botCap, clampedMax - 1), botCount)),
      weaponId: this.preferredPrimary,
    });
  }

  public startRankedBattleRoyale(): void {
    // 50 total combatants (local player + 49 smart AI bots) inside the 20s pre-match staging cabin
    this.isRanked = true;
    this.startSoloMatch(RANKED_MAX_PLAYERS - 1, 'battle_royale');
    this.isRanked = true;
    this.dropPhase = 'staging';
    this.stagingRemaining = RANKED_STAGING_SECONDS;
    this.lastStagingWholeSec = RANKED_STAGING_SECONDS;
    this.planeElapsed = 0;
    this.px = 0;
    this.py = STAGING_CABIN_Y;
    this.pz = 9.8;
    this.vy = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.grounded = true;
    this.sliding = false;
    this.weapon.root.visible = false;
    this.planeVisual.update(false, 0, 0, 0, 0, 0, this.worldTime);
    this.stagingCabin.setVisible(true);

    // Line up all 49 AI paratroopers in 4 staggered ranks along left & right walls facing the aisle
    const rankXs = [-3.28, -2.28, 3.28, 2.28];
    const totalBots = this.botAgents.length;
    const perRank = Math.ceil(totalBots / rankXs.length);
    for (let i = 0; i < totalBots; i++) {
      const bot = this.botAgents[i];
      const rank = i % rankXs.length;
      const slotInRank = Math.floor(i / rankXs.length);
      const countInRank = Math.min(perRank, Math.ceil((totalBots - rank) / rankXs.length));
      const span = Math.max(1, countInRank - 1);
      const isInner = rank === 1 || rank === 3;
      const isLeft = rank < 2;
      const zMin = isInner ? -12.6 : -13.5;
      const zMax = isInner ? 12.6 : 13.5;
      const bx = rankXs[rank];
      const bz = zMin + (slotInRank / span) * (zMax - zMin);
      const byaw = isLeft ? -Math.PI / 2 : Math.PI / 2;
      bot.dropPhase = 'staging';
      bot.x = bx;
      bot.y = STAGING_CABIN_Y;
      bot.z = bz;
      bot.yaw = byaw;
      bot.pitch = 0;
      bot.speed = 0;
      bot.grounded = true;
      const ent = this.remotes.get(bot.id);
      if (ent) {
        ent.dropPhase = 'staging';
        ent.curX = ent.targetX = bx;
        ent.curY = ent.targetY = STAGING_CABIN_Y;
        ent.curZ = ent.targetZ = bz;
        ent.curYaw = ent.targetYaw = byaw;
        ent.curPitch = ent.targetPitch = 0;
        ent.speed = 0;
        ent.grounded = true;
        updateRigNameplate(ent.rig, ent.name, ent.hp, true, ent.team);
      }
    }

    this.sound.playCountdownTick(false);
    this.emitHud();
  }

  public spectateKiller(): void {
    if (this.alive || this.matchMode !== 'battle_royale') return;
    const resolved = this.resolveLiveKillerChain(this.spectateTargetId ?? this.lastKillerId);
    this.spectateTargetId = resolved;
    if (!this.specCamInitialized) {
      this.specCamPos.copy(this.camera.position);
      this.specCamLook.set(this.px, this.py + 1.2, this.pz);
      this.specCamInitialized = true;
    }
    this.emitHud();
  }

  public cycleSpectateTarget(): void {
    if (this.alive || this.matchMode !== 'battle_royale') return;
    const aliveList: RemoteEntity[] = [];
    this.remotes.forEach((r) => {
      if (r.alive) aliveList.push(r);
    });
    if (aliveList.length === 0) {
      this.spectateTargetId = null;
      this.emitHud();
      return;
    }
    const curIdx = aliveList.findIndex((r) => r.id === this.spectateTargetId);
    this.spectateTargetId = aliveList[(curIdx + 1) % aliveList.length].id;
    this.emitHud();
  }

  private resolveLiveKillerChain(startId: string | null): string | null {
    const visited = new Set<string>();
    let cur = startId;
    while (cur && !visited.has(cur)) {
      visited.add(cur);
      const ent = this.remotes.get(cur);
      if (ent && ent.alive) return ent.id;
      cur = this.killerChain.get(cur) ?? null;
    }
    let fallback: string | null = null;
    this.remotes.forEach((r) => {
      if (!fallback && r.alive) fallback = r.id;
    });
    return fallback;
  }

  private recordEliminationForSpectate(victimId: string, victimName: string, killerId: string): void {
    if (this.matchMode !== 'battle_royale') return;
    if (killerId && victimId !== killerId) {
      this.killerChain.set(victimId, killerId);
    }
    if (victimId === this.localId) {
      this.lastKillerId = killerId;
      this.spectateTargetId = this.resolveLiveKillerChain(killerId);
      this.specCamPos.copy(this.camera.position);
      this.specCamLook.set(this.px, this.py + 1.2, this.pz);
      this.specCamInitialized = true;
      return;
    }
    if (!this.alive && victimId === this.spectateTargetId) {
      const nextId = this.resolveLiveKillerChain(killerId);
      if (nextId && nextId !== victimId) {
        this.spectateTargetId = nextId;
        const nextName = this.remotes.get(nextId)?.name ?? 'مقاتل';
        this.spectateNotice = `تم إقصاء ${victimName} — تم الانتقال لمشاهدة ${nextName}`;
        this.spectateNoticeTimer = 4.0;
      } else {
        this.spectateTargetId = null;
      }
    }
  }

  public joinMultiplayerRoom(code: string): void {
    const clean = code.trim().toUpperCase();
    if (clean.length < 4) {
      this.connectionStatus = 'error';
      this.connectionError = 'أدخل رمز غرفة صحيحاً (4 أحرف على الأقل).';
      this.emitHud();
      return;
    }
    this.connectMultiplayer({
      type: 'join_room',
      roomCode: clean,
      name: this.localName,
      avatar: this.localAvatar,
    });
  }

  public restartMatch(): void {
    if (this.mode === 'solo') {
      if (this.isRanked) {
        this.startRankedBattleRoyale();
      } else {
        this.startSoloMatch(this.roomBotCount, this.matchMode, this.preferredPrimary);
      }
    } else if (this.mode === 'multiplayer' && this.hostId === this.localId) {
      this.sendWs({ type: 'restart_match' });
    }
  }

  public switchTeam(): void {
    if (this.matchMode !== 'duel') return;
    if (this.mode === 'multiplayer') {
      this.sendWs({ type: 'switch_team' });
    } else {
      this.localTeam = this.localTeam === 1 ? 2 : 1;
      this.emitHud();
    }
  }

  public jumpFromPlane(): void {
    if (this.mode === 'menu' || !this.alive) return;
    if (this.dropPhase === 'plane') {
      this.dropPhase = 'parachuting';
      this.chuteDeployed = false;
      this.py -= 2.8;
      this.vy = -8.0;
      this.grounded = false;
      this.sound.playPlaneJump();
      this.emitHud();
    } else if (this.dropPhase === 'parachuting' && !this.chuteDeployed) {
      this.chuteDeployed = true;
      this.sound.playChuteOpen();
      this.emitHud();
    }
  }

  public leaveToMenu(): void {
    this.closeSocket();
    this.clearEntities();
    this.sound.cancelReload();
    this.mode = 'menu';
    this.isRanked = false;
    this.stagingRemaining = 0;
    this.spectateTargetId = null;
    this.victoryWinnerId = null;
    this.victoryPlayed = false;
    this.stagingCabin.setVisible(false);
    this.victoryFx.setActive(false);
    this.victoryRig.root.visible = false;
    this.roomCode = null;
    this.hostId = null;
    this.pingMs = null;
    this.firing = false;
    this.ads = false;
    this.sliding = false;
    this.healing = false;
    this.dropPhase = 'ground';
    this.planeFlight = null;
    this.planeVisual.update(false, 0, 0, 0, 0, 0, 0);
    this.exitBuildMode();
    this.keys.clear();
    this.weapon.root.visible = false;
    this.connectionStatus = 'idle';
    this.connectionError = null;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.streamStats = this.arena.updateStreaming(0, 0, true);
    this.emitHud();
  }

  private getActiveSlotState(): WeaponSlotState {
    return this.slots[this.activeSlot] ?? this.slots[2];
  }

  private getActiveWeaponId(): WeaponId {
    return this.getActiveSlotState().id;
  }

  private applyInitialLoadout(): void {
    if (this.matchMode === 'battle_royale') {
      // Battle Royale drops players empty-handed with Combat Knife only
      this.slots = [null, null, { id: 'knife', ammo: 0, reserve: 0 }];
      this.activeSlot = 2;
      this.medkits = 0;
      this.buildMaterials = 80;
    } else {
      const pDef = getWeaponDef(this.preferredPrimary);
      const sDef = getWeaponDef('g19');
      this.slots = [
        { id: pDef.id, ammo: pDef.magSize, reserve: pDef.startReserve },
        { id: sDef.id, ammo: sDef.magSize, reserve: sDef.startReserve },
        { id: 'knife', ammo: 0, reserve: 0 },
      ];
      this.activeSlot = 0;
      this.medkits = 2;
      this.buildMaterials = START_BUILD_MATS;
    }
    this.reloading = false;
    this.healing = false;
    this.sound.cancelReload();
    this.weapon.setWeapon(this.getActiveWeaponId());
  }

  private selectSlot(slot: 0 | 1 | 2): void {
    if (!this.slots[slot] || this.activeSlot === slot) return;
    this.activeSlot = slot;
    this.reloading = false;
    this.reloadElapsed = 0;
    this.cancelHeal();
    this.ads = false;
    this.triggerConsumed = false;
    this.sound.cancelReload();
    this.weapon.setWeapon(this.getActiveWeaponId());
    this.emitHud();
  }

  private cycleWeaponSlot(dir: 1 | -1): void {
    const order: (0 | 1 | 2)[] = [0, 1, 2].filter((s) => this.slots[s] !== null) as (0 | 1 | 2)[];
    if (order.length <= 1) return;
    const idx = order.indexOf(this.activeSlot);
    const next = order[(idx + dir + order.length) % order.length];
    this.selectSlot(next);
  }

  private enterBuildMode(): void {
    if (!this.alive || this.dropPhase !== 'ground') return;
    this.buildMode = true;
    this.ads = false;
    this.firing = false;
    this.cancelHeal();
    this.weapon.root.visible = false;
    this.emitHud();
  }

  private exitBuildMode(): void {
    if (!this.buildMode) return;
    this.buildMode = false;
    this.buildPreview = null;
    this.buildVisuals.updateGhost(null);
    this.triggerConsumed = false;
    if (this.alive && this.dropPhase === 'ground' && this.mode !== 'menu') {
      this.weapon.root.visible = true;
    }
    this.emitHud();
  }

  private toggleBuildMode(): void {
    if (this.buildMode) this.exitBuildMode();
    else this.enterBuildMode();
  }

  private boardPlane(flight: PlaneFlightPath): void {
    const pos = samplePlanePosition(flight, this.planeElapsed);
    this.px = pos.x;
    this.py = pos.y - 2;
    this.pz = pos.z;
    this.vy = 0;
    this.yaw = flight.yaw;
    this.pitch = -0.34;
    this.grounded = false;
    this.sliding = false;
    this.chuteDeployed = false;
    this.dropPhase = pos.finished ? 'parachuting' : 'plane';
    if (this.dropPhase === 'parachuting') {
      this.py = 66;
    }
    this.exitBuildMode();
    this.weapon.root.visible = false;
  }

  private showNotice(text: string): void {
    this.pickupNotice = text;
    this.pickupNoticeTimer = 2.0;
  }

  private tryStartHeal(): void {
    if (!this.alive || this.paused || this.dropPhase !== 'ground') return;
    if (this.healing || this.medkits <= 0 || this.hp >= MAX_HEALTH) return;
    this.exitBuildMode();
    this.reloading = false;
    this.sound.cancelReload();
    this.ads = false;
    this.firing = false;
    this.healing = true;
    this.healElapsed = 0;
    this.emitHud();
  }

  private cancelHeal(): void {
    if (!this.healing) return;
    this.healing = false;
    this.healElapsed = 0;
  }

  private pickupLootItem(item: LootItem): void {
    if (item.taken) return;

    if (item.kind === 'medkit') {
      if (this.medkits >= MAX_MEDKITS) return;
      this.medkits += 1;
      this.sound.playLootPickup(true);
      this.showNotice(`+1 حقيبة إسعاف (${this.medkits}/${MAX_MEDKITS})`);
    } else if (item.kind === 'ammo') {
      const bonus = item.ammoAmount ?? 45;
      let added = false;
      for (const idx of [this.activeSlot, 0, 1] as const) {
        const s = this.slots[idx];
        if (!s || s.id === 'knife') continue;
        const def = getWeaponDef(s.id);
        if (s.reserve < def.maxReserve) {
          s.reserve = Math.min(def.maxReserve, s.reserve + Math.max(def.magSize, bonus));
          added = true;
          break;
        }
      }
      if (!added) return;
      this.sound.playLootPickup(false);
      this.showNotice('تم تزويد الذخيرة');
    } else if (item.kind === 'weapon' && item.weaponId) {
      const def = getWeaponDef(item.weaponId);
      const ammoReserve = item.ammoAmount ?? def.pickupAmmo;
      // If player already holds this exact weapon, top up reserve ammo instead
      const dupIdx = this.slots.findIndex((s) => s && s.id === def.id);
      if (dupIdx === 0 || dupIdx === 1) {
        const slot = this.slots[dupIdx]!;
        slot.reserve = Math.min(def.maxReserve, slot.reserve + def.magSize + ammoReserve);
        this.sound.playLootPickup(false);
        this.showNotice(`تمت تعبئة ذخيرة ${def.shortName}`);
      } else {
        let targetSlot: 0 | 1 = 0;
        if (this.slots[0] === null) targetSlot = 0;
        else if (this.slots[1] === null) targetSlot = 1;
        else if (this.activeSlot === 1) targetSlot = 1;
        else targetSlot = 0;

        this.slots[targetSlot] = { id: def.id, ammo: def.magSize, reserve: ammoReserve };
        this.activeSlot = targetSlot;
        this.reloading = false;
        this.cancelHeal();
        this.sound.cancelReload();
        this.weapon.setWeapon(def.id);
        this.sound.playLootPickup(false);
        this.showNotice(`تم تجهيز ${def.name}`);
      }
    }

    item.taken = true;
    this.lootVisuals.markTaken(item.id);
    if (this.mode === 'multiplayer') {
      this.sendWs({ type: 'loot_pickup', lootId: item.id });
    }
    this.emitHud();
  }

  private connectMultiplayer(handshake: WsClientMessage): void {
    this.closeSocket();
    this.connectionStatus = 'connecting';
    this.connectionError = null;
    this.emitHud();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.sendWs(handshake);
      this.sendWs({ type: 'client_ping', t: performance.now() });
    });

    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws) return;
      let msg: WsServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as WsServerMessage;
      } catch {
        return;
      }
      this.handleWsMessage(msg);
    });

    ws.addEventListener('error', () => {
      if (this.ws !== ws) return;
      this.connectionStatus = 'error';
      this.connectionError = 'تعذر الاتصال بخادم اللعب الجماعي.';
      this.emitHud();
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.pingMs = null;
      if (this.mode === 'multiplayer') {
        this.connectionStatus = 'error';
        this.connectionError = 'انقطع الاتصال بخادم الغرفة.';
        this.emitHud();
      }
    });
  }

  private sendWs(msg: WsClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private closeSocket(): void {
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.close();
    }
  }

  private checkBattleRoyaleWinner(): void {
    if (this.matchMode !== 'battle_royale' || this.brWinnerName) return;
    const survivors: { id: string; name: string }[] = [];
    if (this.alive) survivors.push({ id: this.localId, name: this.localName });
    this.remotes.forEach((r) => {
      if (r.alive) survivors.push({ id: r.id, name: r.name });
    });
    const total = 1 + this.remotes.size;
    if (total > 1 && survivors.length === 1) {
      this.brWinnerName = survivors[0].name;
      this.victoryWinnerId = survivors[0].id;
      if (survivors[0].id === this.localId) {
        this.brPlacement = 1;
      }
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }
  }

  private handleWsMessage(msg: WsServerMessage): void {
    if (msg.type === 'server_pong') {
      const rtt = Math.max(0, Math.round(performance.now() - msg.t));
      this.pingMs = this.pingMs === null ? rtt : Math.round(this.pingMs * 0.6 + rtt * 0.4);
      return;
    }

    if (msg.type === 'error') {
      this.connectionStatus = 'error';
      this.connectionError = msg.message;
      this.closeSocket();
      this.emitHud();
      return;
    }

    if (msg.type === 'room_joined') {
      this.clearEntities();
      this.mode = 'multiplayer';
      this.matchMode = msg.matchMode ?? 'arena';
      this.isRanked = false;
      this.stagingRemaining = 0;
      this.stagingCabin.setVisible(false);
      this.roomCode = msg.roomCode;
      this.localId = msg.playerId;
      this.hostId = msg.hostId;
      this.roomBotCount = msg.botCount;
      this.maxPlayers = msg.maxPlayers || MAX_ROOM_PLAYERS;
      this.planeFlight = msg.planeFlight ?? null;
      this.planeElapsed = msg.planeFlight?.elapsed ?? 0;
      this.loot = (msg.loot ?? []).map((l) => ({ ...l }));
      this.lootVisuals.setItems(this.loot);
      this.connectionStatus = 'connected';
      this.connectionError = null;
      this.paused = false;
      this.resetLocalMatchStats();
      this.applyInitialLoadout();

      for (const p of msg.players) {
        if (p.id === this.localId) {
          this.localTeam = p.team ?? 0;
          this.px = p.x;
          this.py = p.y;
          this.pz = p.z;
          this.yaw = p.yaw;
          this.pitch = p.dropPhase === 'plane' ? -0.34 : p.pitch;
          this.dropPhase = p.dropPhase ?? 'ground';
          this.hp = p.hp;
          this.alive = p.alive;
          this.kills = p.kills;
          this.deaths = p.deaths;
        } else {
          this.upsertRemoteEntity(p, false);
        }
      }

      if (msg.builds) {
        for (const b of msg.builds) {
          this.builds.push(b);
          this.buildVisuals.upsertBuild(b);
        }
      }

      if (msg.bots.length > 0) {
        for (const b of msg.bots) {
          this.upsertRemoteEntity(b, true);
        }
      }
      if (this.hostId === this.localId && this.roomBotCount > 0) {
        this.initHostBotsFromSnapshots(msg.bots);
      }

      this.streamStats = this.arena.updateStreaming(this.px, this.pz, true);
      this.weapon.root.visible = this.dropPhase === 'ground';
      this.emitHud();
      this.requestPointerLock();
      return;
    }

    if (msg.type === 'match_restarted') {
      this.builds = [];
      this.buildVisuals.clearAll();
      this.killFeed = [];
      this.matchMode = msg.matchMode;
      this.planeFlight = msg.planeFlight ?? null;
      this.planeElapsed = msg.planeFlight?.elapsed ?? 0;
      this.loot = (msg.loot ?? []).map((l) => ({ ...l }));
      this.lootVisuals.setItems(this.loot);
      this.resetLocalMatchStats();
      this.applyInitialLoadout();

      // Remove stale bots so host spawns fresh drop bots
      const botIds: string[] = [];
      this.remotes.forEach((r, id) => {
        if (r.isBot) botIds.push(id);
      });
      botIds.forEach((id) => this.removeRemoteEntity(id));
      this.botAgents = [];

      for (const p of msg.players) {
        if (p.id === this.localId) {
          this.localTeam = p.team ?? 0;
          this.px = p.x;
          this.py = p.y;
          this.pz = p.z;
          this.vy = 0;
          this.yaw = p.yaw;
          this.pitch = p.dropPhase === 'plane' ? -0.34 : 0;
          this.dropPhase = p.dropPhase;
          this.chuteDeployed = false;
          this.hp = p.hp;
          this.alive = true;
        } else {
          const ent = this.remotes.get(p.id);
          if (ent) {
            ent.team = p.team ?? 0;
            ent.dropPhase = p.dropPhase;
            ent.weaponId = p.weaponId;
            ent.curX = ent.targetX = p.x;
            ent.curY = ent.targetY = p.y;
            ent.curZ = ent.targetZ = p.z;
            ent.hp = p.hp;
            ent.alive = true;
            ent.kills = 0;
            ent.deaths = 0;
            updateRigNameplate(ent.rig, ent.name, ent.hp, true, ent.team);
          }
        }
      }

      if (this.hostId === this.localId && this.roomBotCount > 0) {
        this.initHostBotsFromSnapshots([]);
      }
      this.streamStats = this.arena.updateStreaming(this.px, this.pz, true);
      this.emitHud();
      return;
    }

    if (msg.type === 'loot_taken') {
      const item = this.loot.find((l) => l.id === msg.lootId);
      if (item) item.taken = true;
      this.lootVisuals.markTaken(msg.lootId);
      return;
    }

    if (msg.type === 'player_healed') {
      if (msg.playerId === this.localId) {
        this.hp = msg.hp;
      } else {
        const ent = this.remotes.get(msg.playerId);
        if (ent) {
          ent.hp = msg.hp;
          updateRigNameplate(ent.rig, ent.name, ent.hp, ent.alive, ent.team);
        }
      }
      return;
    }

    if (msg.type === 'player_team_changed') {
      if (msg.playerId === this.localId) {
        this.localTeam = msg.team;
      } else {
        const ent = this.remotes.get(msg.playerId);
        if (ent) {
          ent.team = msg.team;
          updateRigNameplate(ent.rig, ent.name, ent.hp, ent.alive, ent.team);
        }
      }
      this.emitHud();
      return;
    }

    if (msg.type === 'build_spawned') {
      if (msg.removedId) this.removeBuildLocal(msg.removedId);
      if (!this.builds.some((b) => b.id === msg.build.id)) {
        this.builds.push(msg.build);
      }
      this.buildVisuals.upsertBuild(msg.build);
      if (msg.build.ownerId !== this.localId) {
        this.sound.playBuildHit(Math.hypot(msg.build.x - this.px, msg.build.z - this.pz));
      }
      return;
    }

    if (msg.type === 'build_updated') {
      const target = this.builds.find((b) => b.id === msg.buildId);
      if (target) {
        target.hp = msg.hp;
        this.buildVisuals.updateHp(msg.buildId, msg.hp);
      }
      return;
    }

    if (msg.type === 'build_destroyed') {
      const target = this.builds.find((b) => b.id === msg.buildId);
      if (target) {
        this.spawnSparks(target.x, target.y + 1.2, target.z, 6);
        this.sound.playBuildBreak(Math.hypot(target.x - this.px, target.z - this.pz));
      }
      this.removeBuildLocal(msg.buildId);
      return;
    }

    if (msg.type === 'player_joined') {
      if (msg.player.id !== this.localId) {
        this.upsertRemoteEntity(msg.player, false);
        this.emitHud();
      }
      return;
    }

    if (msg.type === 'player_left') {
      this.removeRemoteEntity(msg.playerId);
      const wasHost = this.hostId === this.localId;
      this.hostId = msg.hostId;
      if (!wasHost && this.hostId === this.localId && this.roomBotCount > 0) {
        const existingBots: BotSyncState[] = [];
        this.remotes.forEach((r) => {
          if (r.isBot) {
            existingBots.push({
              id: r.id,
              name: r.name,
              team: r.team,
              dropPhase: r.dropPhase,
              weaponId: r.weaponId,
              x: r.targetX,
              y: r.targetY,
              z: r.targetZ,
              yaw: r.targetYaw,
              pitch: r.targetPitch,
              speed: r.speed,
              grounded: r.grounded,
              hp: r.hp,
              alive: r.alive,
              kills: r.kills,
              deaths: r.deaths,
              avatar: r.avatar,
            });
          }
        });
        this.initHostBotsFromSnapshots(existingBots);
      }
      this.checkBattleRoyaleWinner();
      this.emitHud();
      return;
    }

    if (msg.type === 'avatar_updated') {
      const ent = this.remotes.get(msg.playerId);
      if (ent) {
        ent.avatar = msg.avatar;
        ent.eyeHeight = computeAvatarEyeHeight(msg.avatar);
        applyAvatarConfig(ent.rig, msg.avatar, ent.weaponId !== 'knife');
      }
      return;
    }

    if (msg.type === 'state_snapshot') {
      this.applyTransformList(msg.players);
      if (msg.bots && this.hostId !== this.localId) {
        const seen = new Set<string>();
        for (const b of msg.bots) {
          seen.add(b.id);
          const existing = this.remotes.get(b.id);
          if (!existing) {
            this.upsertRemoteEntity(b, true);
          } else {
            existing.team = b.team ?? 0;
            existing.dropPhase = b.dropPhase ?? 'ground';
            existing.weaponId = b.weaponId ?? 'm41c';
            existing.targetX = b.x;
            existing.targetY = b.y;
            existing.targetZ = b.z;
            existing.targetYaw = b.yaw;
            existing.targetPitch = b.pitch;
            existing.speed = b.speed;
            existing.grounded = b.grounded;
            existing.hp = b.hp;
            existing.alive = b.alive;
            existing.kills = b.kills;
            existing.deaths = b.deaths;
            updateRigNameplate(existing.rig, existing.name, existing.hp, existing.alive, existing.team);
          }
        }
        this.remotes.forEach((ent, id) => {
          if (ent.isBot && !seen.has(id)) {
            this.removeRemoteEntity(id);
          }
        });
        this.checkBattleRoyaleWinner();
      }
      return;
    }

    if (msg.type === 'shot_fired') {
      if (msg.shooterId === this.localId) return;
      this.spawnTracer(msg.ox, msg.oy, msg.oz, msg.hx, msg.hy, msg.hz, false);
      this.spawnSparks(msg.hx, msg.hy, msg.hz, 3);
      const dist = Math.hypot(msg.ox - this.px, msg.oy - (this.py + this.localEyeHeight), msg.oz - this.pz);
      const wDef = getWeaponDef(msg.weaponId ?? 'm41c');
      this.sound.playWeaponShot(wDef.audio, dist);
      return;
    }

    if (msg.type === 'player_damaged') {
      if (msg.targetId === this.localId) {
        this.hp = msg.hp;
        this.damageFlash = 0.85;
        this.damageSourceX = msg.attackerX;
        this.damageSourceZ = msg.attackerZ;
        this.sound.playTakeDamage();
      } else {
        const ent = this.remotes.get(msg.targetId);
        if (ent) {
          ent.hp = msg.hp;
          ent.rig.hitFlash = 1;
          updateRigNameplate(ent.rig, ent.name, ent.hp, ent.alive, ent.team);
        }
      }
      if (msg.attackerId === this.localId && msg.hp > 0) {
        this.triggerHitmarker(msg.hitZone === 'head' ? 'head' : 'body');
      }
      return;
    }

    if (msg.type === 'player_killed') {
      for (const s of msg.scores) {
        if (s.id === this.localId) {
          this.kills = s.kills;
          this.deaths = s.deaths;
        } else {
          const ent = this.remotes.get(s.id);
          if (ent) {
            ent.kills = s.kills;
            ent.deaths = s.deaths;
          }
        }
      }
      if (this.hostId === this.localId && msg.victimId.startsWith('bot-')) {
        return;
      }
      if (msg.victimId === this.localId) {
        if (this.matchMode === 'battle_royale' && this.brPlacement === null) {
          this.brPlacement = this.countAliveCombatants();
        }
        this.alive = false;
        this.hp = 0;
        this.respawnRemaining = this.matchMode === 'battle_royale' ? 0 : RESPAWN_SECONDS;
        this.killedBy = msg.killerName;
        this.killedByHeadshot = msg.headshot;
        this.firing = false;
        this.ads = false;
        this.sliding = false;
        this.cancelHeal();
        this.exitBuildMode();
        this.reloading = false;
        this.sound.cancelReload();
      } else {
        const ent = this.remotes.get(msg.victimId);
        if (ent) {
          ent.alive = false;
          ent.hp = 0;
          updateRigNameplate(ent.rig, ent.name, 0, false, ent.team);
        }
      }
      if (msg.killerId === this.localId) {
        this.buildMaterials = Math.min(MAX_BUILD_MATS, this.buildMaterials + KILL_BUILD_MATS_REWARD);
        this.triggerHitmarker('kill', msg.headshot);
      }
      this.pushKillFeed(msg.killerName, msg.victimName, msg.headshot, msg.weaponName);
      this.recordEliminationForSpectate(msg.victimId, msg.victimName, msg.killerId);
      this.checkBattleRoyaleWinner();
      this.emitHud();
      return;
    }

    if (msg.type === 'player_respawned') {
      if (msg.playerId === this.localId) {
        this.px = msg.x;
        this.py = msg.y;
        this.pz = msg.z;
        this.vy = 0;
        this.yaw = msg.yaw;
        this.pitch = 0;
        this.hp = msg.hp;
        this.dropPhase = 'ground';
        this.applyInitialLoadout();
        this.buildMaterials = Math.max(this.buildMaterials, START_BUILD_MATS);
        this.sliding = false;
        this.alive = true;
        this.killedBy = null;
        this.streamStats = this.arena.updateStreaming(this.px, this.pz, true);
      } else {
        const ent = this.remotes.get(msg.playerId);
        if (ent) {
          ent.curX = ent.targetX = msg.x;
          ent.curY = ent.targetY = msg.y;
          ent.curZ = ent.targetZ = msg.z;
          ent.curYaw = ent.targetYaw = msg.yaw;
          ent.dropPhase = 'ground';
          ent.hp = msg.hp;
          ent.alive = true;
          ent.sliding = false;
          ent.rig.root.position.set(msg.x, msg.y, msg.z);
          updateRigNameplate(ent.rig, ent.name, ent.hp, true, ent.team);
        }
      }
      this.emitHud();
      return;
    }

    if (msg.type === 'bot_damage_request' && this.hostId === this.localId) {
      this.damageBotAsAuthority(
        msg.botId,
        msg.attackerId,
        msg.attackerName,
        msg.hitZone,
        msg.weaponId ?? 'm41c',
      );
    }
  }

  private countAliveCombatants(): number {
    let n = this.alive ? 1 : 0;
    this.remotes.forEach((r) => {
      if (r.alive) n++;
    });
    return n;
  }

  private removeBuildLocal(id: string): void {
    const idx = this.builds.findIndex((b) => b.id === id);
    if (idx !== -1) this.builds.splice(idx, 1);
    this.buildVisuals.removeBuild(id);
  }

  private tryStartSlide(): void {
    if (!this.alive || this.paused || this.dropPhase !== 'ground') return;
    if (this.sliding || this.slideCooldown > 0 || !this.grounded) return;
    const keyFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const keyRight = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    let fwdInput = keyFwd !== 0 ? keyFwd : this.mobileMoveY;
    const rightInput = keyRight !== 0 ? keyRight : this.mobileMoveX;
    if (Math.hypot(fwdInput, rightInput) < 0.12) {
      if (this.deviceMode === 'mobile') {
        // On touchscreens, tapping Slide performs a crisp forward lunge even from brief stop
        fwdInput = 1;
      } else {
        return;
      }
    }

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    let dx = fx * fwdInput + rx * rightInput;
    let dz = fz * fwdInput + rz * rightInput;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;

    const wasSprinting = (this.keys.has('ShiftLeft') || this.mobileSprint) && fwdInput > 0;
    this.cancelHeal();
    this.sliding = true;
    this.slideTimer = SLIDE_DURATION;
    this.slideSpeed = wasSprinting ? 13.8 : 10.6;
    this.slideDirX = dx;
    this.slideDirZ = dz;
    this.slideTiltSign = rightInput < 0 ? -1 : 1;
    this.sound.playSlide();
  }

  private tryPlaceBuild(): void {
    if (!this.alive || this.dropPhase !== 'ground' || !this.buildMode || this.buildCooldown > 0 || !this.buildPreview) return;
    const preview = this.buildPreview;
    const spec = BUILD_PIECE_SPECS[preview.kind];
    if (!preview.valid || this.buildMaterials < spec.cost) return;

    this.buildMaterials -= spec.cost;
    this.buildCooldown = BUILD_COOLDOWN;
    this.sound.playBuildPlace();

    if (this.mode === 'multiplayer') {
      this.sendWs({
        type: 'build_place',
        kind: preview.kind,
        x: preview.x,
        y: preview.y,
        z: preview.z,
        rot: preview.rot,
      });
    } else {
      if (this.builds.length >= MAX_ROOM_BUILDS) {
        const oldest = this.builds.shift();
        if (oldest) this.buildVisuals.removeBuild(oldest.id);
      }
      const created: BuiltStructure = {
        id: `lb-${this.localBuildSeq++}`,
        kind: preview.kind,
        x: preview.x,
        y: preview.y,
        z: preview.z,
        rot: preview.rot,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        ownerId: this.localId,
      };
      this.builds.push(created);
      this.buildVisuals.upsertBuild(created);
    }
    this.emitHud();
  }

  private applyBuildDamage(buildId: string, damage: number, distFromLocal: number): void {
    const target = this.builds.find((b) => b.id === buildId);
    if (!target) return;
    if (this.mode === 'multiplayer') {
      this.sound.playBuildHit(distFromLocal);
      this.sendWs({ type: 'build_damage', buildId, damage });
      return;
    }
    target.hp = Math.max(0, target.hp - damage);
    if (target.hp <= 0) {
      this.spawnSparks(target.x, target.y + 1.2, target.z, 7);
      this.sound.playBuildBreak(distFromLocal);
      this.removeBuildLocal(buildId);
    } else {
      this.buildVisuals.updateHp(buildId, target.hp);
      this.sound.playBuildHit(distFromLocal);
    }
  }

  private initHostBotsFromSnapshots(snapshots: BotSyncState[]): void {
    if (snapshots.length > 0) {
      this.botAgents = createBots(snapshots.length, {
        matchMode: this.matchMode,
        planeFlight: this.planeFlight,
        localTeam: this.localTeam,
      });
      for (let i = 0; i < snapshots.length; i++) {
        const s = snapshots[i];
        const b = this.botAgents[i];
        Object.assign(b, s);
        b.eyeHeight = computeAvatarEyeHeight(s.avatar);
      }
    } else {
      const avoid = [{ x: this.px, z: this.pz }];
      this.remotes.forEach((r) => avoid.push({ x: r.targetX, z: r.targetZ }));
      this.botAgents = createBots(this.roomBotCount, {
        avoidPositions: avoid,
        matchMode: this.matchMode,
        planeFlight: this.planeFlight,
        localTeam: this.localTeam,
      });
      for (const b of this.botAgents) {
        this.upsertRemoteEntity(serializeBot(b), true);
      }
    }
  }

  private applyTransformList(list: CompactTransform[]): void {
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.id === this.localId) continue;
      const ent = this.remotes.get(t.id);
      if (!ent) continue;
      ent.team = t.team ?? 0;
      ent.dropPhase = t.dropPhase ?? 'ground';
      ent.weaponId = t.weaponId ?? 'm41c';
      ent.targetX = t.x;
      ent.targetY = t.y;
      ent.targetZ = t.z;
      ent.targetYaw = t.yaw;
      ent.targetPitch = t.pitch;
      ent.speed = t.speed;
      ent.grounded = t.grounded;
      ent.sliding = Boolean(t.sliding);
    }
  }

  private upsertRemoteEntity(data: PlayerSnapshot | BotSyncState, isBot: boolean): void {
    if (this.remotes.has(data.id)) return;
    const weaponId = data.weaponId ?? 'm41c';
    const team = data.team ?? 0;
    const rig = createCharacterRig(data.id, data.avatar, {
      withWeapon: weaponId !== 'knife',
      withNameplate: true,
      showHitboxes: false,
      // Disable per-limb shadow casting above 16 entities to sustain 60 FPS in 50-player lobbies
      castShadow: !this.isSoftwareGl && this.remotes.size < 16 && this.maxPlayers <= 20,
    });
    rig.root.position.set(data.x, data.y, data.z);
    rig.root.rotation.y = data.yaw;
    updateRigNameplate(rig, data.name, data.hp, data.alive, team);
    this.scene.add(rig.root);

    this.remotes.set(data.id, {
      id: data.id,
      name: data.name,
      isBot,
      team,
      dropPhase: data.dropPhase ?? 'ground',
      weaponId,
      rig,
      avatar: data.avatar,
      curX: data.x,
      curY: data.y,
      curZ: data.z,
      curYaw: data.yaw,
      curPitch: data.pitch,
      targetX: data.x,
      targetY: data.y,
      targetZ: data.z,
      targetYaw: data.yaw,
      targetPitch: data.pitch,
      speed: data.speed,
      grounded: data.grounded,
      sliding: 'sliding' in data ? Boolean(data.sliding) : false,
      hp: data.hp,
      alive: data.alive,
      kills: data.kills,
      deaths: data.deaths,
      eyeHeight: computeAvatarEyeHeight(data.avatar),
    });
  }

  private removeRemoteEntity(id: string): void {
    const ent = this.remotes.get(id);
    if (!ent) return;
    this.scene.remove(ent.rig.root);
    ent.rig.dispose();
    this.remotes.delete(id);
  }

  private clearEntities(): void {
    this.remotes.forEach((ent) => {
      this.scene.remove(ent.rig.root);
      ent.rig.dispose();
    });
    this.remotes.clear();
    this.botAgents = [];
    this.builds = [];
    this.buildVisuals.clearAll();
    this.loot = [];
    this.lootVisuals.clearAll();
    this.nearbyLoot = null;
    this.killFeed = [];
  }

  private resetLocalMatchStats(): void {
    this.hp = MAX_HEALTH;
    this.alive = true;
    this.respawnRemaining = 0;
    this.killedBy = null;
    this.killedByHeadshot = false;
    this.brPlacement = null;
    this.brWinnerName = null;
    this.spectateTargetId = null;
    this.lastKillerId = null;
    this.killerChain.clear();
    this.spectateNotice = null;
    this.spectateNoticeTimer = 0;
    this.specCamInitialized = false;
    this.victoryWinnerId = null;
    this.victoryPlayed = false;
    this.victoryRig.root.visible = false;
    this.victoryFx.setActive(false);
    this.stagingCabin.setVisible(false);
    this.kills = 0;
    this.deaths = 0;
    this.reloading = false;
    this.reloadElapsed = 0;
    this.healing = false;
    this.healElapsed = 0;
    this.pickupNotice = null;
    this.pickupNoticeTimer = 0;
    this.fireCooldown = 0;
    this.triggerConsumed = false;
    this.recoilKickPitch = 0;
    this.recoilKickYaw = 0;
    this.dynamicSpread = 0;
    this.damageFlash = 0;
    this.hitmarker = 'none';
    this.sliding = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.exitBuildMode();
    this.buildCooldown = 0;
    this.buildRotOffset = 0;
    this.currentEyeHeight = this.localEyeHeight;
    this.landDip = 0;
    this.cameraRoll = 0;
    this.chuteDeployed = false;
  }

  private spawnLocalOnGround(avoid: { x: number; z: number }[]): void {
    const sp =
      this.matchMode === 'duel' && (this.localTeam === 1 || this.localTeam === 2)
        ? pickTeamSpawn(this.localTeam, avoid)
        : pickBestSpawn(avoid, true);
    this.px = sp.x;
    this.py = sp.y;
    this.pz = sp.z;
    this.vy = 0;
    this.yaw = sp.yaw;
    this.pitch = 0;
    this.dropPhase = 'ground';
    this.grounded = true;
    this.hp = MAX_HEALTH;
    this.alive = true;
    this.applyInitialLoadout();
    this.buildMaterials = Math.max(this.buildMaterials, START_BUILD_MATS);
    this.sliding = false;
    this.exitBuildMode();
    this.killedBy = null;
    this.weapon.root.visible = true;
  }

  private pushKillFeed(killerName: string, victimName: string, headshot: boolean, weaponName?: string): void {
    this.killFeed.unshift({
      id: `kf-${this.feedSeq++}`,
      killerName,
      victimName,
      weaponName,
      headshot,
      timestamp: performance.now(),
    });
    if (this.killFeed.length > 4) this.killFeed.length = 4;
  }

  private triggerHitmarker(kind: HudSnapshot['hitmarker'], isHead = false): void {
    this.hitmarker = kind;
    this.hitmarkerTimer = kind === 'kill' ? 0.28 : 0.14;
    this.sound.playHitmarker(kind === 'head' || isHead, kind === 'kill');
  }

  private startReload(): void {
    if (!this.alive || this.reloading || this.dropPhase !== 'ground') return;
    const slot = this.getActiveSlotState();
    const def = getWeaponDef(slot.id);
    if (def.category === 'melee' || slot.ammo >= def.magSize || slot.reserve <= 0) return;
    this.cancelHeal();
    this.reloading = true;
    this.reloadElapsed = 0;
    this.sound.playReloadSequence(def.reloadTime);
  }

  private fireActiveWeapon(): void {
    if (!this.alive || this.reloading || this.buildMode || this.dropPhase !== 'ground') return;
    const slot = this.getActiveSlotState();
    const def = getWeaponDef(slot.id);
    if (!def.auto && this.triggerConsumed) return;
    this.cancelHeal();

    if (def.category === 'melee') {
      this.triggerConsumed = true;
      this.fireCooldown = 60 / def.fireRateRpm;
      this.weapon.triggerMelee();
      this.sound.playMeleeSwing();
      this.castBallisticRay(def, 0, true);
      return;
    }

    if (slot.ammo <= 0) {
      if (this.dryFireCooldown <= 0) {
        this.dryFireCooldown = 0.28;
        this.sound.playDryFire();
        this.startReload();
      }
      return;
    }

    this.triggerConsumed = true;
    slot.ammo -= 1;
    this.fireCooldown = 60 / def.fireRateRpm;
    const recoilVisualScale = def.recoilPitch / 0.0115;
    this.weapon.triggerFire(recoilVisualScale);
    this.sound.playWeaponShot(def.audio, 0);

    const baseSpread = this.ads ? def.adsSpread : this.sliding ? def.hipSpread * 0.78 : def.hipSpread;
    const movePenalty = this.sliding ? 0.0025 : this.moveSpeed * (this.ads ? 0.0004 : 0.0012);
    const airPenalty = this.grounded ? 0 : 0.018;
    const totalSpread = baseSpread + movePenalty + airPenalty + this.dynamicSpread;

    for (let p = 0; p < def.pellets; p++) {
      this.castBallisticRay(def, totalSpread, p === 0);
    }

    const recoilScale = this.ads ? 0.56 : this.sliding ? 0.8 : 1.0;
    this.pitch = THREE.MathUtils.clamp(this.pitch + def.recoilPitch * recoilScale, -1.48, 1.48);
    this.yaw += (Math.random() - 0.5) * def.recoilYaw * recoilScale;
    this.recoilKickPitch = Math.min(0.08, this.recoilKickPitch + def.recoilPitch * 0.75 * recoilScale);
    this.recoilKickYaw = (Math.random() - 0.5) * def.recoilYaw * 0.6 * recoilScale;
    this.dynamicSpread = Math.min(0.036, this.dynamicSpread + (this.ads ? 0.0016 : 0.0038));

    if (slot.ammo === 0 && slot.reserve > 0) {
      this.startReload();
    }
  }

  private castBallisticRay(def: ReturnType<typeof getWeaponDef>, totalSpread: number, sendAudioNet: boolean): void {
    this.camera.getWorldPosition(_rayOrigin);
    this.camera.getWorldDirection(_rayDir);
    if (totalSpread > 0) {
      _rayDir.x += (Math.random() - 0.5) * totalSpread * 2;
      _rayDir.y += (Math.random() - 0.5) * totalSpread * 2;
      _rayDir.z += (Math.random() - 0.5) * totalSpread * 2;
      _rayDir.normalize();
    }

    const mapHit = raycastMapDistance(
      _rayOrigin.x,
      _rayOrigin.y,
      _rayOrigin.z,
      _rayDir.x,
      _rayDir.y,
      _rayDir.z,
      def.range,
      this.builds,
    );

    const hitboxTargets: THREE.Object3D[] = [];
    this.remotes.forEach((ent) => {
      if (!ent.alive || ent.dropPhase === 'plane' || ent.dropPhase === 'staging') return;
      if (this.matchMode === 'duel' && this.localTeam !== 0 && ent.team === this.localTeam) return;
      if (Math.hypot(ent.curX - _rayOrigin.x, ent.curZ - _rayOrigin.z) > mapHit.dist + 2.2) return;
      ent.rig.root.updateMatrixWorld(true);
      for (let i = 0; i < ent.rig.hitboxes.length; i++) {
        hitboxTargets.push(ent.rig.hitboxes[i]);
      }
    });

    _raycaster.set(_rayOrigin, _rayDir);
    _raycaster.near = 0.08;
    _raycaster.far = mapHit.dist;
    const hits = _raycaster.intersectObjects(hitboxTargets, false);

    if (hits.length > 0) {
      const first = hits[0];
      _hitPoint.copy(first.point);
      const meta = first.object.userData as CharacterHitboxUserData;
      this.handleLocalHitEnemy(meta.entityId, meta.hitZone, def.id);
      this.spawnSparks(_hitPoint.x, _hitPoint.y, _hitPoint.z, def.pellets > 1 ? 2 : 4);
    } else {
      _hitPoint.copy(_rayOrigin).addScaledVector(_rayDir, mapHit.dist);
      if (mapHit.buildId) {
        const bDmg = Math.max(4, Math.round(def.buildDamage / def.pellets));
        this.applyBuildDamage(mapHit.buildId, bDmg, mapHit.dist);
        this.spawnSparks(_hitPoint.x, _hitPoint.y, _hitPoint.z, 3);
      } else if (mapHit.hit) {
        this.spawnSparks(_hitPoint.x, _hitPoint.y, _hitPoint.z, def.pellets > 1 ? 1 : 3);
      }
    }

    if (def.category === 'melee') return;

    this.weapon.muzzlePoint.getWorldPosition(_muzzleWorld);
    this.spawnTracer(_muzzleWorld.x, _muzzleWorld.y, _muzzleWorld.z, _hitPoint.x, _hitPoint.y, _hitPoint.z, true);

    if (this.mode === 'multiplayer' && sendAudioNet) {
      this.sendWs({
        type: 'shoot',
        weaponId: def.id,
        ox: Number(_muzzleWorld.x.toFixed(2)),
        oy: Number(_muzzleWorld.y.toFixed(2)),
        oz: Number(_muzzleWorld.z.toFixed(2)),
        hx: Number(_hitPoint.x.toFixed(2)),
        hy: Number(_hitPoint.y.toFixed(2)),
        hz: Number(_hitPoint.z.toFixed(2)),
      });
    }
  }

  private handleLocalHitEnemy(entityId: string, hitZone: HitZone, weaponId: WeaponId): void {
    const target = this.remotes.get(entityId);
    if (!target || !target.alive) return;
    target.rig.hitFlash = 1;

    if (this.mode === 'solo') {
      this.damageBotAsAuthority(entityId, this.localId, this.localName, hitZone, weaponId);
      return;
    }

    if (target.isBot && this.hostId === this.localId) {
      this.damageBotAsAuthority(entityId, this.localId, this.localName, hitZone, weaponId);
    } else {
      this.sendWs({ type: 'hit', targetId: entityId, hitZone, weaponId });
      if (target.isBot) {
        this.triggerHitmarker(hitZone === 'head' ? 'head' : 'body');
      }
    }
  }

  private damageBotAsAuthority(
    botId: string,
    attackerId: string,
    attackerName: string,
    hitZone: HitZone,
    weaponId: WeaponId,
  ): void {
    const bot = this.botAgents.find((b) => b.id === botId);
    if (!bot || !bot.alive) return;
    const wDef = getWeaponDef(weaponId);
    const baseDmg = computeWeaponHitDamage(weaponId, hitZone);
    const dmg = attackerId.startsWith('bot-') ? Math.max(6, Math.round(baseDmg * 0.54)) : baseDmg;
    bot.hp = Math.max(0, bot.hp - dmg);
    const ent = this.remotes.get(botId);
    if (ent) {
      ent.hp = bot.hp;
      ent.rig.hitFlash = 1;
    }

    const headshot = hitZone === 'head';
    if (bot.hp <= 0) {
      bot.alive = false;
      bot.deaths += 1;
      bot.respawnTimer = this.matchMode === 'battle_royale' ? 9999 : respawnTimerValue();
      if (ent) {
        ent.alive = false;
        ent.deaths = bot.deaths;
        updateRigNameplate(ent.rig, ent.name, 0, false, ent.team);
      }
      if (attackerId === this.localId) {
        this.kills += 1;
        this.buildMaterials = Math.min(MAX_BUILD_MATS, this.buildMaterials + KILL_BUILD_MATS_REWARD);
        this.triggerHitmarker('kill', headshot);
      } else {
        const attackerBot = this.botAgents.find((b) => b.id === attackerId);
        if (attackerBot) attackerBot.kills += 1;
        const attackerEnt = this.remotes.get(attackerId);
        if (attackerEnt) attackerEnt.kills += 1;
      }
      this.pushKillFeed(attackerName, bot.name, headshot, wDef.shortName);
      this.recordEliminationForSpectate(botId, bot.name, attackerId);
      if (this.mode === 'multiplayer') {
        this.sendWs({ type: 'hit', targetId: botId, hitZone, weaponId, shooterId: attackerId });
      }
      this.checkBattleRoyaleWinner();
      this.emitHud();
    } else {
      if (attackerId === this.localId) {
        alertBotFromDamage(bot, this.px, this.pz);
      } else {
        const attackerEnt = this.remotes.get(attackerId);
        if (attackerEnt) {
          alertBotFromDamage(bot, attackerEnt.curX, attackerEnt.curZ);
        }
      }
      if (ent) updateRigNameplate(ent.rig, ent.name, ent.hp, true, ent.team);
      if (attackerId === this.localId) {
        this.triggerHitmarker(headshot ? 'head' : 'body');
      }
    }
  }

  private damageLocalInSolo(attacker: BotAgent, hitZone: HitZone): void {
    if (!this.alive || this.dropPhase === 'plane' || this.dropPhase === 'staging') return;
    const wDef = getWeaponDef(attacker.weaponId);
    const dmg = Math.max(5, Math.round(computeWeaponHitDamage(attacker.weaponId, hitZone) * 0.48));
    this.hp = Math.max(0, this.hp - dmg);
    this.damageFlash = 0.88;
    this.damageSourceX = attacker.x;
    this.damageSourceZ = attacker.z;
    this.sound.playTakeDamage();

    if (this.hp <= 0) {
      if (this.matchMode === 'battle_royale' && this.brPlacement === null) {
        this.brPlacement = this.countAliveCombatants();
      }
      this.alive = false;
      this.deaths += 1;
      attacker.kills += 1;
      const botEnt = this.remotes.get(attacker.id);
      if (botEnt) botEnt.kills = attacker.kills;
      this.respawnRemaining = this.matchMode === 'battle_royale' ? 0 : RESPAWN_SECONDS;
      this.killedBy = attacker.name;
      this.killedByHeadshot = hitZone === 'head';
      this.firing = false;
      this.ads = false;
      this.sliding = false;
      this.cancelHeal();
      this.exitBuildMode();
      this.reloading = false;
      this.sound.cancelReload();
      this.pushKillFeed(attacker.name, this.localName, hitZone === 'head', wDef.shortName);
      this.recordEliminationForSpectate(this.localId, this.localName, attacker.id);
      this.checkBattleRoyaleWinner();
      this.emitHud();
    }
  }

  private spawnTracer(
    ox: number,
    oy: number,
    oz: number,
    hx: number,
    hy: number,
    hz: number,
    isLocal: boolean,
  ): void {
    const dx = hx - ox;
    const dy = hy - oy;
    const dz = hz - oz;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.25) return;

    const slot = this.tracerPool.find((t) => !t.active);
    if (!slot) return;

    const beamLen = Math.min(len, 82);
    _midPoint.set(
      ox + (dx / len) * (beamLen * 0.5),
      oy + (dy / len) * (beamLen * 0.5),
      oz + (dz / len) * (beamLen * 0.5),
    );
    _rayDir.set(dx / len, dy / len, dz / len);
    _quat.setFromUnitVectors(_upAxis, _rayDir);

    slot.mesh.material = isLocal ? this.tracerMatLocal : this.tracerMatEnemy;
    slot.mesh.position.copy(_midPoint);
    slot.mesh.quaternion.copy(_quat);
    slot.mesh.scale.set(1, beamLen, 1);
    slot.mesh.visible = true;
    slot.active = true;
    slot.life = 0.055;
  }

  private spawnSparks(x: number, y: number, z: number, count: number): void {
    let spawned = 0;
    for (let i = 0; i < this.sparkPool.length && spawned < count; i++) {
      const s = this.sparkPool[i];
      if (s.active) continue;
      s.active = true;
      s.life = 0.14 + Math.random() * 0.1;
      s.vx = (Math.random() - 0.5) * 6.5;
      s.vy = 1.5 + Math.random() * 4.5;
      s.vz = (Math.random() - 0.5) * 6.5;
      s.mesh.position.set(x, y, z);
      s.mesh.visible = true;
      spawned++;
    }
  }

  private stepGameplay(dt: number): void {
    this.worldTime += dt;
    this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    this.buildCooldown = Math.max(0, this.buildCooldown - dt);
    if (this.pickupNoticeTimer > 0) {
      this.pickupNoticeTimer -= dt;
      if (this.pickupNoticeTimer <= 0) this.pickupNotice = null;
    }

    // Advance flying transport plane across the Battle Royale island (paused during 20s staging countdown)
    let currentPlane: { x: number; y: number; z: number; yaw: number; progress: number; finished: boolean } | null = null;
    if (this.planeFlight && this.dropPhase !== 'staging') {
      this.planeElapsed += dt;
      const sample = samplePlanePosition(this.planeFlight, this.planeElapsed);
      currentPlane = { ...sample, yaw: this.planeFlight.yaw };
      const stillVisible = this.planeElapsed < this.planeFlight.duration + 2.5;
      this.planeVisual.update(stillVisible, sample.x, sample.y, sample.z, this.planeFlight.yaw, dt, this.worldTime);
    } else {
      this.planeVisual.update(false, 0, 0, 0, 0, dt, this.worldTime);
    }

    // Passive light material replenishment on the ground
    if (this.alive && this.dropPhase === 'ground' && !this.brWinnerName && this.buildMaterials < MAX_BUILD_MATS) {
      this.buildRegenAccum += dt;
      if (this.buildRegenAccum >= 2.6) {
        this.buildRegenAccum = 0;
        this.buildMaterials = Math.min(MAX_BUILD_MATS, this.buildMaterials + 4);
      }
    }

    const isVictoryDance = Boolean(this.matchMode === 'battle_royale' && this.brWinnerName && this.victoryWinnerId);
    let focusX = this.px;
    let focusZ = this.pz;

    if (isVictoryDance) {
      if (!this.victoryPlayed) {
        this.victoryPlayed = true;
        this.firing = false;
        this.ads = false;
        this.sliding = false;
        this.cancelHeal();
        this.exitBuildMode();
        this.weapon.root.visible = false;
        this.stagingCabin.setVisible(false);
        this.sound.playVictoryFanfare();
        if (document.pointerLockElement === this.renderer.domElement) {
          document.exitPointerLock?.();
        }
      }
      let winX = this.px;
      let winY = this.py;
      let winZ = this.pz;
      if (this.victoryWinnerId === this.localId) {
        this.victoryRig.root.visible = true;
        this.victoryRig.root.position.set(winX, winY, winZ);
        this.victoryRig.root.rotation.y = this.yaw;
        animateVictoryDance(this.victoryRig, this.worldTime);
      } else {
        this.victoryRig.root.visible = false;
        const winEnt = this.remotes.get(this.victoryWinnerId!);
        if (winEnt) {
          winX = winEnt.curX;
          winY = winEnt.curY;
          winZ = winEnt.curZ;
          winEnt.rig.root.visible = true;
          winEnt.rig.root.position.set(winX, winY, winZ);
          winEnt.rig.root.rotation.y = winEnt.curYaw;
          animateVictoryDance(winEnt.rig, this.worldTime);
        }
      }
      this.victoryFx.setActive(true, winX, winY, winZ);
      this.victoryFx.update(this.worldTime, dt);
      const orbitAngle = this.worldTime * 0.72;
      const camDist = 3.9;
      this.camera.position.set(
        winX + Math.sin(orbitAngle) * camDist,
        winY + 1.68 + Math.sin(this.worldTime * 1.6) * 0.08,
        winZ + Math.cos(orbitAngle) * camDist,
      );
      this.camera.lookAt(winX, winY + 1.08, winZ);
      if (Math.abs(this.camera.fov - 62) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 62, 8, dt);
        this.camera.updateProjectionMatrix();
      }
      focusX = winX;
      focusZ = winZ;
      this.nearbyLoot = null;
      this.streamStats = this.arena.updateStreaming(winX, winZ);
    } else if (this.dropPhase === 'staging' && this.alive) {
      this.weapon.root.visible = false;
      this.nearbyLoot = null;
      this.stagingCabin.setVisible(true);
      this.stagingCabin.update(this.worldTime, this.stagingRemaining);
      this.stagingRemaining = Math.max(0, this.stagingRemaining - dt);
      const whole = Math.ceil(this.stagingRemaining);
      if (whole < this.lastStagingWholeSec) {
        this.lastStagingWholeSec = whole;
        if (whole > 0 && whole <= 10) {
          this.sound.playCountdownTick(whole <= 5);
        }
      }

      // Free walk & look around inside the enclosed cargo cabin during pre-match countdown
      const keyFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
      const keyRight = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
      const fwdInput = keyFwd !== 0 ? keyFwd : this.mobileMoveY;
      const rightInput = keyRight !== 0 ? keyRight : this.mobileMoveX;
      const mag = Math.min(1, Math.hypot(fwdInput, rightInput));
      if (mag > 0.06 && !this.paused) {
        const fx = -Math.sin(this.yaw);
        const fz = -Math.cos(this.yaw);
        const rx = Math.cos(this.yaw);
        const rz = -Math.sin(this.yaw);
        let dx = fx * fwdInput + rx * rightInput;
        let dz = fz * fwdInput + rz * rightInput;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len;
        dz /= len;
        const walkSpd = 4.6 * mag;
        this.px = THREE.MathUtils.clamp(this.px + dx * walkSpd * dt, -STAGING_HALF_W + 0.55, STAGING_HALF_W - 0.55);
        this.pz = THREE.MathUtils.clamp(this.pz + dz * walkSpd * dt, -STAGING_HALF_L + 0.55, STAGING_HALF_L - 0.55);
        this.moveSpeed = walkSpd;
      } else {
        this.moveSpeed = 0;
      }
      this.py = STAGING_CABIN_Y;
      const cabinBob = Math.sin(this.worldTime * 11) * 0.014;
      this.camera.position.set(this.px, this.py + this.localEyeHeight + cabinBob, this.pz);
      this.camera.rotation.set(THREE.MathUtils.clamp(this.pitch, -1.42, 1.42), this.yaw, Math.sin(this.worldTime * 3.1) * 0.008);
      if (Math.abs(this.camera.fov - 76) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 76, 10, dt);
        this.camera.updateProjectionMatrix();
      }

      if (this.stagingRemaining <= 0) {
        this.stagingCabin.setVisible(false);
        if (!this.planeFlight) this.planeFlight = createPlaneFlightPath();
        this.planeElapsed = 0;
        const startPos = samplePlanePosition(this.planeFlight, 0);
        currentPlane = { ...startPos, yaw: this.planeFlight.yaw };
        this.planeVisual.update(true, startPos.x, startPos.y, startPos.z, this.planeFlight.yaw, dt, this.worldTime);
        this.boardPlane(this.planeFlight);
        for (const bot of this.botAgents) {
          bot.dropPhase = 'plane';
          bot.planeTimeOnBoard = 0;
          bot.vy = 0;
          bot.x = startPos.x;
          bot.y = startPos.y - 2.4;
          bot.z = startPos.z;
          bot.yaw = this.planeFlight.yaw;
          const ent = this.remotes.get(bot.id);
          if (ent) {
            ent.dropPhase = 'plane';
            ent.curX = ent.targetX = startPos.x;
            ent.curY = ent.targetY = startPos.y - 2.4;
            ent.curZ = ent.targetZ = startPos.z;
          }
        }
        this.sound.playCountdownTick(true);
        this.showNotice('انطلقت الطائرة! اضغط T للقفز');
        this.streamStats = this.arena.updateStreaming(this.px, this.pz, true);
        this.emitHud();
      }
    } else if (!this.alive) {
      this.weapon.root.visible = false;
      if (this.matchMode !== 'battle_royale') {
        this.respawnRemaining = Math.max(0, this.respawnRemaining - dt);
        if (this.mode === 'solo' && this.respawnRemaining <= 0) {
          const avoid: { x: number; z: number }[] = [];
          this.remotes.forEach((r) => {
            if (r.alive) avoid.push({ x: r.curX, z: r.curZ });
          });
          this.spawnLocalOnGround(avoid);
          this.streamStats = this.arena.updateStreaming(this.px, this.pz, true);
          this.emitHud();
        }
        this.camera.position.set(this.px, this.py + 0.55, this.pz);
        this.camera.rotation.set(0.28, this.yaw, 0.32);
      } else {
        // Strict permadeath in Battle Royale: smoothly follow the killer (and automatically chain to their killer)
        if (this.spectateNoticeTimer > 0) {
          this.spectateNoticeTimer -= dt;
          if (this.spectateNoticeTimer <= 0) this.spectateNotice = null;
        }
        let spec = this.spectateTargetId ? this.remotes.get(this.spectateTargetId) : undefined;
        if (!spec || !spec.alive) {
          const chainedId = this.resolveLiveKillerChain(this.spectateTargetId ?? this.lastKillerId);
          this.spectateTargetId = chainedId;
          spec = chainedId ? this.remotes.get(chainedId) : undefined;
        }
        if (spec) {
          const s = spec;
          const dist = s.dropPhase === 'parachuting' ? 7.2 : 4.8;
          const backX = Math.sin(s.curYaw) * dist;
          const backZ = Math.cos(s.curYaw) * dist;
          const desiredX = s.curX + backX;
          const desiredY = s.curY + (s.dropPhase === 'parachuting' ? 3.2 : 2.55);
          const desiredZ = s.curZ + backZ;
          const lookY = s.curY + 1.32;
          const jumpDist = Math.hypot(desiredX - this.specCamPos.x, desiredZ - this.specCamPos.z);
          if (!this.specCamInitialized) {
            this.specCamPos.set(desiredX, desiredY, desiredZ);
            this.specCamLook.set(s.curX, lookY, s.curZ);
            this.specCamInitialized = true;
          } else {
            // Pull close for long cross-island killer transfers, then glide smoothly into position
            if (jumpDist > 42) {
              const frac = 22 / jumpDist;
              this.specCamPos.set(
                desiredX + (this.specCamPos.x - desiredX) * frac,
                desiredY + 5,
                desiredZ + (this.specCamPos.z - desiredZ) * frac,
              );
            }
            this.specCamPos.x = THREE.MathUtils.damp(this.specCamPos.x, desiredX, 6.2, dt);
            this.specCamPos.y = THREE.MathUtils.damp(this.specCamPos.y, desiredY, 6.2, dt);
            this.specCamPos.z = THREE.MathUtils.damp(this.specCamPos.z, desiredZ, 6.2, dt);
            this.specCamLook.x = THREE.MathUtils.damp(this.specCamLook.x, s.curX, 9.0, dt);
            this.specCamLook.y = THREE.MathUtils.damp(this.specCamLook.y, lookY, 9.0, dt);
            this.specCamLook.z = THREE.MathUtils.damp(this.specCamLook.z, s.curZ, 9.0, dt);
          }
          this.camera.position.copy(this.specCamPos);
          this.camera.lookAt(this.specCamLook);
          if (Math.abs(this.camera.fov - 74) > 0.1) {
            this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 74, 8, dt);
            this.camera.updateProjectionMatrix();
          }
          focusX = s.curX;
          focusZ = s.curZ;
          this.streamStats = this.arena.updateStreaming(s.curX, s.curZ);
        } else {
          this.camera.position.set(this.px, this.py + 0.55, this.pz);
          this.camera.rotation.set(0.28, this.yaw, 0.32);
        }
      }
    } else if (this.dropPhase === 'plane' && currentPlane) {
      // Third-person chase orbit around the flying cargo transport
      this.px = currentPlane.x;
      this.py = currentPlane.y - 2.0;
      this.pz = currentPlane.z;
      const fx = -Math.sin(this.yaw) * Math.cos(this.pitch);
      const fy = Math.sin(this.pitch);
      const fz = -Math.cos(this.yaw) * Math.cos(this.pitch);
      this.camera.position.set(currentPlane.x - fx * 30, currentPlane.y + 7.5 - fy * 16, currentPlane.z - fz * 30);
      this.camera.lookAt(currentPlane.x, currentPlane.y - 1.0, currentPlane.z);
      if (Math.abs(this.camera.fov - 80) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 80, 10, dt);
        this.camera.updateProjectionMatrix();
      }
      this.weapon.root.visible = false;
      this.nearbyLoot = null;
      this.streamStats = this.arena.updateStreaming(this.px, this.pz);

      if (currentPlane.progress >= 0.99 || currentPlane.finished) {
        this.jumpFromPlane();
      }
    } else if (this.dropPhase === 'parachuting') {
      const keyFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
      const keyRight = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
      const fwdInput = keyFwd !== 0 ? keyFwd : this.mobileMoveY;
      const rightInput = keyRight !== 0 ? keyRight : this.mobileMoveX;
      if (!this.chuteDeployed && this.py <= 34) {
        this.chuteDeployed = true;
        this.sound.playChuteOpen();
      }

      let wishX = 0;
      let wishZ = 0;
      if (Math.hypot(fwdInput, rightInput) > 0.05) {
        const fx = -Math.sin(this.yaw);
        const fz = -Math.cos(this.yaw);
        const rx = Math.cos(this.yaw);
        const rz = -Math.sin(this.yaw);
        wishX = fx * fwdInput + rx * rightInput;
        wishZ = fz * fwdInput + rz * rightInput;
        const len = Math.hypot(wishX, wishZ) || 1;
        wishX /= len;
        wishZ /= len;
      }

      const horizSpeed = this.chuteDeployed ? 17.5 : fwdInput > 0.25 ? 24.5 : 19.5;
      const targetDescent = this.chuteDeployed ? -7.2 : fwdInput > 0.25 ? -15.5 : -10.5;
      this.vy = THREE.MathUtils.damp(this.vy, targetDescent, 4.5, dt);

      const moved = resolveEntityPhysics(
        this.px + wishX * horizSpeed * dt,
        this.py,
        this.pz + wishZ * horizSpeed * dt,
        this.vy,
        this.localEyeHeight + 0.16,
        dt,
        0,
        this.builds,
        this.px,
        this.pz,
      );
      this.px = moved.x;
      this.py = moved.y;
      this.pz = moved.z;
      this.grounded = moved.grounded;
      this.moveSpeed = horizSpeed * 0.5;

      const swayRoll = this.chuteDeployed ? Math.sin(this.worldTime * 2.1) * 0.045 - rightInput * 0.06 : -rightInput * 0.095;
      this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, swayRoll, 7, dt);
      this.camera.position.set(this.px, this.py + this.localEyeHeight, this.pz);
      this.camera.rotation.set(THREE.MathUtils.clamp(this.pitch, -1.42, 1.25), this.yaw, this.cameraRoll);

      const dropFov = this.chuteDeployed ? 84 : 94;
      if (Math.abs(this.camera.fov - dropFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, dropFov, 7, dt);
        this.camera.updateProjectionMatrix();
      }
      this.weapon.root.visible = false;
      this.nearbyLoot = null;
      this.streamStats = this.arena.updateStreaming(this.px, this.pz);

      if (moved.grounded) {
        this.dropPhase = 'ground';
        this.chuteDeployed = false;
        this.vy = 0;
        this.landDip = -0.36;
        this.sound.playLandImpact();
        this.weapon.root.visible = !this.buildMode;
        if (this.matchMode === 'battle_royale' && !this.slots[0] && !this.slots[1]) {
          this.showNotice(this.deviceMode === 'mobile' ? 'ابحث عن الأسلحة وحقائب الإسعاف بالأسفل' : 'ابحث عن الأسلحة وحقائب الإسعاف — اضغط F للالتقاط');
        }
        this.emitHud();
      }
    } else {
      // Standard grounded FPS movement, tactical slide, reload, healing, quick-build & firing
      const activeSlot = this.getActiveSlotState();
      const activeDef = getWeaponDef(activeSlot.id);
      const keyFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
      const keyRight = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
      const fwdInput = keyFwd !== 0 ? keyFwd : this.mobileMoveY;
      const rightInput = keyRight !== 0 ? keyRight : this.mobileMoveX;
      const inputMag = Math.min(1, Math.hypot(fwdInput, rightInput));

      let wishX = 0;
      let wishZ = 0;
      let sprinting = false;
      let stepSpeed = 0;

      if (this.sliding) {
        this.slideTimer -= dt;
        this.slideSpeed = THREE.MathUtils.damp(this.slideSpeed, 4.6, 2.35, dt);
        if (Math.abs(rightInput) > 0.05) {
          const rx = Math.cos(this.yaw);
          const rz = -Math.sin(this.yaw);
          this.slideDirX += rx * rightInput * dt * 1.1;
          this.slideDirZ += rz * rightInput * dt * 1.1;
          const nLen = Math.hypot(this.slideDirX, this.slideDirZ) || 1;
          this.slideDirX /= nLen;
          this.slideDirZ /= nLen;
        }
        wishX = this.slideDirX;
        wishZ = this.slideDirZ;
        stepSpeed = this.slideSpeed;

        if (this.slideTimer <= 0 || this.slideSpeed < 5.0 || !this.grounded) {
          this.sliding = false;
          this.slideCooldown = SLIDE_COOLDOWN;
        }
      } else {
        sprinting = (this.keys.has('ShiftLeft') || this.mobileSprint) && fwdInput > 0.25 && !this.ads && !this.reloading;
        if (sprinting && this.healing) {
          this.cancelHeal();
        }
        const baseMove = sprinting ? 10.2 : this.healing ? 3.2 : this.ads ? 4.3 : 6.8;
        stepSpeed = inputMag < 0.06 ? 0 : baseMove * activeDef.moveSpeedMult * (keyFwd !== 0 || keyRight !== 0 ? 1 : inputMag);
        if (inputMag >= 0.06) {
          const fx = -Math.sin(this.yaw);
          const fz = -Math.cos(this.yaw);
          const rx = Math.cos(this.yaw);
          const rz = -Math.sin(this.yaw);
          wishX = fx * fwdInput + rx * rightInput;
          wishZ = fz * fwdInput + rz * rightInput;
          const len = Math.hypot(wishX, wishZ) || 1;
          wishX /= len;
          wishZ /= len;
        }
      }

      if (this.grounded) this.coyoteTimer = 0.1;
      else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

      const jumpPressed = this.keys.has('Space') || this.mobileJumpQueued;
      this.mobileJumpQueued = false;
      if (jumpPressed && this.coyoteTimer > 0) {
        if (this.sliding) {
          this.sliding = false;
          this.slideCooldown = SLIDE_COOLDOWN * 0.75;
        }
        this.vy = 9.0;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.sound.playFootstep(true);
      }

      const prevX = this.px;
      const prevZ = this.pz;
      const prevGrounded = this.grounded;
      const intendedDist = stepSpeed * dt;
      const colliderH = this.sliding ? Math.max(0.95, this.localEyeHeight * 0.62) : this.localEyeHeight + 0.16;
      const moved = resolveEntityPhysics(
        prevX + wishX * intendedDist,
        this.py,
        prevZ + wishZ * intendedDist,
        this.vy,
        colliderH,
        dt,
        24,
        this.builds,
        prevX,
        prevZ,
      );
      this.px = moved.x;
      this.py = moved.y;
      this.pz = moved.z;
      this.vy = moved.vy;
      this.grounded = moved.grounded;
      if (this.sliding && moved.hitWall && intendedDist > 0.01) {
        const actualDist = Math.hypot(this.px - prevX, this.pz - prevZ);
        if (actualDist < intendedDist * 0.35) {
          this.sliding = false;
          this.slideCooldown = SLIDE_COOLDOWN;
        }
      }
      this.moveSpeed = THREE.MathUtils.damp(this.moveSpeed, stepSpeed, 14, dt);

      if (!prevGrounded && this.grounded) {
        this.sound.playFootstep(true);
      } else if (this.grounded && !this.sliding && this.moveSpeed > 1.8) {
        this.footstepAccum += dt * (sprinting ? 2.95 : 2.05);
        if (this.footstepAccum >= 1) {
          this.footstepAccum = 0;
          this.sound.playFootstep(sprinting);
        }
      }

      // Medkit healing channel
      if (this.healing) {
        this.healElapsed += dt;
        if (this.healElapsed >= MEDKIT_USE_DURATION) {
          this.healing = false;
          this.healElapsed = 0;
          if (this.medkits > 0) {
            this.medkits -= 1;
            this.hp = Math.min(MAX_HEALTH, this.hp + MEDKIT_HEAL_AMOUNT);
            this.sound.playHealComplete();
            this.showNotice(`تمت استعادة +${MEDKIT_HEAL_AMOUNT} صحة`);
            if (this.mode === 'multiplayer') {
              this.sendWs({ type: 'player_heal', amount: MEDKIT_HEAL_AMOUNT });
            }
          }
          this.emitHud();
        }
      }

      // Reload completion (pulls from active slot's reserve pool)
      if (this.reloading) {
        this.reloadElapsed += dt;
        if (activeDef.category === 'melee') {
          this.reloading = false;
        } else if (this.reloadElapsed >= activeDef.reloadTime) {
          this.reloading = false;
          const needed = activeDef.magSize - activeSlot.ammo;
          const taken = Math.min(needed, activeSlot.reserve);
          activeSlot.ammo += taken;
          activeSlot.reserve -= taken;
        }
      }

      // Scan nearby ground loot for [F] pickup prompt + convenient close auto-loot for ammo/medkits
      let bestLoot: LootItem | null = null;
      let bestDistSq = 3.05 * 3.05;
      for (let i = 0; i < this.loot.length; i++) {
        const it = this.loot[i];
        if (it.taken) continue;
        if (Math.abs(it.y - this.py) > 2.0) continue;
        const dSq = (it.x - this.px) ** 2 + (it.z - this.pz) ** 2;
        if (dSq < 1.55 * 1.55 && (it.kind === 'medkit' || it.kind === 'ammo')) {
          this.pickupLootItem(it);
          if (it.taken) continue;
        }
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestLoot = it;
        }
      }
      this.nearbyLoot = bestLoot;

      // Update Quick-Build ghost preview when active
      if (this.buildMode && !this.paused) {
        const spec = BUILD_PIECE_SPECS[this.buildPiece];
        this.buildPreview = this.buildVisuals.computeSnappedPreview(
          this.px,
          this.py,
          this.pz,
          this.yaw,
          this.buildPiece,
          this.buildRotOffset,
          this.buildMaterials >= spec.cost,
          this.builds,
        );
        this.buildVisuals.updateGhost(this.buildPreview);
      } else {
        this.buildPreview = null;
        this.buildVisuals.updateGhost(null);
      }

      // Weapon fire / melee strike (suppressed while in Build Mode)
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
      this.dryFireCooldown = Math.max(0, this.dryFireCooldown - dt);
      if (this.firing && this.fireCooldown <= 0 && !this.paused && !this.buildMode) {
        this.fireActiveWeapon();
      }

      this.recoilKickPitch = THREE.MathUtils.damp(this.recoilKickPitch, 0, 14, dt);
      this.recoilKickYaw = THREE.MathUtils.damp(this.recoilKickYaw, 0, 14, dt);
      this.dynamicSpread = THREE.MathUtils.damp(this.dynamicSpread, 0, 10, dt);
      this.landDip = THREE.MathUtils.damp(this.landDip, 0, 11, dt);

      const targetEye = this.sliding ? this.localEyeHeight * 0.52 : this.localEyeHeight;
      this.currentEyeHeight = THREE.MathUtils.damp(this.currentEyeHeight, targetEye, 14, dt);
      const targetRoll = this.sliding ? this.slideTiltSign * 0.088 : 0;
      this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, targetRoll, 12, dt);

      this.camera.position.set(this.px, this.py + this.currentEyeHeight + this.landDip, this.pz);
      this.camera.rotation.set(
        THREE.MathUtils.clamp(this.pitch + this.recoilKickPitch, -1.49, 1.49),
        this.yaw + this.recoilKickYaw,
        this.cameraRoll,
      );

      const isAdsActive = this.ads && !this.reloading && !this.buildMode && !this.healing && activeDef.category !== 'melee';
      const isScoped = Boolean(activeDef.scopeOverlay && isAdsActive);
      const targetFov = isAdsActive
        ? activeDef.adsFov
        : this.sliding
          ? 88
          : sprinting
            ? 84
            : 78;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 13, dt);
        this.camera.updateProjectionMatrix();
      }

      this.weapon.root.visible = !this.buildMode && !isScoped;
      this.weapon.update({
        dt,
        ads: isAdsActive,
        sprinting: sprinting || this.sliding,
        moveSpeed: this.moveSpeed,
        grounded: this.grounded,
        reloading: this.reloading,
        reloadProgress: this.reloading && activeDef.reloadTime > 0 ? this.reloadElapsed / activeDef.reloadTime : 0,
        healing: this.healing,
        healProgress: this.healing ? this.healElapsed / MEDKIT_USE_DURATION : 0,
        swayX: this.pendingSwayX,
        swayY: this.pendingSwayY,
      });
      this.pendingSwayX *= 0.6;
      this.pendingSwayY *= 0.6;

      this.streamStats = this.arena.updateStreaming(this.px, this.pz);
    }

    this.buildVisuals.step(dt);
    this.lootVisuals.step(dt, this.px, this.pz);

    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.hitmarker = 'none';
    }
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 1.9);
    }

    // Step AI bots
    const shouldSimBots =
      this.botAgents.length > 0 &&
      (this.mode === 'solo' || (this.mode === 'multiplayer' && this.hostId === this.localId));
    if (shouldSimBots) {
      const targets: CombatTarget[] = [
        {
          id: this.localId,
          name: this.localName,
          team: this.localTeam,
          dropPhase: this.dropPhase,
          x: this.px,
          y: this.py,
          z: this.pz,
          eyeHeight: this.currentEyeHeight,
          alive: this.alive,
        },
      ];
      this.remotes.forEach((ent) => {
        targets.push({
          id: ent.id,
          name: ent.name,
          team: ent.team,
          dropPhase: ent.dropPhase,
          x: ent.curX,
          y: ent.curY,
          z: ent.curZ,
          eyeHeight: ent.eyeHeight,
          alive: ent.alive,
        });
      });

      stepBots(
        this.botAgents,
        targets,
        dt,
        {
          onPickupLoot: (_bot, lootId) => {
            const item = this.loot.find((l) => l.id === lootId);
            if (item && !item.taken) {
              item.taken = true;
              this.lootVisuals.markTaken(lootId);
              if (this.mode === 'multiplayer') {
                this.sendWs({ type: 'loot_pickup', lootId });
              }
            }
          },
          onHeal: (bot) => {
            const ent = this.remotes.get(bot.id);
            if (ent) {
              ent.hp = bot.hp;
              updateRigNameplate(ent.rig, ent.name, ent.hp, ent.alive && ent.dropPhase !== 'plane', ent.team);
            }
          },
          onShot: (bot, ox, oy, oz, hx, hy, hz, hitTarget, hitZone, hitBuildId) => {
            const wDef = getWeaponDef(bot.weaponId);
            const dist = Math.hypot(ox - focusX, oy - (this.camera.position.y || this.localEyeHeight), oz - focusZ);
            if (dist < 145) {
              this.spawnTracer(ox, oy, oz, hx, hy, hz, false);
              this.spawnSparks(hx, hy, hz, 2);
              this.sound.playWeaponShot(wDef.audio, dist);
            }

            if (this.mode === 'multiplayer') {
              this.sendWs({
                type: 'shoot',
                shooterId: bot.id,
                weaponId: bot.weaponId,
                ox: Number(ox.toFixed(2)),
                oy: Number(oy.toFixed(2)),
                oz: Number(oz.toFixed(2)),
                hx: Number(hx.toFixed(2)),
                hy: Number(hy.toFixed(2)),
                hz: Number(hz.toFixed(2)),
              });
            }

            if (hitBuildId) {
              this.applyBuildDamage(hitBuildId, Math.round(wDef.buildDamage * 0.65), dist);
            } else if (hitTarget) {
              if (hitTarget.id === this.localId) {
                if (this.mode === 'solo') {
                  this.damageLocalInSolo(bot, hitZone);
                } else {
                  this.sendWs({
                    type: 'hit',
                    targetId: this.localId,
                    hitZone,
                    weaponId: bot.weaponId,
                    shooterId: bot.id,
                    sx: bot.x,
                    sz: bot.z,
                  });
                }
              } else if (hitTarget.id.startsWith('bot-')) {
                this.damageBotAsAuthority(hitTarget.id, bot.id, bot.name, hitZone, bot.weaponId);
              } else if (this.mode === 'multiplayer') {
                this.sendWs({
                  type: 'hit',
                  targetId: hitTarget.id,
                  hitZone,
                  weaponId: bot.weaponId,
                  shooterId: bot.id,
                  sx: bot.x,
                  sz: bot.z,
                });
              }
            }
          },
        },
        {
          matchMode: this.matchMode,
          planePos: currentPlane,
          dynamicBuilds: this.builds,
          lootItems: this.loot,
        },
      );

      for (const bot of this.botAgents) {
        const ent = this.remotes.get(bot.id);
        if (!ent) continue;
        ent.team = bot.team;
        ent.dropPhase = bot.dropPhase;
        ent.weaponId = bot.weaponId;
        ent.targetX = bot.x;
        ent.targetY = bot.y;
        ent.targetZ = bot.z;
        ent.targetYaw = bot.yaw;
        ent.targetPitch = bot.pitch;
        ent.speed = bot.speed;
        ent.grounded = bot.grounded;
        ent.hp = bot.hp;
        ent.alive = bot.alive;
        ent.kills = bot.kills;
        ent.deaths = bot.deaths;
        updateRigNameplate(ent.rig, ent.name, ent.hp, ent.alive && ent.dropPhase !== 'plane', ent.team);
      }

      if (this.mode === 'multiplayer') {
        this.botSyncAccum += dt;
        if (this.botSyncAccum >= 0.08) {
          this.botSyncAccum = 0;
          this.sendWs({ type: 'bots_sync', bots: this.botAgents.map(serializeBot) });
        }
      }
    }

    // Smooth remote entity interpolation + strict chunk-based culling for players & parachutes
    const interpAlpha = 1 - Math.exp(-16 * dt);
    const focusCx = worldToChunkCoord(focusX);
    const focusCz = worldToChunkCoord(focusZ);
    this.remotes.forEach((ent) => {
      if (Math.hypot(ent.targetX - ent.curX, ent.targetZ - ent.curZ) > 16) {
        ent.curX = ent.targetX;
        ent.curY = ent.targetY;
        ent.curZ = ent.targetZ;
      } else {
        ent.curX += (ent.targetX - ent.curX) * interpAlpha;
        ent.curY += (ent.targetY - ent.curY) * interpAlpha;
        ent.curZ += (ent.targetZ - ent.curZ) * interpAlpha;
      }
      ent.curYaw = lerpAngle(ent.curYaw, ent.targetYaw, interpAlpha);
      ent.curPitch += (ent.targetPitch - ent.curPitch) * interpAlpha;

      // Keep dancing remote winner fully animated by the victory branch above
      if (isVictoryDance && ent.id === this.victoryWinnerId) {
        return;
      }

      // Show all paratroopers inside the enclosed staging cabin during the 20s countdown
      if (this.dropPhase === 'staging' && ent.dropPhase === 'staging') {
        ent.rig.root.visible = true;
        ent.rig.weaponGroup.visible = false;
        ent.rig.parachuteGroup.visible = false;
        ent.rig.root.position.set(ent.curX, ent.curY, ent.curZ);
        ent.rig.root.rotation.y = ent.curYaw;
        animateCombatRig(ent.rig, 0, 0, true, true, dt, false, false);
        return;
      }

      const entCx = worldToChunkCoord(ent.curX);
      const entCz = worldToChunkCoord(ent.curZ);
      const inActiveChunk =
        ent.id === this.spectateTargetId ||
        Math.max(Math.abs(entCx - focusCx), Math.abs(entCz - focusCz)) <= CHUNK_LOAD_RADIUS;

      if (!inActiveChunk || ent.dropPhase === 'plane' || ent.dropPhase === 'staging') {
        ent.rig.root.visible = false;
        ent.rig.parachuteGroup.visible = false;
        return;
      }

      ent.rig.root.visible = true;
      ent.rig.weaponGroup.visible = ent.weaponId !== 'knife' && ent.dropPhase === 'ground';
      ent.rig.root.position.set(ent.curX, ent.curY, ent.curZ);
      ent.rig.root.rotation.y = ent.curYaw;
      animateCombatRig(
        ent.rig,
        ent.speed,
        ent.curPitch,
        ent.grounded,
        ent.alive,
        dt,
        ent.sliding,
        ent.dropPhase === 'parachuting',
      );
    });

    // Throttled 20Hz state emission + 0.5Hz RTT ping
    if (this.mode === 'multiplayer' && this.ws?.readyState === WebSocket.OPEN) {
      this.netEmitAccum += dt;
      if (this.netEmitAccum >= 0.05) {
        this.netEmitAccum = 0;
        this.sendWs({
          type: 'update_state',
          dropPhase: this.dropPhase,
          weaponId: this.getActiveWeaponId(),
          x: Number(this.px.toFixed(2)),
          y: Number(this.py.toFixed(2)),
          z: Number(this.pz.toFixed(2)),
          yaw: Number(this.yaw.toFixed(3)),
          pitch: Number(this.pitch.toFixed(3)),
          speed: Number(this.moveSpeed.toFixed(2)),
          grounded: this.grounded,
          sliding: this.sliding,
          ads: this.ads && !this.buildMode,
          reloading: this.reloading,
        });
      }
      this.pingAccum += dt;
      if (this.pingAccum >= 2.0) {
        this.pingAccum = 0;
        this.sendWs({ type: 'client_ping', t: performance.now() });
      }
    }

    for (let i = 0; i < this.tracerPool.length; i++) {
      const tr = this.tracerPool[i];
      if (!tr.active) continue;
      tr.life -= dt;
      if (tr.life <= 0) {
        tr.active = false;
        tr.mesh.visible = false;
      }
    }
    for (let i = 0; i < this.sparkPool.length; i++) {
      const sp = this.sparkPool[i];
      if (!sp.active) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.active = false;
        sp.mesh.visible = false;
      } else {
        sp.vy -= 18 * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
      }
    }

    const nowMs = performance.now();
    if (this.killFeed.length > 0 && nowMs - this.killFeed[this.killFeed.length - 1].timestamp > 6000) {
      this.killFeed = this.killFeed.filter((k) => nowMs - k.timestamp <= 6000);
    }
  }

  private loop = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    const dt = Math.min(0.05, rawDt);
    this.lastTime = now;

    this.fpsSamples += 1;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.45) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
      this.fpsSamples = 0;
      this.fpsAccum = 0;
    }

    if (this.activeContext) {
      if (this.mode === 'menu') {
        this.menuOrbitAngle += dt * 0.075;
        const radius = 44;
        const cx = Math.cos(this.menuOrbitAngle) * radius;
        const cz = Math.sin(this.menuOrbitAngle) * radius;
        this.camera.fov = 62;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(cx, 19 + Math.sin(this.menuOrbitAngle * 1.4) * 1.6, cz);
        this.camera.lookAt(0, 3.0, -8);
        this.streamStats = this.arena.updateStreaming(cx * 0.3, cz * 0.3);
      } else {
        this.stepGameplay(dt);
        this.hudEmitAccum += dt;
        if (this.hudEmitAccum >= 0.05) {
          this.hudEmitAccum = 0;
          this.emitHud();
        }
      }

      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      afterDraw(this.renderer, this.loop, (h) => {
        this.frameHandle = h;
      });
    } else {
      this.frameHandle = { kind: 'raf', id: requestAnimationFrame(this.loop) };
    }
  };

  private formatSlotHud(index: 0 | 1 | 2): WeaponSlotHud {
    const s = this.slots[index];
    if (!s) {
      return { index, id: null, shortName: 'فارغ', categoryLabel: '', rarityCss: '#475569', ammo: 0, reserve: 0 };
    }
    const def = getWeaponDef(s.id);
    return {
      index,
      id: def.id,
      shortName: def.shortName,
      categoryLabel: def.categoryLabel,
      rarityCss: RARITY_COLORS[def.rarity].css,
      ammo: s.ammo,
      reserve: s.reserve,
    };
  }

  private emitHud(): void {
    const scoreboard: ScoreRow[] = [];
    const enemies: RadarDot[] = [];
    const builds: RadarBuildDot[] = [];
    let humanCount = 1;
    let aliveCount = 0;
    let alphaScore = 0;
    let bravoScore = 0;

    if (this.mode !== 'menu') {
      if (this.alive) aliveCount += 1;
      if (this.localTeam === 1) alphaScore += this.kills;
      else if (this.localTeam === 2) bravoScore += this.kills;

      scoreboard.push({
        id: this.localId,
        name: this.localName,
        team: this.localTeam,
        kills: this.kills,
        deaths: this.deaths,
        alive: this.alive,
        isLocal: true,
        isBot: false,
      });
      this.remotes.forEach((ent) => {
        if (!ent.isBot) humanCount += 1;
        if (ent.alive) aliveCount += 1;
        if (ent.team === 1) alphaScore += ent.kills;
        else if (ent.team === 2) bravoScore += ent.kills;
        scoreboard.push({
          id: ent.id,
          name: ent.name,
          team: ent.team,
          kills: ent.kills,
          deaths: ent.deaths,
          alive: ent.alive,
          isLocal: false,
          isBot: ent.isBot,
        });
        enemies.push({
          x: ent.curX,
          z: ent.curZ,
          alive: ent.alive,
          isBot: ent.isBot,
          team: ent.team,
          dropPhase: ent.dropPhase,
        });
      });
      scoreboard.sort((a, b) => Number(b.alive) - Number(a.alive) || b.kills - a.kills || a.deaths - b.deaths || a.name.localeCompare(b.name));

      for (let i = 0; i < this.builds.length; i++) {
        const b = this.builds[i];
        if (Math.abs(b.x - this.px) < 82 && Math.abs(b.z - this.pz) < 82) {
          builds.push({ x: b.x, z: b.z, kind: b.kind, rot: b.rot });
        }
      }
    }

    const activeSlot = this.getActiveSlotState();
    const activeDef = getWeaponDef(activeSlot.id);
    const isAdsActive =
      this.ads && !this.reloading && !this.buildMode && !this.healing && this.dropPhase === 'ground' && activeDef.category !== 'melee';

    let planeHud: PlaneHudState | null = null;
    if (this.planeFlight && this.planeElapsed < this.planeFlight.duration + 1.0) {
      const sp = samplePlanePosition(this.planeFlight, this.planeElapsed);
      planeHud = {
        startX: this.planeFlight.startX,
        startZ: this.planeFlight.startZ,
        endX: this.planeFlight.endX,
        endZ: this.planeFlight.endZ,
        x: sp.x,
        z: sp.z,
        yaw: this.planeFlight.yaw,
        progress: sp.progress,
        altitude: sp.y,
      };
    }

    let nearbyLootHud: LootPromptHud | null = null;
    if (this.nearbyLoot && !this.nearbyLoot.taken && this.dropPhase === 'ground') {
      const it = this.nearbyLoot;
      if (it.kind === 'weapon' && it.weaponId) {
        const d = getWeaponDef(it.weaponId);
        nearbyLootHud = {
          id: it.id,
          kind: 'weapon',
          title: d.name,
          subtitle: `${d.categoryLabel} · ${RARITY_COLORS[d.rarity].label}`,
          rarityCss: RARITY_COLORS[d.rarity].css,
        };
      } else if (it.kind === 'medkit') {
        nearbyLootHud = {
          id: it.id,
          kind: 'medkit',
          title: 'حقيبة إسعاف',
          subtitle: this.medkits >= MAX_MEDKITS ? 'الحقيبة ممتلئة (5/5)' : `تستعيد +${MEDKIT_HEAL_AMOUNT} صحة`,
          rarityCss: '#22c55e',
        };
      } else {
        nearbyLootHud = {
          id: it.id,
          kind: 'ammo',
          title: 'صندوق ذخيرة',
          subtitle: `+${it.ammoAmount ?? 45} طلقة احتياطية`,
          rarityCss: '#fbbf24',
        };
      }
    }

    const worldAng = Math.atan2(-(this.damageSourceX - this.px), -(this.damageSourceZ - this.pz));
    const damageAngleRad = this.yaw - worldAng;

    const spreadBase = activeDef.category === 'shotgun' ? 18 : activeDef.category === 'sniper' ? 14 : 6;
    const spreadPx = Math.round(
      THREE.MathUtils.clamp(
        spreadBase + (this.sliding ? 3 : this.moveSpeed * 1.35) + this.dynamicSpread * 720 + (this.grounded ? 0 : 12),
        5,
        44,
      ),
    );

    const specEnt =
      !this.alive && this.matchMode === 'battle_royale' && this.spectateTargetId
        ? (this.remotes.get(this.spectateTargetId) ?? null)
        : null;
    const spectatingName = specEnt?.name ?? null;
    const spectatingInfo: SpectatingHudInfo | null = specEnt
      ? (() => {
          const wDef = getWeaponDef(specEnt.weaponId);
          return {
            id: specEnt.id,
            name: specEnt.name,
            hp: Math.max(0, Math.ceil(specEnt.hp)),
            maxHp: MAX_HEALTH,
            weaponName: wDef.name,
            weaponRarityCss: RARITY_COLORS[wDef.rarity].css,
            kills: specEnt.kills,
            alive: specEnt.alive,
          };
        })()
      : null;

    this.onHudUpdate({
      mode: this.mode,
      matchMode: this.matchMode,
      isRanked: this.isRanked,
      stagingRemaining: this.stagingRemaining,
      spectatingName,
      spectatingInfo,
      spectateNotice: this.spectateNotice,
      isHost: this.mode === 'solo' || this.hostId === this.localId,
      localTeam: this.localTeam,
      alphaScore,
      bravoScore,
      roomCode: this.roomCode,
      playerCount: this.mode === 'multiplayer' ? humanCount : scoreboard.length,
      maxPlayers: this.maxPlayers,
      aliveCount,
      totalCombatants: scoreboard.length,
      brPlacement: this.brPlacement,
      brWinnerName: this.brWinnerName,
      dropPhase: this.dropPhase,
      altitude: Math.max(0, Math.round(this.py)),
      chuteDeployed: this.chuteDeployed,
      plane: planeHud,
      hp: Math.ceil(this.hp),
      alive: this.alive,
      respawnRemaining: this.respawnRemaining,
      killedBy: this.killedBy,
      killedByHeadshot: this.killedByHeadshot,
      activeSlot: this.activeSlot,
      weaponId: activeDef.id,
      weaponName: activeDef.name,
      weaponCategory: activeDef.categoryLabel,
      weaponRarityCss: RARITY_COLORS[activeDef.rarity].css,
      isMelee: activeDef.category === 'melee',
      scoped: Boolean(activeDef.scopeOverlay && isAdsActive),
      preferredPrimary: this.preferredPrimary,
      slots: [this.formatSlotHud(0), this.formatSlotHud(1), this.formatSlotHud(2)],
      ammo: activeSlot.ammo,
      magSize: activeDef.magSize,
      reserveAmmo: activeSlot.reserve,
      reloading: this.reloading,
      reloadProgress: this.reloading && activeDef.reloadTime > 0 ? Math.min(1, this.reloadElapsed / activeDef.reloadTime) : 0,
      medkits: this.medkits,
      maxMedkits: MAX_MEDKITS,
      healing: this.healing,
      healProgress: this.healing ? Math.min(1, this.healElapsed / MEDKIT_USE_DURATION) : 0,
      nearbyLoot: nearbyLootHud,
      pickupNotice: this.pickupNotice,
      ads: isAdsActive,
      sliding: this.sliding,
      slideCooldownRatio: this.slideCooldown > 0 ? this.slideCooldown / SLIDE_COOLDOWN : 0,
      buildMode: this.buildMode,
      buildPiece: this.buildPiece,
      buildMaterials: this.buildMaterials,
      maxBuildMaterials: MAX_BUILD_MATS,
      buildValid: Boolean(this.buildPreview?.valid),
      spreadPx,
      pointerLocked: this.pointerLocked || !this.paused,
      hitmarker: this.hitmarker,
      damageFlash: this.damageFlash,
      damageAngleRad,
      currentZone: this.streamStats.currentZone,
      fps: this.currentFps,
      pingMs: this.pingMs,
      activeChunks: this.streamStats.activeChunks,
      totalChunks: this.streamStats.totalChunks,
      scoreboard,
      killFeed: [...this.killFeed],
      radar: {
        localX: this.px,
        localZ: this.pz,
        localYaw: this.yaw,
        enemies,
        builds,
      },
      connectionStatus: this.connectionStatus,
      connectionError: this.connectionError,
    });
  }

  private onResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.mode === 'menu' || !this.activeContext) return;
    if (e.code === 'Escape' && !this.pointerLocked) {
      if (this.buildMode) {
        this.exitBuildMode();
        return;
      }
      this.paused = !this.paused;
      if (this.paused) {
        this.firing = false;
        this.ads = false;
        this.keys.clear();
      }
      this.emitHud();
      return;
    }
    if (this.paused) return;
    if (e.code === 'Space' || e.code === 'Tab') {
      e.preventDefault();
    }
    const wasDown = this.keys.has(e.code);
    this.keys.add(e.code);

    // Jump from transport plane (or deploy chute early) with T (or Space once parachuting)
    if (e.code === 'KeyT' && !wasDown && (this.dropPhase === 'plane' || this.dropPhase === 'parachuting')) {
      this.jumpFromPlane();
      return;
    }
    if (e.code === 'Space' && !wasDown && this.dropPhase === 'parachuting' && !this.chuteDeployed) {
      this.jumpFromPlane();
      return;
    }

    if (this.dropPhase !== 'ground') return;

    if (e.code === 'KeyC' && !wasDown) {
      this.tryStartSlide();
    } else if ((e.code === 'KeyE' || e.code === 'KeyQ') && !wasDown && this.alive) {
      // Both E and Q toggle/exit Build Mode cleanly and immediately restore weapon mode
      this.toggleBuildMode();
    } else if (e.code === 'KeyF' && !wasDown && this.nearbyLoot) {
      this.pickupLootItem(this.nearbyLoot);
    } else if ((e.code === 'KeyH' || e.code === 'Digit4') && !wasDown) {
      this.tryStartHeal();
    } else if (e.code === 'Digit1') {
      if (this.buildMode) {
        this.buildPiece = 'wall';
        this.emitHud();
      } else {
        this.selectSlot(0);
      }
    } else if (e.code === 'Digit2') {
      if (this.buildMode) {
        this.buildPiece = 'ramp';
        this.emitHud();
      } else {
        this.selectSlot(1);
      }
    } else if (e.code === 'Digit3') {
      if (this.buildMode) {
        this.buildPiece = 'barrier';
        this.emitHud();
      } else {
        this.selectSlot(2);
      }
    } else if (e.code === 'KeyR' && !wasDown) {
      if (this.buildMode) {
        this.buildRotOffset = (this.buildRotOffset + 1) % 4;
      } else {
        this.startReload();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.mode === 'menu' || this.paused || this.dropPhase !== 'ground') return;
    const dir = e.deltaY > 0 ? 1 : -1;
    if (this.buildMode) {
      const idx = BUILD_ORDER.indexOf(this.buildPiece);
      this.buildPiece = BUILD_ORDER[(idx + dir + BUILD_ORDER.length) % BUILD_ORDER.length];
      this.emitHud();
    } else {
      this.cycleWeaponSlot(dir);
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.deviceMode === 'mobile') return;
    if (this.mode === 'menu' || !this.activeContext) return;
    if (e.target !== this.renderer.domElement) return;
    if (!this.pointerLocked) {
      this.requestPointerLock();
      this.dragLooking = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
    if (this.dropPhase !== 'ground') return;
    if (this.buildMode) {
      if (e.button === 0) {
        this.tryPlaceBuild();
      } else if (e.button === 2) {
        this.exitBuildMode();
      }
      return;
    }
    if (e.button === 0) {
      this.firing = true;
      this.triggerConsumed = false;
    }
    if (e.button === 2) {
      this.ads = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (this.deviceMode === 'mobile') return;
    if (e.button === 0) {
      this.firing = false;
      this.triggerConsumed = false;
    }
    if (e.button === 2) this.ads = false;
    if (!this.pointerLocked && e.buttons === 0) {
      this.dragLooking = false;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.deviceMode === 'mobile') return;
    if (this.mode === 'menu' || !this.alive || !this.activeContext) return;
    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = e.movementX;
      dy = e.movementY;
    } else if (this.dragLooking) {
      dx = e.clientX - this.lastPointerX;
      dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else {
      return;
    }
    const def = getWeaponDef(this.getActiveWeaponId());
    const mult =
      this.ads && !this.buildMode && this.dropPhase === 'ground'
        ? def.scopeOverlay
          ? 0.28
          : 0.58
        : 1.0;
    this.yaw -= dx * this.sensitivity * mult;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * this.sensitivity * mult, -1.46, 1.46);
    this.pendingSwayX = dx * 0.00055;
    this.pendingSwayY = dy * 0.00055;
  };

  private onPointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.pointerLocked = locked;
    if (locked) {
      this.hadPointerLock = true;
      this.paused = false;
    } else {
      if (this.hadPointerLock && this.mode !== 'menu' && this.alive && !this.brWinnerName) {
        this.paused = true;
      }
      this.firing = false;
      this.ads = false;
      this.dragLooking = false;
      this.keys.clear();
    }
    this.emitHud();
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.mode !== 'menu') e.preventDefault();
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    cancelFrameHandle(this.frameHandle);
  };

  private onContextRestored = (): void => {
    this.lastTime = performance.now();
    this.loop();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  public dispose(): void {
    this.disposed = true;
    cancelFrameHandle(this.frameHandle);
    this.closeSocket();
    this.clearEntities();
    this.sound.dispose();

    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.tracerGeo.dispose();
    this.tracerMatLocal.dispose();
    this.tracerMatEnemy.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.buildVisuals.dispose();
    this.lootVisuals.dispose();
    this.planeVisual.dispose();
    this.stagingCabin.dispose();
    this.victoryFx.dispose();
    this.scene.remove(this.victoryRig.root);
    this.victoryRig.dispose();
    this.weapon.dispose();
    this.arena.dispose();
    this.envTex.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
