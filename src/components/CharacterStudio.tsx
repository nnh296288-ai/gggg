import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ArrowRight, Box, ChevronDown, ChevronUp, Copy, Shuffle } from 'lucide-react';
import {
  applyAvatarConfig,
  createCharacterRig,
  setRigHitboxesVisible,
  type CharacterRig,
} from '../game/characterRig';
import {
  afterDraw,
  applyStudioEnvironment,
  cancelFrameHandle,
  createConfiguredRenderer,
  detectSoftwareGl,
  type FrameHandle,
} from '../game/glUtils';
import {
  AVATAR_PRESETS,
  BODY_PART_IDS,
  BODY_PART_LABELS,
  COLOR_SWATCHES,
  computeAvatarEyeHeight,
  PART_BOUNDS,
  TEXTURE_PATTERNS,
  VISOR_SWATCHES,
  type AvatarConfig,
  type BodyPartId,
  type PartCustomization,
} from '../shared/types';

interface CharacterStudioProps {
  initialAvatar: AvatarConfig;
  onSave: (avatar: AvatarConfig) => void;
  onClose: () => void;
}

const MIRROR_MAP: Partial<Record<BodyPartId, BodyPartId>> = {
  leftArm: 'rightArm',
  rightArm: 'leftArm',
  leftLeg: 'rightLeg',
  rightLeg: 'leftLeg',
};

function randomAvatar(): AvatarConfig {
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)];
  const rf = (min: number, max: number) => Number((min + Math.random() * (max - min)).toFixed(2));
  const out = {} as AvatarConfig;
  const baseColor = pick(COLOR_SWATCHES);
  const altColor = pick(COLOR_SWATCHES);
  const accent = pick(COLOR_SWATCHES);
  const pat = pick(TEXTURE_PATTERNS).id;
  for (const id of BODY_PART_IDS) {
    const b = PART_BOUNDS[id];
    const useAlt = id.includes('Arm') || id.includes('Leg');
    out[id] = {
      color: useAlt ? altColor : baseColor,
      accentColor: accent,
      pattern: id === 'head' ? 'solid' : pat,
      width: rf(b.width[0] + 0.08, b.width[1] - 0.12),
      height: rf(b.height[0] + 0.06, b.height[1] - 0.08),
      depth: rf(b.depth[0] + 0.08, b.depth[1] - 0.12),
    };
  }
  out.visorColor = pick(VISOR_SWATCHES);
  return out;
}

export function CharacterStudio({ initialAvatar, onSave, onClose }: CharacterStudioProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<CharacterRig | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});

  const [avatar, setAvatar] = useState<AvatarConfig>(() => structuredClone(initialAvatar));
  const [selectedPart, setSelectedPart] = useState<BodyPartId>('torso');
  const [showHitboxes, setShowHitboxes] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);

  // Initialize isolated 3D hangar preview rendered strictly on demand
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const isSoftwareGl = detectSoftwareGl();
    const renderer = createConfiguredRenderer(container, isSoftwareGl);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#161c24');
    scene.fog = new THREE.Fog('#161c24', 9, 24);

    const envTex = applyStudioEnvironment(renderer, scene, 0.85);

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      60,
    );
    camera.position.set(0.55, 1.38, -4.15);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.92, 0);
    controls.enablePan = false;
    controls.minDistance = 2.0;
    controls.maxDistance = 6.8;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.update();

    // Balanced 3-point studio lighting rig
    const hemi = new THREE.HemisphereLight('#c8e1ff', '#2c333e', 0.85);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff2dc', 2.2);
    key.position.set(2.8, 4.8, -3.5);
    key.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -2.4;
      key.shadow.camera.right = 2.4;
      key.shadow.camera.top = 3.2;
      key.shadow.camera.bottom = -1.2;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.02;
    }
    scene.add(key);

    const rim = new THREE.DirectionalLight('#7cb7f0', 1.15);
    rim.position.set(-2.6, 3.0, 3.4);
    scene.add(rim);

    // Subtle grounded circular turntable plinth
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({ color: '#1b222c', roughness: 0.88, metalness: 0.08 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.14;
    floor.receiveShadow = true;
    scene.add(floor);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.28, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: '#27303c', roughness: 0.56, metalness: 0.42 }),
    );
    plinth.position.y = -0.07;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.06, 1.12, 48),
      new THREE.MeshBasicMaterial({
        color: '#f59e0b',
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.006;
    scene.add(ring);

    // Soft height calibration backdrop pole behind character
    const gaugeMat = new THREE.MeshBasicMaterial({ color: '#475569' });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.3, 0.02), gaugeMat);
    post.position.set(-1.35, 1.15, 0.75);
    scene.add(post);
    for (const h of [0.5, 1.0, 1.5, 2.0]) {
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 0.015), gaugeMat);
      tick.position.set(-1.28, h, 0.75);
      scene.add(tick);
    }

    const rig = createCharacterRig('preview', initialAvatar, {
      withWeapon: false,
      withNameplate: false,
      showHitboxes: false,
      castShadow: !isSoftwareGl,
    });
    scene.add(rig.root);
    rigRef.current = rig;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let handle: FrameHandle | null = null;
    let busy = false;
    let dirty = false;
    let disposed = false;

    const requestRender = () => {
      if (disposed) return;
      if (busy) {
        dirty = true;
        return;
      }
      busy = true;
      handle = {
        kind: 'raf',
        id: requestAnimationFrame(() => {
          if (disposed) return;
          dirty = false;
          const stillDamping = controls.enableDamping && controls.update();
          renderer.render(scene, camera);
          const done = () => {
            busy = false;
            if (dirty || stillDamping) requestRender();
          };
          if (isSoftwareGl) {
            afterDraw(renderer, done, (h) => {
              handle = h;
            });
          } else {
            done();
          }
        }),
      };
    };
    requestRenderRef.current = requestRender;

    controls.addEventListener('change', requestRender);
    const onResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);
    requestRender();

    return () => {
      disposed = true;
      cancelFrameHandle(handle);
      controls.removeEventListener('change', requestRender);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      rig.dispose();
      rigRef.current = null;
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // Mount studio WebGL viewport once; avatar updates apply via ref effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!rigRef.current) return;
    applyAvatarConfig(rigRef.current, avatar, false);
    requestRenderRef.current();
  }, [avatar]);

  useEffect(() => {
    if (!rigRef.current) return;
    setRigHitboxesVisible(rigRef.current, showHitboxes);
    requestRenderRef.current();
  }, [showHitboxes]);

  const updatePart = (patch: Partial<PartCustomization>) => {
    setAvatar((prev) => ({
      ...prev,
      [selectedPart]: { ...prev[selectedPart], ...patch },
    }));
  };

  const mirrorOpposite = () => {
    const opposite = MIRROR_MAP[selectedPart];
    if (!opposite) return;
    setAvatar((prev) => ({
      ...prev,
      [opposite]: { ...prev[selectedPart] },
    }));
  };

  const part = avatar[selectedPart];
  const bounds = PART_BOUNDS[selectedPart];
  const eyeHeightM = computeAvatarEyeHeight(avatar).toFixed(2);
  const mirrorTarget = MIRROR_MAP[selectedPart];

  return (
    <div dir="rtl" className="fixed inset-0 z-30 bg-[#161c24]">
      {/* Full-viewport 3D preview canvas */}
      <div ref={mountRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

      {/* Quiet minimal top header bar */}
      <div className="absolute top-5 left-6 right-6 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-4">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-slate-200 bg-[#0c0f14]/90 border border-white/15 hover:border-white/35 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowRight className="w-4 h-4" />
            رجوع
          </button>
          <div>
            <h1 className="font-display text-2xl font-bold text-white leading-none">
              استوديو الشخصية
            </h1>
            <p className="text-xs text-slate-400 mt-1 tabular-nums">
              اسحب للتدوير · مرّر للتقريب · ارتفاع النظر {eyeHeightM} م
            </p>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {AVATAR_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => setAvatar(structuredClone(preset.config))}
              className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#0c0f14]/88 border border-white/12 hover:border-white/35 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {preset.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowHitboxes((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              showHitboxes
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-[#0c0f14]/88 text-slate-200 border-white/12 hover:border-white/35'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            مربعات الإصابة
          </button>
          <button
            type="button"
            onClick={() => setAvatar(randomAvatar())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0c0f14]/88 border border-white/12 hover:border-white/35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Shuffle className="w-3.5 h-3.5" />
            عشوائي
          </button>
          <button
            type="button"
            onClick={() => onSave(avatar)}
            className="px-4 py-1.5 text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            حفظ وتطبيق
          </button>
        </div>
      </div>

      {/* Collapsible unified bottom control dock — zero occlusion of center 3D model */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(1040px,95vw)] flex flex-col items-center pointer-events-none">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1 text-xs font-medium text-slate-300 bg-[#0c0f14]/92 border border-b-0 border-white/15 hover:text-white transition-colors cursor-pointer"
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          {dockOpen ? 'إخفاء التحكم' : 'إظهار التحكم'}
        </button>

        {dockOpen && (
          <div className="pointer-events-auto w-full bg-[#0c0f14]/94 border border-white/15 p-4 space-y-3.5">
            {/* Body part segmented tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
              <div className="flex flex-wrap items-center gap-1">
                {BODY_PART_IDS.map((id) => {
                  const active = selectedPart === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedPart(id)}
                      className={`px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {BODY_PART_LABELS[id]}
                    </button>
                  );
                })}
              </div>

              {mirrorTarget && (
                <button
                  type="button"
                  onClick={mirrorOpposite}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white border border-white/12 hover:border-white/30 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  نسخ إلى {BODY_PART_LABELS[mirrorTarget]}
                </button>
              )}
            </div>

            {/* 3-column horizontal customization band */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Proportions (scaled directly to hitboxes) */}
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-slate-400">
                  النسب ومقياس الإصابة
                </div>
                {(['width', 'height', 'depth'] as const).map((axis) => {
                  const [min, max] = bounds[axis];
                  return (
                    <label key={axis} className="block space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200">{bounds.labels[axis]}</span>
                        <span className="font-mono tabular-nums text-amber-400">
                          {part[axis].toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={0.02}
                        value={part[axis]}
                        onChange={(e) => updatePart({ [axis]: Number(e.target.value) })}
                        className="w-full"
                      />
                    </label>
                  );
                })}
              </div>

              {/* Colors */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-400">اللون الأساسي</span>
                  <input
                    type="color"
                    value={part.color}
                    onChange={(e) => updatePart({ color: e.target.value })}
                    aria-label="اختيار لون أساسي مخصص"
                    className="w-6 h-5 bg-transparent border border-white/20 cursor-pointer p-0"
                  />
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updatePart({ color: hex })}
                      aria-label={`Set primary color ${hex}`}
                      className={`h-6 w-full border cursor-pointer transition-transform ${
                        part.color.toLowerCase() === hex.toLowerCase()
                          ? 'border-amber-400 scale-105'
                          : 'border-white/15 hover:border-white/45'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="font-medium text-slate-400">
                    {selectedPart === 'head' ? 'الزجاج وزخرفة الخوذة' : 'زخرفة الدرع'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {selectedPart === 'head' &&
                      VISOR_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setAvatar((prev) => ({ ...prev, visorColor: hex }))}
                          aria-label={`تعيين لون الزجاج ${hex}`}
                          className={`w-4 h-4 border cursor-pointer ${
                            avatar.visorColor.toLowerCase() === hex.toLowerCase()
                              ? 'border-white'
                              : 'border-white/25'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    <input
                      type="color"
                      value={part.accentColor}
                      onChange={(e) => updatePart({ accentColor: e.target.value })}
                      aria-label="اختيار لون زخرفة مخصص"
                      className="w-6 h-5 bg-transparent border border-white/20 cursor-pointer p-0"
                    />
                  </div>
                </div>
              </div>

              {/* Procedural Texture Pattern */}
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-slate-400">ملمس السطح</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {TEXTURE_PATTERNS.map((pat) => {
                    const active = part.pattern === pat.id;
                    return (
                      <button
                        key={pat.id}
                        type="button"
                        onClick={() => updatePart({ pattern: pat.id })}
                        className={`px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap truncate ${
                          active
                            ? 'bg-white text-slate-950 border-white'
                            : 'bg-white/5 text-slate-300 border-white/10 hover:border-white/30 hover:text-white'
                        }`}
                      >
                        {pat.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed pt-0.5">
                  تتحدث مربعات الإصابة تلقائياً بدقة 1:1 مع كل جزء في المباريات الفردية والجماعية.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
