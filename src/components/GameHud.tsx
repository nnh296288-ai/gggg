import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  Eye,
  Flame,
  Heart,
  LogOut,
  Map as MapIcon,
  Monitor,
  Pause,
  Plane,
  Play,
  RotateCcw,
  Smartphone,
  Trophy,
  UserCog,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BUILD_PIECE_SPECS, MATCH_MODE_META, RANKED_STAGING_SECONDS, type BuildPieceKind } from '../shared/types';
import type { WeaponId } from '../shared/weapons';
import type { DeviceMode, HudSnapshot } from '../game/fpsEngine';
import { WeaponSelect } from './MainMenu';
import { MobileControls, type MobileControlActions } from './MobileControls';
import { DropZoneMap, RadarMinimap } from './RadarMinimap';

interface GameHudProps {
  hud: HudSnapshot;
  deviceMode: DeviceMode;
  mobileActions: MobileControlActions;
  onSwitchDevice: () => void;
  sensitivity: number;
  muted: boolean;
  showPerf: boolean;
  onSensitivityChange: (val: number) => void;
  onPrimaryWeaponChange: (id: WeaponId) => void;
  onToggleMute: () => void;
  onTogglePerf: () => void;
  onJumpPlane: () => void;
  onSpectateKiller: () => void;
  onSpectateNext: () => void;
  onRestartMatch: () => void;
  onSwitchTeam: () => void;
  onResume: () => void;
  onOpenStudio: () => void;
  onLeaveMatch: () => void;
}

const BUILD_PIECES: { kind: BuildPieceKind; key: string }[] = [
  { kind: 'wall', key: '1' },
  { kind: 'ramp', key: '2' },
  { kind: 'barrier', key: '3' },
];

export function GameHud({
  hud,
  deviceMode,
  mobileActions,
  onSwitchDevice,
  sensitivity,
  muted,
  showPerf,
  onSensitivityChange,
  onPrimaryWeaponChange,
  onToggleMute,
  onTogglePerf,
  onJumpPlane,
  onSpectateKiller,
  onSpectateNext,
  onRestartMatch,
  onSwitchTeam,
  onResume,
  onOpenStudio,
  onLeaveMatch,
}: GameHudProps) {
  const isMobile = deviceMode === 'mobile';
  const [showBoard, setShowBoard] = useState(false);
  const [showFullMap, setShowFullMap] = useState(false);
  const [copied, setCopied] = useState(false);
  const [spectateMinimized, setSpectateMinimized] = useState(false);

  useEffect(() => {
    if (hud.alive) {
      setSpectateMinimized(false);
    }
  }, [hud.alive]);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setShowBoard(true);
      } else if (e.code === 'KeyM' && !e.repeat) {
        setShowFullMap((v) => !v);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') setShowBoard(false);
    };
    const onBlur = () => {
      setShowBoard(false);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const copyRoomLink = () => {
    if (!hud.roomCode) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${hud.roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const lowHp = hud.hp > 0 && hud.hp <= 34;
  const lowAmmo = !hud.isMelee && hud.ammo <= Math.max(2, Math.floor(hud.magSize * 0.22)) && !hud.reloading;
  const canHealNow = hud.alive && hud.dropPhase === 'ground' && hud.medkits > 0 && hud.hp < 100 && !hud.healing;
  const gap = hud.spreadPx;
  const isBrEnded = hud.matchMode === 'battle_royale' && Boolean(hud.brWinnerName);
  const isLocalWinner = isBrEnded && hud.alive && hud.brPlacement === 1;
  const showPauseOverlay = hud.alive && !isBrEnded && !hud.pointerLocked && !showBoard;
  const showMobileTouchLayer = isMobile && hud.alive && !isBrEnded && !showPauseOverlay && !showBoard && !showFullMap;
  const stagingSec = Math.max(0, Math.ceil(hud.stagingRemaining));
  const stagingRatio = Math.max(0, Math.min(1, hud.stagingRemaining / RANKED_STAGING_SECONDS));
  const modeLabel = hud.isRanked ? 'تصنيف الباتل رويال' : MATCH_MODE_META[hud.matchMode].shortLabel;

  return (
    <div dir="rtl" className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Multi-touch virtual controls (rendered exclusively when Mobile mode is active) */}
      {showMobileTouchLayer && <MobileControls hud={hud} actions={mobileActions} />}

      {/* Sniper / Marksman high-magnification optical reticle overlay */}
      {hud.scoped && hud.alive && !isBrEnded && (
        <div
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(circle at center, transparent 27%, rgba(5, 8, 12, 0.96) 36%)',
          }}
        >
          <div className="absolute left-0 right-0 top-1/2 h-px bg-black/90" />
          <div className="absolute top-0 bottom-0 left-1/2 w-px bg-black/90" />
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-red-500" />
        </div>
      )}

      {/* Damage screen vignette flash */}
      {hud.damageFlash > 0.02 && (
        <div
          className="absolute inset-0 transition-opacity duration-75"
          style={{
            opacity: hud.damageFlash * 0.6,
            boxShadow: 'inset 0 0 110px 28px rgba(220, 38, 38, 0.85)',
          }}
        />
      )}

      {/* Directional incoming damage tick */}
      {hud.damageFlash > 0.08 && hud.alive && (
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-44 h-44"
          style={{
            opacity: hud.damageFlash,
            transform: `translate(-50%, -50%) rotate(${hud.damageAngleRad}rad)`,
          }}
        >
          <div className="mx-auto w-14 h-2 bg-red-500" />
        </div>
      )}

      {/* Interactive 20-second Ranked Battle Royale staging cabin countdown banner */}
      {hud.dropPhase === 'staging' && hud.alive && !isBrEnded && (
        <>
          <div className="absolute top-5 left-1/2 -translate-x-1/2 w-[min(360px,90vw)] bg-[#0c1016]/94 border-2 border-red-500/75 px-5 py-3 text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-red-400">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>وضع تصنيف الباتل رويال · مقصورة الطائرة</span>
            </div>
            <div className="flex items-baseline justify-center gap-2 tabular-nums">
              <span
                className={`font-display text-4xl font-black leading-none ${
                  stagingSec <= 5 ? 'text-red-400' : 'text-white'
                }`}
              >
                {stagingSec}
              </span>
              <span className="text-base font-bold text-amber-300">ثانية</span>
            </div>
            <div className="h-1.5 w-full bg-white/15 overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${
                  stagingSec <= 2 ? 'bg-emerald-400' : stagingSec <= 5 ? 'bg-amber-400' : 'bg-red-500'
                }`}
                style={{ width: `${Math.round(stagingRatio * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
              <span>تجهز للإقلاع والقفز</span>
              <span className="font-semibold text-amber-300">{hud.totalCombatants} مقاتلاً</span>
            </div>
          </div>

          <div className="absolute bottom-24 md:bottom-10 left-1/2 -translate-x-1/2 bg-[#0c1016]/86 border border-white/15 px-4 py-1.5 text-xs text-slate-200 whitespace-nowrap">
            {isMobile
              ? 'يمكنك التجول والنظر داخل الطائرة حتى الإقلاع'
              : 'استخدم WASD والماوس للتجول داخل مقصورة الطائرة حتى بدء الرحلة'}
          </div>
        </>
      )}

      {/* Top-center: Duel Team Score OR Transport Plane status */}
      {hud.matchMode === 'duel' && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center bg-[#0c1016]/90 border border-white/15 text-xs font-bold tabular-nums">
          <div className="px-3.5 py-1.5 text-sky-300">
            ألفا {hud.alphaScore}
          </div>
          <div className="px-2 py-1.5 text-slate-500 border-x border-white/10">ضد</div>
          <div className="px-3.5 py-1.5 text-red-300">
            {hud.bravoScore} برافو
          </div>
        </div>
      )}

      {hud.dropPhase === 'plane' && hud.alive && !isBrEnded && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2.5 bg-[#0c1016]/90 border border-amber-400/45 px-4 py-1.5 text-xs text-slate-100 whitespace-nowrap">
          <Plane className="w-4 h-4 text-amber-400" />
          <span className="font-bold">على متن طائرة الإنزال</span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-amber-300 font-semibold">{hud.currentZone}</span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-300">{hud.altitude} م</span>
        </div>
      )}

      {/* Top-left: Rolling tactical radar mini-map + zone / room / alive readout */}
      {!isBrEnded && hud.dropPhase !== 'staging' && (
        <div className="absolute top-4 left-4 space-y-1.5">
          <RadarMinimap
            localX={hud.radar.localX}
            localZ={hud.radar.localZ}
            localYaw={hud.radar.localYaw}
            localTeam={hud.localTeam}
            enemies={hud.radar.enemies}
            builds={hud.radar.builds}
            plane={hud.plane}
          />
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-100 bg-[#0c1016]/88 px-2.5 py-1 w-fit tabular-nums">
            <span className="font-semibold text-slate-100">{hud.currentZone}</span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className={hud.isRanked ? 'text-red-400 font-bold' : 'text-amber-300 font-semibold'}>
              {modeLabel}
            </span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            {hud.matchMode === 'battle_royale' ? (
              <span>
                {hud.aliveCount}/{hud.totalCombatants} متبقي
              </span>
            ) : hud.mode === 'multiplayer' && hud.roomCode ? (
              <span>
                {hud.playerCount}/{hud.maxPlayers}
              </span>
            ) : (
              <span className="text-slate-300">{Math.max(0, hud.totalCombatants - 1)} بوت</span>
            )}
            {hud.mode === 'multiplayer' && hud.roomCode && (
              <>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="font-mono font-semibold tracking-wider text-amber-400">{hud.roomCode}</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Top-right: Mobile utility bar + FPS/ping/chunk counter + kill feed + live plane Drop Map */}
      {!isBrEnded && (
        <div className="absolute top-3 right-3 md:top-4 md:right-4 z-20 flex flex-col items-start gap-2">
          {isMobile && hud.alive && !showPauseOverlay && (
            <div className="flex items-center gap-1.5 pointer-events-auto touch-none">
              <button
                type="button"
                aria-label="إظهار أو إخفاء خريطة الجزيرة"
                onClick={() => {
                  setShowBoard(false);
                  setShowFullMap((v) => !v);
                }}
                className={`w-9 h-9 flex items-center justify-center border ${
                  showFullMap
                    ? 'bg-amber-500 text-slate-950 border-amber-200'
                    : 'bg-[#0c1016]/86 text-slate-100 border-white/20 active:bg-white/20'
                }`}
              >
                <MapIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="لوحة النتائج"
                onClick={() => {
                  setShowFullMap(false);
                  setShowBoard((v) => !v);
                }}
                className={`w-9 h-9 flex items-center justify-center border ${
                  showBoard
                    ? 'bg-amber-500 text-slate-950 border-amber-200'
                    : 'bg-[#0c1016]/86 text-slate-100 border-white/20 active:bg-white/20'
                }`}
              >
                <Trophy className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="إيقاف مؤقت"
                onClick={mobileActions.onOpenPause}
                className="w-9 h-9 flex items-center justify-center bg-[#0c1016]/86 text-slate-100 border border-white/20 active:bg-white/20"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          )}

          {showPerf && (
            <div dir="ltr" className="flex items-center gap-2 bg-[#0c1016]/82 px-2.5 py-1 text-[11px] font-mono tabular-nums text-slate-200">
              <span>{hud.fps} FPS</span>
              {hud.pingMs !== null && (
                <>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span>{hud.pingMs} ms</span>
                </>
              )}
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="text-slate-300">
                {hud.activeChunks}/{hud.totalChunks} قطع
              </span>
            </div>
          )}

          {hud.dropPhase === 'plane' && hud.alive && (
            <DropZoneMap
              size={isMobile ? 168 : 236}
              localX={hud.radar.localX}
              localZ={hud.radar.localZ}
              localYaw={hud.radar.localYaw}
              localTeam={hud.localTeam}
              inPlane
              plane={hud.plane}
              enemies={hud.radar.enemies}
            />
          )}

          {hud.killFeed.map((entry) => (
            <div
              key={entry.id}
              className="flex items-center gap-2 bg-[#0c1016]/86 border border-white/10 px-3 py-1 text-xs"
            >
              <span className="font-bold text-slate-100">{entry.killerName}</span>
              <span className={entry.headshot ? 'text-amber-400 font-semibold inline-flex items-center gap-1' : 'text-slate-400'}>
                {entry.headshot && <Crosshair className="w-3 h-3" />}
                {entry.weaponName ? `[${entry.weaponName}]` : entry.headshot ? 'رأس' : 'أقصى'}
              </span>
              <span className="font-semibold text-red-300">{entry.victimName}</span>
            </div>
          ))}
        </div>
      )}

      {/* Center: Dynamic crosshair, hitmarker, reload/heal meters & ground loot interact prompt */}
      {hud.alive && hud.dropPhase === 'ground' && !isBrEnded && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          {!hud.ads && !hud.scoped && (
            <div className="relative">
              {!hud.isMelee && (
                <>
                  <div
                    className="absolute w-0.5 h-2.5 bg-white left-1/2 -translate-x-1/2"
                    style={{ bottom: `${gap}px`, boxShadow: '0 0 2px #000' }}
                  />
                  <div
                    className="absolute w-0.5 h-2.5 bg-white left-1/2 -translate-x-1/2"
                    style={{ top: `${gap}px`, boxShadow: '0 0 2px #000' }}
                  />
                  <div
                    className="absolute h-0.5 w-2.5 bg-white top-1/2 -translate-y-1/2"
                    style={{ right: `${gap}px`, boxShadow: '0 0 2px #000' }}
                  />
                  <div
                    className="absolute h-0.5 w-2.5 bg-white top-1/2 -translate-y-1/2"
                    style={{ left: `${gap}px`, boxShadow: '0 0 2px #000' }}
                  />
                </>
              )}
              <div className="w-1 h-1 bg-amber-400 -translate-x-1/2 -translate-y-1/2 absolute left-0 top-0" />
            </div>
          )}

          {hud.hitmarker !== 'none' && (
            <div className="absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 w-6 h-6">
              {[45, 135, 225, 315].map((deg) => (
                <div
                  key={deg}
                  className={`absolute left-1/2 top-1/2 w-2.5 h-0.5 origin-left ${
                    hud.hitmarker === 'kill'
                      ? 'bg-red-500'
                      : hud.hitmarker === 'head'
                        ? 'bg-amber-400'
                        : 'bg-white'
                  }`}
                  style={{ transform: `rotate(${deg}deg) translateX(4px)` }}
                />
              ))}
            </div>
          )}

          {hud.reloading && (
            <div className="absolute left-1/2 top-9 -translate-x-1/2 w-32 space-y-1">
              <div className="text-[11px] font-bold text-center text-amber-300">جارٍ التلقيم</div>
              <div className="h-1 w-full bg-black/70 overflow-hidden">
                <div className="h-full bg-amber-400" style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }} />
              </div>
            </div>
          )}

          {hud.healing && (
            <div className="absolute left-1/2 top-10 -translate-x-1/2 w-44 bg-[#0c1016]/90 border border-emerald-400/45 px-3 py-2 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Heart className="w-3 h-3" />
                  جارٍ العلاج
                </span>
                <span>{Math.round(hud.healProgress * 100)}%</span>
              </div>
              <div className="h-1.5 w-full bg-white/15 overflow-hidden">
                <div className="h-full bg-emerald-400" style={{ width: `${Math.round(hud.healProgress * 100)}%` }} />
              </div>
            </div>
          )}

          {!isMobile && hud.nearbyLoot && !hud.healing && (
            <div
              className="absolute left-1/2 top-14 -translate-x-1/2 flex items-center gap-2.5 bg-[#0c1016]/92 border border-white/15 px-3.5 py-2 whitespace-nowrap"
              style={{ borderRightWidth: '3px', borderRightColor: hud.nearbyLoot.rarityCss }}
            >
              <span className="px-1.5 py-0.5 text-[11px] font-mono font-bold bg-amber-500 text-slate-950">F</span>
              <div className="text-right leading-tight">
                <div className="text-xs font-bold text-white">{hud.nearbyLoot.title}</div>
                <div className="text-[10px] text-slate-300">{hud.nearbyLoot.subtitle}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Plane Jump / Parachute descent guidance */}
      {!isMobile && hud.alive && hud.dropPhase === 'plane' && !isBrEnded && (
        <div className="absolute bottom-14 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onJumpPlane}
            className="flex items-center gap-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm px-6 py-3 cursor-pointer transition-colors"
          >
            <span className="px-1.5 py-0.5 font-mono text-xs bg-slate-950 text-amber-400">T</span>
            اضغط T للقفز
          </button>
          <span className="text-xs text-slate-200 bg-[#0c1016]/82 px-3 py-1">
            حرّك الماوس لاستكشاف الجزيرة · ستهبط بدون سلاح — التقط الأسلحة والإسعافات بالأسفل
          </span>
        </div>
      )}

      {hud.alive && hud.dropPhase === 'parachuting' && !isBrEnded && (
        <div className={`absolute ${isMobile ? 'top-16' : 'bottom-14'} left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5`}>
          <div className="bg-[#0c1016]/90 border border-white/15 px-4 py-2 text-center space-y-1">
            <div className="font-display text-3xl font-extrabold text-white leading-none tabular-nums">
              {hud.altitude} م
            </div>
            <div className="text-[11px] text-amber-300 font-semibold">
              {hud.chuteDeployed
                ? isMobile
                  ? 'المظلة مفتوحة · وجّه بالعصا'
                  : 'المظلة مفتوحة · وجّه عبر WASD'
                : isMobile
                  ? 'سقوط حر · ادفع العصا للغوص · اضغط افتح المظلة'
                  : 'سقوط حر · WASD للغوص/التحليق · T أو Space لفتح المظلة'}
            </div>
          </div>
        </div>
      )}

      {/* Transient equip / medkit / takeoff pickup notice */}
      {hud.pickupNotice && hud.alive && (hud.dropPhase === 'ground' || hud.dropPhase === 'plane') && !isBrEnded && (
        <div className="absolute bottom-28 left-1/2 -translate-x-1/2 bg-[#0c1016]/92 border border-amber-400/35 px-4 py-1.5 text-xs font-bold text-amber-300 whitespace-nowrap">
          {hud.pickupNotice}
        </div>
      )}

      {/* Bottom-left: Medkits + Slide status + Health */}
      {hud.alive && !isBrEnded && hud.dropPhase !== 'staging' && (
        <div className={`absolute ${isMobile ? 'bottom-3 left-4 space-y-1' : 'bottom-5 left-5 space-y-1.5'}`}>
          {!isMobile && hud.dropPhase === 'ground' && (hud.sliding || hud.slideCooldownRatio > 0) && (
            <div className="bg-[#0c1016]/84 border border-white/12 px-3 py-1 w-[188px]">
              <div className="flex items-center justify-between text-[11px] text-slate-300">
                <span>{hud.sliding ? 'انزلاق' : 'تهدئة الانزلاق'}</span>
                <span className="font-mono">C</span>
              </div>
              <div className="mt-1 h-1 w-full bg-white/12 overflow-hidden">
                <div
                  className="h-full bg-sky-400"
                  style={{ width: `${hud.sliding ? 100 : Math.round((1 - hud.slideCooldownRatio) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {!isMobile && (
            <div
              className={`flex items-center justify-between px-3.5 py-1.5 w-[188px] text-xs border tabular-nums ${
                canHealNow
                  ? 'bg-emerald-950/90 border-emerald-400/55 text-emerald-200'
                  : 'bg-[#0c1016]/86 border-white/12 text-slate-300'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Heart className={`w-3.5 h-3.5 ${hud.medkits > 0 ? 'text-emerald-400' : 'text-slate-500'}`} />
                إسعاف [H]
              </span>
              <span className="font-mono font-semibold text-white">
                {hud.medkits}/{hud.maxMedkits}
              </span>
            </div>
          )}

          <div className={`bg-[#0c1016]/86 border border-white/12 ${isMobile ? 'px-3 py-1.5 min-w-[144px]' : 'px-4 py-2.5 min-w-[188px]'}`}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-xs font-semibold text-slate-400">
                الصحة {lowHp ? '· منخفضة' : ''}
              </span>
              <span
                className={`font-display text-3xl md:text-4xl font-extrabold leading-none tabular-nums ${
                  lowHp ? 'text-red-400' : 'text-white'
                }`}
              >
                {Math.max(0, hud.hp)}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full bg-white/12 overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${lowHp ? 'bg-red-500' : 'bg-amber-500'}`}
                style={{ width: `${Math.max(0, Math.min(100, hud.hp))}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Bottom-center: Active quick-build selector bar OR discreet controls hint (PC only) */}
      {!isMobile && hud.alive && hud.dropPhase === 'ground' && !isBrEnded && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
          {hud.buildMode && (
            <div className="flex items-center gap-1.5 bg-[#0c1016]/94 border border-sky-400/50 p-1.5">
              {BUILD_PIECES.map(({ kind, key }) => {
                const spec = BUILD_PIECE_SPECS[kind];
                const active = hud.buildPiece === kind;
                const affordable = hud.buildMaterials >= spec.cost;
                return (
                  <div
                    key={kind}
                    className={`px-3 py-1.5 text-xs border whitespace-nowrap tabular-nums ${
                      active
                        ? 'bg-sky-400 text-slate-950 border-sky-300 font-bold'
                        : affordable
                          ? 'bg-white/5 text-slate-200 border-white/10'
                          : 'bg-white/3 text-slate-500 border-white/5'
                    }`}
                  >
                    <span className="font-mono ml-1.5 opacity-75">{key}</span>
                    {spec.label}
                    <span className="font-mono mr-1.5 opacity-75">{spec.cost}</span>
                  </div>
                );
              })}
              <span className="px-2 text-[11px] text-slate-300 whitespace-nowrap">
                عجلة / 1-3 قطعة · R تدوير · يسار وضع · Q خروج
              </span>
            </div>
          )}
          <div className="hidden lg:block text-[11px] text-slate-200/82 bg-[#0c1016]/76 px-3 py-1 whitespace-nowrap">
            WASD حركة · C انزلاق · F التقاط · H إسعاف · E/Q {hud.buildMode ? 'خروج البناء' : 'بناء'} · R تلقيم · M خريطة · Tab النتائج · F3 الأداء
          </div>
        </div>
      )}

      {/* Bottom-right: Build mats + 3-slot weapon bar (tappable on mobile) + Active weapon ammo */}
      {hud.alive && !isBrEnded && hud.dropPhase !== 'staging' && (
        <div className={`absolute ${isMobile ? 'bottom-3 right-4 z-20 flex flex-row-reverse items-end gap-2' : 'bottom-5 right-5 flex flex-col items-start gap-1.5'}`}>
          {!isMobile && (
            <div className="bg-[#0c1016]/86 border border-white/12 px-3.5 py-1 text-xs flex items-center gap-2 tabular-nums">
              <span className={hud.buildMode ? 'text-sky-300 font-bold' : 'text-slate-400'}>
                مواد البناء [E/Q]
              </span>
              <span className="font-mono font-semibold text-white">{hud.buildMaterials}</span>
              <span className="text-slate-500 font-mono">/ {hud.maxBuildMaterials}</span>
            </div>
          )}

          <div className={`flex items-center gap-1 ${isMobile ? 'pointer-events-auto touch-none' : ''}`}>
            {hud.slots.map((slot) => {
              const active = hud.activeSlot === slot.index && !hud.buildMode;
              const slotClass = `px-2.5 py-1.5 text-[11px] border whitespace-nowrap ${
                active
                  ? 'bg-[#17202c]/95 border-white/45 text-white font-bold'
                  : slot.id
                    ? 'bg-[#0c1016]/84 border-white/12 text-slate-300'
                    : 'bg-[#0c1016]/62 border-white/8 text-slate-500'
              }`;
              return isMobile ? (
                <button
                  key={slot.index}
                  type="button"
                  disabled={!slot.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (slot.id) mobileActions.onSelectWeaponSlot(slot.index);
                  }}
                  className={slotClass}
                  style={{
                    borderBottomWidth: '2px',
                    borderBottomColor: slot.id ? slot.rarityCss : 'transparent',
                  }}
                >
                  {slot.shortName}
                </button>
              ) : (
                <div
                  key={slot.index}
                  className={slotClass}
                  style={{
                    borderBottomWidth: '2px',
                    borderBottomColor: slot.id ? slot.rarityCss : 'transparent',
                  }}
                >
                  <span className="font-mono text-[10px] ml-1 opacity-70">{slot.index + 1}</span>
                  {slot.shortName}
                </div>
              );
            })}
          </div>

          <div
            className={`bg-[#0c1016]/88 border border-white/12 ${isMobile ? 'px-3 py-1.5 min-w-[118px]' : 'px-4 py-2.5 min-w-[196px]'} text-right`}
            style={{ borderRightWidth: '3px', borderRightColor: hud.buildMode ? '#38bdf8' : hud.weaponRarityCss }}
          >
            <div className="text-xs font-semibold text-slate-300">
              {hud.buildMode
                ? hud.buildValid
                  ? 'جاهز للبناء · اضغط للوضع'
                  : 'المكان محجوب أو المواد غير كافية'
                : hud.reloading
                  ? 'جارٍ التلقيم...'
                  : lowAmmo
                    ? 'اضغط R للتلقيم'
                    : hud.weaponName}
            </div>
            <div dir="ltr" className="flex items-baseline justify-end gap-1.5 mt-0.5 tabular-nums">
              {hud.isMelee ? (
                <span className="font-display text-xl font-extrabold leading-none text-slate-200">
                  سلاح أبيض
                </span>
              ) : (
                <>
                  <span
                    className={`font-display text-3xl md:text-4xl font-extrabold leading-none ${
                      lowAmmo ? 'text-red-400' : 'text-white'
                    }`}
                  >
                    {hud.ammo}
                  </span>
                  <span className="font-mono text-sm text-slate-400">/ {hud.reserveAmmo}</span>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Expandable Full Island Map (Press M / Tap Map) */}
      {showFullMap && !showBoard && !showPauseOverlay && (
        <div
          onClick={() => isMobile && setShowFullMap(false)}
          className={`absolute inset-0 z-25 flex flex-col items-center justify-center gap-2 bg-black/50 p-4 ${isMobile ? 'pointer-events-auto' : ''}`}
        >
          <DropZoneMap
            size={isMobile ? 290 : 344}
            localX={hud.radar.localX}
            localZ={hud.radar.localZ}
            localYaw={hud.radar.localYaw}
            localTeam={hud.localTeam}
            inPlane={hud.dropPhase === 'plane'}
            plane={hud.plane}
            enemies={hud.radar.enemies}
          />
          {isMobile && <span className="text-xs text-slate-200 bg-[#0c1016]/85 px-3 py-1">اضغط في أي مكان لإغلاق الخريطة</span>}
        </div>
      )}

      {/* Live Scoreboard (Hold Tab / Tap Trophy) */}
      {showBoard && (
        <div
          onClick={() => isMobile && setShowBoard(false)}
          className={`absolute inset-0 z-25 flex items-center justify-center bg-black/55 p-4 ${isMobile ? 'pointer-events-auto' : ''}`}
        >
          <div className="w-full max-w-xl bg-[#0c1016]/96 border border-white/15 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <h2 className="font-display text-2xl font-bold text-white leading-none">
                {hud.isRanked ? 'وضع تصنيف الباتل رويال' : MATCH_MODE_META[hud.matchMode].label}
              </h2>
              <span className="text-xs text-slate-400 tabular-nums">
                {hud.roomCode ? `غرفة ${hud.roomCode}` : 'فردي ضد البوتات'} · {hud.scoreboard.length} مقاتلاً
              </span>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              <table className="w-full text-right text-xs">
                <thead className="text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2.5 px-5 font-semibold w-12">#</th>
                    <th className="py-2.5 px-3 font-semibold">اللاعب</th>
                    {hud.matchMode === 'duel' && <th className="py-2.5 px-3 font-semibold w-20">الفريق</th>}
                    <th className="py-2.5 px-3 font-semibold text-left w-16">القتل</th>
                    <th className="py-2.5 px-3 font-semibold text-left w-16">الموت</th>
                    <th className="py-2.5 px-5 font-semibold text-left w-20">
                      {hud.matchMode === 'battle_royale' ? 'الحالة' : 'النسبة'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6 tabular-nums">
                  {hud.scoreboard.map((row, idx) => {
                    const kd = row.deaths === 0 ? row.kills.toFixed(1) : (row.kills / row.deaths).toFixed(2);
                    return (
                      <tr
                        key={row.id}
                        className={row.isLocal ? 'bg-amber-500/16 text-white font-bold' : 'text-slate-200'}
                      >
                        <td className="py-2 px-5 font-mono text-slate-400">{idx + 1}</td>
                        <td className="py-2 px-3 truncate max-w-[200px]">
                          {row.name}
                          {row.isLocal ? ' (أنت)' : ''}
                        </td>
                        {hud.matchMode === 'duel' && (
                          <td className={`py-2 px-3 font-bold ${row.team === 1 ? 'text-sky-300' : 'text-red-300'}`}>
                            {row.team === 1 ? 'ألفا' : 'برافو'}
                          </td>
                        )}
                        <td className="py-2 px-3 font-mono text-left">{row.kills}</td>
                        <td className="py-2 px-3 font-mono text-left text-slate-400">{row.deaths}</td>
                        <td className="py-2 px-5 font-semibold text-left text-amber-300">
                          {hud.matchMode === 'battle_royale' ? (row.alive ? 'حي' : 'أُقصي') : kd}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Battle Royale "النصر! (Booyah)" Victory Dance overlay — top & bottom framed so dancing 3D avatar shines in center */}
      {isBrEnded && (
        <div className="absolute inset-0 z-25 flex flex-col items-center justify-between py-8 px-4 pointer-events-none">
          <div className="bg-[#0c1016]/88 border-2 border-amber-400 px-8 py-4 text-center space-y-1 shadow-[0_12px_40px_rgba(245,158,11,0.35)]">
            <div className="inline-flex items-center justify-center gap-2 text-amber-400 text-xs font-bold tabular-nums">
              <Trophy className="w-4 h-4" />
              <span>
                {isLocalWinner
                  ? `المركز #1 / ${hud.totalCombatants}`
                  : `الفائز بالجولة · #1 / ${hud.totalCombatants}`}
              </span>
            </div>
            <h2 className="font-display text-4xl md:text-5xl font-black text-amber-300 tracking-tight leading-tight">
              النصر! (Booyah)
            </h2>
            <p className="text-sm font-bold text-white">
              {isLocalWinner ? 'أنت آخر ناجٍ في منطقة الطليعة!' : `الفائز: ${hud.brWinnerName}`}
            </p>
            {!isLocalWinner && hud.brPlacement !== null && (
              <p className="text-xs text-slate-300 tabular-nums">
                ترتيبك: #{hud.brPlacement} / {hud.totalCombatants}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pointer-events-auto">
            {hud.isHost && (
              <button
                type="button"
                onClick={onRestartMatch}
                className="inline-flex items-center justify-center gap-2 py-3 px-6 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                {hud.isRanked ? 'جولة تصنيف جديدة' : 'قفزة جديدة'}
              </button>
            )}
            <button
              type="button"
              onClick={onLeaveMatch}
              className="inline-flex items-center justify-center gap-2 py-3 px-6 text-sm font-bold text-white bg-[#0c1016]/92 hover:bg-[#1a2230] border border-white/25 cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4" />
              العودة للقائمة الرئيسية
            </button>
          </div>
        </div>
      )}

      {/* Active Chained Killer Spectate HUD (Battle Royale) */}
      {!hud.alive && !isBrEnded && hud.matchMode === 'battle_royale' && spectateMinimized && (
        <>
          {hud.spectateNotice && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-25 bg-[#0c1016]/94 border border-amber-400/70 px-5 py-2 text-xs font-bold text-amber-300 whitespace-nowrap shadow-[0_6px_24px_rgba(0,0,0,0.5)]">
              {hud.spectateNotice}
            </div>
          )}

          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-25 w-[min(460px,94vw)] bg-[#0c1016]/94 border border-white/20 p-4 space-y-3 pointer-events-auto">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-red-600 text-white shrink-0">
                  <Eye className="w-3 h-3" />
                  مشاهدة
                </span>
                <span className="font-display text-xl font-extrabold text-white truncate">
                  {hud.spectatingInfo?.name ?? hud.spectatingName ?? 'مقاتل'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold bg-amber-500/18 border border-amber-400/40 text-amber-300">
                  <Crosshair className="w-3 h-3" />
                  {hud.spectatingInfo?.kills ?? 0} قتل
                </span>
                {hud.brPlacement !== null && (
                  <span className="text-[11px] font-mono text-slate-400">
                    #{hud.brPlacement}/{hud.totalCombatants}
                  </span>
                )}
              </div>
            </div>

            {hud.spectatingInfo && (
              <div className="space-y-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="inline-flex items-center gap-1 text-slate-300 font-semibold">
                      <Heart className={`w-3 h-3 ${hud.spectatingInfo.hp <= 34 ? 'text-red-400' : 'text-emerald-400'}`} />
                      الصحة
                    </span>
                    <span className={`font-mono font-bold ${hud.spectatingInfo.hp <= 34 ? 'text-red-400' : 'text-white'}`}>
                      {hud.spectatingInfo.hp} / {hud.spectatingInfo.maxHp}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-white/12 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        hud.spectatingInfo.hp <= 34 ? 'bg-red-500' : 'bg-emerald-400'
                      }`}
                      style={{
                        width: `${Math.max(0, Math.min(100, (hud.spectatingInfo.hp / hud.spectatingInfo.maxHp) * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                <div
                  className="flex items-center justify-between bg-white/5 border border-white/10 px-3 py-1.5 text-xs"
                  style={{ borderRightWidth: '3px', borderRightColor: hud.spectatingInfo.weaponRarityCss }}
                >
                  <span className="text-slate-400">السلاح الحالي</span>
                  <span className="font-bold text-white">{hud.spectatingInfo.weaponName}</span>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={onLeaveMatch}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-bold text-white bg-red-600 hover:bg-red-500 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                العودة للقائمة الرئيسية
              </button>
              <button
                type="button"
                onClick={onSpectateNext}
                className="px-3 py-2 text-xs font-semibold text-slate-200 bg-white/8 hover:bg-white/15 border border-white/15 transition-colors cursor-pointer whitespace-nowrap"
              >
                لاعب آخر
              </button>
            </div>
          </div>
        </>
      )}

      {/* Elimination Modal (Battle Royale strict permadeath) OR Timed Respawn (Arena / Duel) */}
      {!hud.alive && !isBrEnded && (hud.matchMode !== 'battle_royale' || !spectateMinimized) && (
        <div className="absolute inset-0 z-25 flex items-center justify-center bg-black/58 pointer-events-auto p-4">
          <div className="bg-[#0c1016]/96 border border-white/15 px-8 py-6 text-center space-y-3.5 max-w-sm w-full">
            {hud.matchMode === 'battle_royale' && hud.brPlacement !== null && (
              <div className="text-xs font-bold text-amber-400 tabular-nums">
                {hud.isRanked ? 'تصنيف الباتل رويال · ' : ''}الترتيب #{hud.brPlacement} / {hud.totalCombatants}
              </div>
            )}
            <div className="text-xs font-bold text-red-400">
              {hud.killedByHeadshot ? 'تم إقصاؤك · إصابة في الرأس' : 'تم إقصاؤك بواسطة'}
            </div>
            <div className="font-display text-3xl font-extrabold text-white">
              {hud.killedBy ?? 'خصم'}
            </div>
            {hud.matchMode === 'battle_royale' ? (
              <div className="space-y-2.5 pt-2">
                <p className="text-[11px] text-slate-400">
                  لا توجد إعادة إحياء في هذا الوضع (حياة واحدة فقط). المتبقي: {hud.aliveCount}
                </p>
                {hud.aliveCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onSpectateKiller();
                      setSpectateMinimized(true);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 transition-colors cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    مشاهدة اللاعب
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLeaveMatch}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-bold text-white bg-white/10 hover:bg-white/18 border border-white/15 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  العودة للقائمة الرئيسية
                </button>
              </div>
            ) : (
              <div className="text-xs font-bold tabular-nums text-slate-300 pt-1">
                إعادة الظهور خلال {Math.max(0.1, hud.respawnRemaining).toFixed(1)} ثانية
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pause / Click-to-Resume overlay */}
      {showPauseOverlay && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/48 pointer-events-auto p-4 overflow-y-auto">
          <div className="w-full max-w-sm bg-[#0c1016]/96 border border-white/15 p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="font-display text-3xl font-extrabold text-white leading-none">الإيقاف المؤقت</h2>
              <p className="text-xs text-slate-400">
                {hud.isRanked ? 'وضع تصنيف الباتل رويال' : MATCH_MODE_META[hud.matchMode].label} ·{' '}
                {isMobile ? 'اضغط استئناف للعودة إلى القتال.' : 'اضغط استئناف لقفل الماوس ومتابعة اللعب.'}
              </p>
            </div>

            {hud.mode === 'multiplayer' && hud.roomCode && (
              <div className="flex items-center justify-between bg-[#141a24] border border-white/10 px-3.5 py-2.5">
                <div>
                  <div className="text-[11px] text-slate-400">رمز الغرفة</div>
                  <div className="font-mono text-base font-semibold tracking-widest text-amber-400">
                    {hud.roomCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={copyRoomLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-white/8 hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-amber-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'تم النسخ' : 'نسخ الرابط'}
                </button>
              </div>
            )}

            {hud.matchMode !== 'battle_royale' && (
              <WeaponSelect
                label="تبديل السلاح الأساسي (20 سلاحاً)"
                value={hud.preferredPrimary}
                onChange={onPrimaryWeaponChange}
              />
            )}

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">{isMobile ? 'حساسية التصويب باللمس' : 'حساسية الماوس'}</span>
                <span className="font-mono tabular-nums text-amber-400">
                  {(sensitivity * 1000).toFixed(1)}
                </span>
              </div>
              <input
                type="range"
                min={0.0008}
                max={0.0048}
                step={0.0001}
                value={sensitivity}
                onChange={(e) => onSensitivityChange(Number(e.target.value))}
                className="w-full"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
              <span>إظهار FPS والبنج وعدد القطع (F3)</span>
              <input
                type="checkbox"
                checked={showPerf}
                onChange={onTogglePerf}
                className="accent-amber-500 w-4 h-4 cursor-pointer"
              />
            </label>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={onResume}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4" />
                استئناف المباراة
              </button>
              {hud.matchMode === 'duel' && (
                <button
                  type="button"
                  onClick={onSwitchTeam}
                  className="inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-semibold text-sky-200 bg-sky-950/50 hover:bg-sky-900/60 border border-sky-400/30 cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  تبديل الفريق (الحالي: {hud.localTeam === 1 ? 'ألفا' : 'برافو'})
                </button>
              )}
              {hud.isHost && (
                <button
                  type="button"
                  onClick={onRestartMatch}
                  className="inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-semibold text-amber-200 bg-white/6 hover:bg-white/12 border border-white/10 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {hud.isRanked ? 'بدء جولة تصنيف جديدة' : hud.matchMode === 'battle_royale' ? 'قفزة جديدة' : 'إعادة المباراة'}
                </button>
              )}
              <button
                type="button"
                onClick={onSwitchDevice}
                className="inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-semibold text-slate-100 bg-white/6 hover:bg-white/12 border border-white/10 transition-colors cursor-pointer"
              >
                {isMobile ? <Monitor className="w-4 h-4 text-amber-400" /> : <Smartphone className="w-4 h-4 text-amber-400" />}
                {isMobile ? 'تبديل التحكم إلى كمبيوتر' : 'تبديل التحكم إلى هاتف'}
              </button>
              <button
                type="button"
                onClick={onOpenStudio}
                className="inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-semibold text-white bg-white/6 hover:bg-white/12 border border-white/10 transition-colors cursor-pointer"
              >
                <UserCog className="w-4 h-4" />
                تخصيص الشخصية
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-slate-200 bg-white/6 hover:bg-white/12 border border-white/10 transition-colors cursor-pointer"
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {muted ? 'تشغيل الصوت' : 'كتم الصوت'}
                </button>
                <button
                  type="button"
                  onClick={onLeaveMatch}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-red-300 bg-red-950/50 hover:bg-red-900/60 border border-red-500/25 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  مغادرة
                </button>
              </div>
            </div>

            {hud.connectionError && (
              <p role="alert" className="text-xs text-red-300 bg-red-950/80 border border-red-500/35 px-3 py-2">
                {hud.connectionError}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
