import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronsDown,
  Crosshair,
  Hammer,
  Heart,
  Package,
  Plane,
  RotateCw,
  X,
} from 'lucide-react';
import { BUILD_PIECE_SPECS, type BuildPieceKind } from '../shared/types';
import type { HudSnapshot } from '../game/fpsEngine';

export interface MobileControlActions {
  onMove: (right: number, forward: number, sprint: boolean) => void;
  onLook: (dx: number, dy: number) => void;
  onFireChange: (active: boolean) => void;
  onToggleAds: () => void;
  onJump: () => void;
  onSlide: () => void;
  onReload: () => void;
  onBuildToggle: () => void;
  onExitBuild: () => void;
  onSelectBuildPiece: (kind: BuildPieceKind) => void;
  onSelectWeaponSlot: (slot: 0 | 1 | 2) => void;
  onLoot: () => void;
  onHeal: () => void;
  onJumpPlane: () => void;
  onOpenPause: () => void;
}

interface MobileControlsProps {
  hud: HudSnapshot;
  actions: MobileControlActions;
}

const STICK_RADIUS = 50;
const SPRINT_THRESHOLD = 0.72;
const BUILD_PIECES: BuildPieceKind[] = ['wall', 'ramp', 'barrier'];

export function MobileControls({ hud, actions }: MobileControlsProps) {
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean; sprinting: boolean }>({
    x: 0,
    y: 0,
    active: false,
    sprinting: false,
  });
  const [firingPressed, setFiringPressed] = useState(false);

  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const stickOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const firePointerId = useRef<number | null>(null);
  const fireLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    return () => {
      actions.onMove(0, 0, false);
      actions.onFireChange(false);
    };
  }, [actions]);

  const updateStick = (clientX: number, clientY: number) => {
    const rawX = clientX - stickOrigin.current.x;
    const rawY = clientY - stickOrigin.current.y;
    const dist = Math.hypot(rawX, rawY);
    const clamped = Math.min(dist, STICK_RADIUS);
    const angle = dist > 0.001 ? Math.atan2(rawY, rawX) : 0;
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    const right = kx / STICK_RADIUS;
    const forward = -ky / STICK_RADIUS;
    const sprinting = forward >= SPRINT_THRESHOLD;
    setKnob({ x: kx, y: ky, active: true, sprinting });
    actions.onMove(right, forward, sprinting);
  };

  const resetStick = () => {
    stickPointerId.current = null;
    setKnob({ x: 0, y: 0, active: false, sprinting: false });
    actions.onMove(0, 0, false);
  };

  const canHealNow = hud.dropPhase === 'ground' && hud.medkits > 0 && hud.hp < 100 && !hud.healing;

  return (
    <div dir="ltr" className="fixed inset-0 z-15 pointer-events-none select-none touch-none">
      {/* Independent full right touch-drag surface for smooth camera look */}
      <div
        aria-label="منطقة التصويب باللمس"
        className="absolute inset-y-0 right-0 w-[62%] pointer-events-auto touch-none"
        onPointerDown={(e) => {
          if (lookPointerId.current !== null) return;
          lookPointerId.current = e.pointerId;
          lookLast.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (lookPointerId.current !== e.pointerId) return;
          const dx = e.clientX - lookLast.current.x;
          const dy = e.clientY - lookLast.current.y;
          lookLast.current = { x: e.clientX, y: e.clientY };
          actions.onLook(dx, dy);
        }}
        onPointerUp={(e) => {
          if (lookPointerId.current !== e.pointerId) return;
          lookPointerId.current = null;
        }}
        onPointerCancel={(e) => {
          if (lookPointerId.current !== e.pointerId) return;
          lookPointerId.current = null;
        }}
        onLostPointerCapture={() => {
          lookPointerId.current = null;
        }}
      />

      {/* Left-hand virtual movement thumbstick (with upward sprint zone) */}
      <div
        ref={stickRef}
        aria-label="عصا الحركة"
        className="absolute bottom-24 left-6 w-36 h-36 flex items-center justify-center pointer-events-auto touch-none"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (stickPointerId.current !== null) return;
          const rect = e.currentTarget.getBoundingClientRect();
          stickPointerId.current = e.pointerId;
          stickOrigin.current = {
            x: rect.left + rect.width * 0.5,
            y: rect.top + rect.height * 0.5,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (stickPointerId.current !== e.pointerId) return;
          e.stopPropagation();
          updateStick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (stickPointerId.current !== e.pointerId) return;
          e.stopPropagation();
          resetStick();
        }}
        onPointerCancel={(e) => {
          if (stickPointerId.current !== e.pointerId) return;
          e.stopPropagation();
          resetStick();
        }}
        onLostPointerCapture={resetStick}
      >
        <div
          className={`relative w-32 h-32 rounded-full border-2 transition-colors ${
            knob.sprinting
              ? 'border-amber-400 bg-[#0c1016]/52'
              : knob.active
                ? 'border-white/45 bg-[#0c1016]/46'
                : 'border-white/25 bg-[#0c1016]/34'
          }`}
        >
          <span
            className={`absolute -top-6 left-1/2 -translate-x-1/2 text-[11px] font-bold ${
              knob.sprinting ? 'text-amber-400' : 'text-slate-200/80'
            }`}
          >
            ركض
          </span>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-2 h-2 rounded-full bg-white/30" />
          </div>
          <div
            className={`absolute left-1/2 top-1/2 w-13 h-13 -ml-[26px] -mt-[26px] rounded-full border-2 ${
              knob.sprinting
                ? 'bg-amber-400/90 border-amber-100'
                : 'bg-white/75 border-white'
            }`}
            style={{ transform: `translate3d(${knob.x}px, ${knob.y}px, 0)` }}
          />
        </div>
      </div>

      {/* Contextual Plane Jump button */}
      {hud.dropPhase === 'plane' && (
        <div className="absolute bottom-24 right-6 pointer-events-auto touch-none">
          <button
            type="button"
            dir="rtl"
            onPointerDown={(e) => {
              e.stopPropagation();
              actions.onJumpPlane();
            }}
            className="flex items-center gap-2.5 px-6 py-4 bg-amber-500 active:bg-amber-400 text-slate-950 font-display text-xl font-black border border-amber-200"
          >
            <Plane className="w-5 h-5" />
            اقفز (T)
          </button>
        </div>
      )}

      {/* Contextual Deploy Parachute button */}
      {hud.dropPhase === 'parachuting' && !hud.chuteDeployed && (
        <div className="absolute bottom-24 right-6 pointer-events-auto touch-none">
          <button
            type="button"
            dir="rtl"
            onPointerDown={(e) => {
              e.stopPropagation();
              actions.onJump();
            }}
            className="flex items-center gap-2 px-5 py-3.5 bg-amber-500 active:bg-amber-400 text-slate-950 font-display text-lg font-black border border-amber-200"
          >
            <ArrowUp className="w-5 h-5" />
            افتح المظلة
          </button>
        </div>
      )}

      {/* Grounded multi-touch combat & quick-build controls */}
      {hud.dropPhase === 'ground' && (
        <>
          {/* Contextual Loot / Interact prompt button */}
          {hud.nearbyLoot && !hud.healing && (
            <button
              type="button"
              dir="rtl"
              onPointerDown={(e) => {
                e.stopPropagation();
                actions.onLoot();
              }}
              className="absolute bottom-40 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-[#0c1016]/94 active:bg-amber-500/25 border border-amber-400/65 px-4 py-2.5 pointer-events-auto touch-none max-w-[250px]"
              style={{ borderRightWidth: '4px', borderRightColor: hud.nearbyLoot.rarityCss }}
            >
              <Package className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="text-right leading-tight min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  التقاط · {hud.nearbyLoot.title}
                </div>
                <div className="text-[10px] text-amber-300 truncate">{hud.nearbyLoot.subtitle}</div>
              </div>
            </button>
          )}

          {/* Quick-build piece selector strip when Build Mode is active */}
          {hud.buildMode && (
            <div dir="rtl" className="absolute bottom-24 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-[#0c1016]/92 border border-sky-400/55 p-1.5 pointer-events-auto touch-none">
              {BUILD_PIECES.map((kind) => {
                const spec = BUILD_PIECE_SPECS[kind];
                const active = hud.buildPiece === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      actions.onSelectBuildPiece(kind);
                    }}
                    className={`px-3 py-2 text-xs font-bold border whitespace-nowrap tabular-nums ${
                      active
                        ? 'bg-sky-400 text-slate-950 border-sky-200'
                        : 'bg-white/8 text-slate-100 border-white/15 active:bg-white/20'
                    }`}
                  >
                    {spec.label} · {spec.cost}
                  </button>
                );
              })}
            </div>
          )}

          {/* Secondary left-side heal button positioned cleanly above the thumbstick */}
          <button
            type="button"
            dir="rtl"
            aria-label="استخدام حقيبة إسعاف"
            disabled={!canHealNow}
            onPointerDown={(e) => {
              e.stopPropagation();
              actions.onHeal();
            }}
            className={`absolute bottom-62 left-7 flex items-center gap-1.5 px-3.5 py-2 border text-xs font-bold pointer-events-auto touch-none tabular-nums ${
              canHealNow
                ? 'bg-emerald-600/90 active:bg-emerald-500 border-emerald-200 text-white'
                : 'bg-[#0c1016]/70 border-white/15 text-slate-400 opacity-75'
            }`}
          >
            <Heart className="w-3.5 h-3.5" />
            <span>علاج</span>
            <span className="font-mono">{hud.medkits}</span>
          </button>

          {/* Right-hand ergonomic action cluster */}
          <div className="absolute bottom-24 right-5 flex flex-col items-end gap-2.5 pointer-events-none">
            <div className="flex items-center gap-2 pointer-events-auto">
              {hud.buildMode ? (
                <button
                  type="button"
                  aria-label="خروج من وضع البناء"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    actions.onExitBuild();
                  }}
                  className="h-12 px-3 flex items-center justify-center gap-1 bg-red-600/90 active:bg-red-500 border border-red-200/80 text-white text-[11px] font-bold touch-none"
                >
                  <X className="w-4 h-4" />
                  خروج
                </button>
              ) : (
                <button
                  type="button"
                  aria-label="وضع البناء"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    actions.onBuildToggle();
                  }}
                  className="w-12 h-12 flex flex-col items-center justify-center bg-[#0c1016]/82 active:bg-sky-500/40 border border-sky-400/45 text-sky-200 text-[10px] font-bold touch-none"
                >
                  <Hammer className="w-4 h-4" />
                  بناء
                </button>
              )}

              <button
                type="button"
                aria-label={hud.buildMode ? 'تدوير القطعة' : 'إعادة تلقيم'}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  actions.onReload();
                }}
                className="w-12 h-12 flex flex-col items-center justify-center bg-[#0c1016]/82 active:bg-white/20 border border-white/25 text-slate-100 text-[10px] font-bold touch-none"
              >
                <RotateCw className="w-4 h-4" />
                {hud.buildMode ? 'تدوير' : 'تلقيم'}
              </button>

              <button
                type="button"
                aria-label="قفز"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  actions.onJump();
                }}
                className="w-13 h-13 flex flex-col items-center justify-center bg-[#0c1016]/84 active:bg-white/25 border border-white/30 text-white text-[10px] font-bold touch-none"
              >
                <ArrowUp className="w-4.5 h-4.5" />
                قفز
              </button>
            </div>

            <div className="flex items-end gap-2.5 pointer-events-auto">
              <button
                type="button"
                aria-label="انزلاق"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  actions.onSlide();
                }}
                className={`w-13 h-13 flex flex-col items-center justify-center border text-[10px] font-bold touch-none ${
                  hud.sliding
                    ? 'bg-sky-400 border-sky-100 text-slate-950'
                    : 'bg-[#0c1016]/84 active:bg-sky-400/35 border-white/25 text-slate-100'
                }`}
              >
                <ChevronsDown className="w-4.5 h-4.5" />
                انزلاق
              </button>

              {!hud.buildMode && (
                <button
                  type="button"
                  aria-label="تصويب بالمنظار"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    actions.onToggleAds();
                  }}
                  className={`w-14 h-14 flex flex-col items-center justify-center border text-[10px] font-bold touch-none ${
                    hud.ads
                      ? 'bg-amber-400 border-amber-100 text-slate-950'
                      : 'bg-[#0c1016]/84 active:bg-amber-500/35 border-white/30 text-white'
                  }`}
                >
                  <Crosshair className="w-4.5 h-4.5" />
                  تصويب
                </button>
              )}

              <button
                type="button"
                aria-label={hud.buildMode ? 'وضع البناء' : hud.isMelee ? 'ضرب قريب' : 'إطلاق النار'}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  firePointerId.current = e.pointerId;
                  fireLast.current = { x: e.clientX, y: e.clientY };
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setFiringPressed(true);
                  actions.onFireChange(true);
                }}
                onPointerMove={(e) => {
                  if (firePointerId.current !== e.pointerId || hud.buildMode) return;
                  e.stopPropagation();
                  const dx = e.clientX - fireLast.current.x;
                  const dy = e.clientY - fireLast.current.y;
                  fireLast.current = { x: e.clientX, y: e.clientY };
                  actions.onLook(dx, dy);
                }}
                onPointerUp={(e) => {
                  if (firePointerId.current !== e.pointerId) return;
                  e.stopPropagation();
                  firePointerId.current = null;
                  setFiringPressed(false);
                  actions.onFireChange(false);
                }}
                onPointerCancel={(e) => {
                  if (firePointerId.current !== e.pointerId) return;
                  e.stopPropagation();
                  firePointerId.current = null;
                  setFiringPressed(false);
                  actions.onFireChange(false);
                }}
                onLostPointerCapture={() => {
                  if (firePointerId.current === null) return;
                  firePointerId.current = null;
                  setFiringPressed(false);
                  actions.onFireChange(false);
                }}
                className={`w-20 h-20 rounded-full flex items-center justify-center border-2 font-display text-base font-black touch-none ${
                  hud.buildMode
                    ? 'bg-sky-400/92 active:bg-sky-300 border-sky-100 text-slate-950'
                    : firingPressed
                      ? 'bg-amber-400 border-amber-100 text-slate-950 scale-95'
                      : 'bg-amber-500/88 border-amber-200 text-slate-950'
                }`}
              >
                {hud.buildMode ? 'ضع' : hud.isMelee ? 'ضرب' : 'إطلاق'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
