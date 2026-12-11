import { useEffect, useMemo, useRef, useState } from 'react';
import { CharacterStudio } from './components/CharacterStudio';
import { DeviceSelectOverlay } from './components/DeviceSelectOverlay';
import { GameHud } from './components/GameHud';
import { MainMenu } from './components/MainMenu';
import type { MobileControlActions } from './components/MobileControls';
import { FpsGameEngine, type DeviceMode, type HudSnapshot } from './game/fpsEngine';
import { TOTAL_CHUNKS } from './shared/mapData';
import {
  DEFAULT_AVATAR,
  MAGAZINE_SIZE,
  MAX_BUILD_MATS,
  MAX_HEALTH,
  MAX_MEDKITS,
  MAX_ROOM_PLAYERS,
  sanitizeAvatarConfig,
  START_BUILD_MATS,
  type AvatarConfig,
} from './shared/types';
import type { WeaponId } from './shared/weapons';

const STORAGE_AVATAR_KEY = 'vanguard_avatar_v1';
const STORAGE_NAME_KEY = 'vanguard_callsign_v1';
const STORAGE_SENS_KEY = 'vanguard_sens_v1';

function loadSavedAvatar(): AvatarConfig {
  try {
    const raw = localStorage.getItem(STORAGE_AVATAR_KEY);
    if (!raw) return DEFAULT_AVATAR;
    return sanitizeAvatarConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_AVATAR;
  }
}

function loadSavedCallsign(): string {
  try {
    return localStorage.getItem(STORAGE_NAME_KEY) || `مقاتل${Math.floor(10 + Math.random() * 89)}`;
  } catch {
    return 'مقاتل';
  }
}

function loadSavedSens(): number {
  try {
    const val = Number(localStorage.getItem(STORAGE_SENS_KEY));
    return Number.isFinite(val) && val >= 0.0007 && val <= 0.0055 ? val : 0.0021;
  } catch {
    return 0.0021;
  }
}

function readRoomFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  } catch {
    return '';
  }
}

const INITIAL_HUD: HudSnapshot = {
  mode: 'menu',
  matchMode: 'battle_royale',
  isRanked: false,
  stagingRemaining: 0,
  spectatingName: null,
  spectatingInfo: null,
  spectateNotice: null,
  isHost: true,
  localTeam: 0,
  alphaScore: 0,
  bravoScore: 0,
  roomCode: null,
  playerCount: 1,
  maxPlayers: MAX_ROOM_PLAYERS,
  aliveCount: 1,
  totalCombatants: 1,
  brPlacement: null,
  brWinnerName: null,
  dropPhase: 'ground',
  altitude: 0,
  chuteDeployed: false,
  plane: null,
  hp: MAX_HEALTH,
  alive: true,
  respawnRemaining: 0,
  killedBy: null,
  killedByHeadshot: false,
  activeSlot: 2,
  weaponId: 'knife',
  weaponName: 'سكين قتالي',
  weaponCategory: 'قتال قريب',
  weaponRarityCss: '#94a3b8',
  isMelee: true,
  scoped: false,
  preferredPrimary: 'm41c',
  slots: [
    { index: 0, id: null, shortName: 'فارغ', categoryLabel: '', rarityCss: '#475569', ammo: 0, reserve: 0 },
    { index: 1, id: null, shortName: 'فارغ', categoryLabel: '', rarityCss: '#475569', ammo: 0, reserve: 0 },
    { index: 2, id: 'knife', shortName: 'سكين', categoryLabel: 'قتال قريب', rarityCss: '#94a3b8', ammo: 0, reserve: 0 },
  ],
  ammo: MAGAZINE_SIZE,
  magSize: MAGAZINE_SIZE,
  reserveAmmo: 0,
  reloading: false,
  reloadProgress: 0,
  medkits: 0,
  maxMedkits: MAX_MEDKITS,
  healing: false,
  healProgress: 0,
  nearbyLoot: null,
  pickupNotice: null,
  ads: false,
  sliding: false,
  slideCooldownRatio: 0,
  buildMode: false,
  buildPiece: 'wall',
  buildMaterials: START_BUILD_MATS,
  maxBuildMaterials: MAX_BUILD_MATS,
  buildValid: true,
  spreadPx: 8,
  pointerLocked: false,
  hitmarker: 'none',
  damageFlash: 0,
  damageAngleRad: 0,
  currentZone: 'بلدة الطليعة',
  fps: 60,
  pingMs: null,
  activeChunks: 25,
  totalChunks: TOTAL_CHUNKS,
  scoreboard: [],
  killFeed: [],
  radar: { localX: 0, localZ: 0, localYaw: 0, enemies: [], builds: [] },
  connectionStatus: 'idle',
  connectionError: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FpsGameEngine | null>(null);

  const [deviceMode, setDeviceMode] = useState<DeviceMode | null>(null);
  const [callsign, setCallsign] = useState<string>(loadSavedCallsign);
  const [avatar, setAvatar] = useState<AvatarConfig>(loadSavedAvatar);
  const [preferredPrimary, setPreferredPrimary] = useState<WeaponId>('m41c');
  const [sensitivity, setSensitivity] = useState<number>(loadSavedSens);
  const [muted, setMuted] = useState<boolean>(false);
  const [showPerf, setShowPerf] = useState<boolean>(true);
  const [studioOpen, setStudioOpen] = useState<boolean>(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [initialRoomCode] = useState<string>(readRoomFromUrl);

  const mobileActions = useMemo<MobileControlActions>(
    () => ({
      onMove: (right, forward, sprint) => engineRef.current?.setMobileMove(right, forward, sprint),
      onLook: (dx, dy) => engineRef.current?.applyMobileLook(dx, dy),
      onFireChange: (active) => engineRef.current?.setMobileFire(active),
      onToggleAds: () => engineRef.current?.toggleMobileAds(),
      onJump: () => engineRef.current?.triggerMobileJump(),
      onSlide: () => engineRef.current?.triggerMobileSlide(),
      onReload: () => engineRef.current?.triggerMobileReload(),
      onBuildToggle: () => engineRef.current?.triggerMobileBuildToggle(),
      onExitBuild: () => engineRef.current?.triggerMobileExitBuild(),
      onSelectBuildPiece: (kind) => engineRef.current?.selectBuildPiece(kind),
      onSelectWeaponSlot: (slot) => engineRef.current?.selectWeaponSlot(slot),
      onLoot: () => engineRef.current?.triggerMobileLoot(),
      onHeal: () => engineRef.current?.triggerMobileHeal(),
      onJumpPlane: () => engineRef.current?.jumpFromPlane(),
      onOpenPause: () => engineRef.current?.setPaused(true),
    }),
    [],
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const engine = new FpsGameEngine(container, callsign, avatar, (snapshot) => {
      setHud(snapshot);
    });
    engine.setSensitivity(sensitivity);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Mount arena once; profile/sensitivity sync via dedicated effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setLocalProfile(callsign, avatar);
    try {
      localStorage.setItem(STORAGE_NAME_KEY, callsign);
      localStorage.setItem(STORAGE_AVATAR_KEY, JSON.stringify(avatar));
    } catch {
      // Ignore storage quota restrictions
    }
  }, [callsign, avatar]);

  useEffect(() => {
    engineRef.current?.setPreferredPrimary(preferredPrimary);
  }, [preferredPrimary]);

  useEffect(() => {
    engineRef.current?.setSensitivity(sensitivity);
    try {
      localStorage.setItem(STORAGE_SENS_KEY, String(sensitivity));
    } catch {
      // Ignore
    }
  }, [sensitivity]);

  useEffect(() => {
    engineRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    engineRef.current?.setActiveRender(!studioOpen);
  }, [studioOpen]);

  useEffect(() => {
    if (deviceMode) {
      engineRef.current?.setDeviceMode(deviceMode);
    }
  }, [deviceMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'F3') {
        e.preventDefault();
        setShowPerf((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSaveAvatar = (next: AvatarConfig) => {
    setAvatar(sanitizeAvatarConfig(next));
    setStudioOpen(false);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0c0f14]">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {deviceMode === null && (
        <DeviceSelectOverlay onSelect={(mode) => setDeviceMode(mode)} />
      )}

      {deviceMode !== null && hud.mode === 'menu' && !studioOpen && (
        <MainMenu
          deviceMode={deviceMode}
          onSwitchDevice={() => setDeviceMode((m) => (m === 'mobile' ? 'pc' : 'mobile'))}
          callsign={callsign}
          onCallsignChange={setCallsign}
          preferredPrimary={preferredPrimary}
          onPreferredPrimaryChange={setPreferredPrimary}
          initialRoomCode={initialRoomCode}
          connectionStatus={hud.connectionStatus}
          connectionError={hud.connectionError}
          onStartRankedBr={() => engineRef.current?.startRankedBattleRoyale()}
          onCreateRoom={(botCount, matchMode, maxPlayers) =>
            engineRef.current?.createMultiplayerRoom(botCount, matchMode, maxPlayers, preferredPrimary)
          }
          onJoinRoom={(code) => engineRef.current?.joinMultiplayerRoom(code)}
          onPlaySolo={(botCount, matchMode) => engineRef.current?.startSoloMatch(botCount, matchMode, preferredPrimary)}
          onOpenStudio={() => setStudioOpen(true)}
        />
      )}

      {deviceMode !== null && hud.mode !== 'menu' && !studioOpen && (
        <GameHud
          hud={hud}
          deviceMode={deviceMode}
          mobileActions={mobileActions}
          onSwitchDevice={() => setDeviceMode((m) => (m === 'mobile' ? 'pc' : 'mobile'))}
          sensitivity={sensitivity}
          muted={muted}
          showPerf={showPerf}
          onSensitivityChange={setSensitivity}
          onPrimaryWeaponChange={setPreferredPrimary}
          onToggleMute={() => setMuted((m) => !m)}
          onTogglePerf={() => setShowPerf((v) => !v)}
          onJumpPlane={() => engineRef.current?.jumpFromPlane()}
          onSpectateKiller={() => engineRef.current?.spectateKiller()}
          onSpectateNext={() => engineRef.current?.cycleSpectateTarget()}
          onRestartMatch={() => engineRef.current?.restartMatch()}
          onSwitchTeam={() => engineRef.current?.switchTeam()}
          onResume={() => engineRef.current?.requestPointerLock()}
          onOpenStudio={() => setStudioOpen(true)}
          onLeaveMatch={() => engineRef.current?.leaveToMenu()}
        />
      )}

      {studioOpen && (
        <CharacterStudio
          initialAvatar={avatar}
          onSave={handleSaveAvatar}
          onClose={() => setStudioOpen(false)}
        />
      )}
    </div>
  );
}
