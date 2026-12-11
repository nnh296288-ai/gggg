import * as THREE from 'three';
import {
  BODY_PART_IDS,
  type AvatarConfig,
  type BodyPartId,
  type HitZone,
} from '../shared/types';
import { createContactShadowTexture, getPartPatternTexture } from './textures';

export interface CharacterHitboxUserData {
  entityId: string;
  partId: BodyPartId;
  hitZone: HitZone;
}

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  parts: Record<BodyPartId, THREE.Group>;
  partScales: Record<BodyPartId, THREE.Group>;
  primaryMaterials: Record<BodyPartId, THREE.MeshStandardMaterial>;
  accentMaterials: Record<BodyPartId, THREE.MeshStandardMaterial>;
  visorMaterial: THREE.MeshPhysicalMaterial;
  hitboxes: THREE.Mesh[];
  hitboxWireframes: THREE.LineSegments[];
  weaponGroup: THREE.Group;
  muzzleAnchor: THREE.Object3D;
  parachuteGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  nameplate?: THREE.Sprite;
  nameplateCanvas?: HTMLCanvasElement;
  nameplateTex?: THREE.CanvasTexture;
  lastLabelKey?: string;
  totalHeight: number;
  hitFlash: number;
  walkPhase: number;
  deathTilt: number;
  dispose: () => void;
}

const PART_TO_ZONE: Record<BodyPartId, HitZone> = {
  head: 'head',
  torso: 'torso',
  leftArm: 'arm',
  rightArm: 'arm',
  leftLeg: 'leg',
  rightLeg: 'leg',
};

const ZONE_WIRE_COLORS: Record<HitZone, number> = {
  head: 0xef4444,
  torso: 0xf59e0b,
  arm: 0x38bdf8,
  leg: 0x22c55e,
};

let sharedShadowTex: THREE.CanvasTexture | null = null;

function createThirdPersonRifle(): { group: THREE.Group; muzzle: THREE.Object3D } {
  const group = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1f252d, roughness: 0.36, metalness: 0.78 });
  const polymer = new THREE.MeshStandardMaterial({ color: 0x2c333d, roughness: 0.78, metalness: 0.12 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.25, metalness: 0.9 });

  // Receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.1, 0.34), darkMetal);
  receiver.castShadow = true;
  group.add(receiver);

  // Handguard
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.072, 0.28), polymer);
  guard.position.set(0, 0.008, -0.28);
  guard.castShadow = true;
  group.add(guard);

  // Barrel & muzzle brake
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 8), barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.012, -0.5);
  group.add(barrel);

  // Stock
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.095, 0.2), polymer);
  stock.position.set(0, -0.006, 0.24);
  group.add(stock);

  // Curved-angle magazine
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.16, 0.065), darkMetal);
  mag.position.set(0, -0.11, -0.07);
  mag.rotation.x = 0.22;
  group.add(mag);

  // Reflex optic
  const optic = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.045, 0.085), darkMetal);
  optic.position.set(0, 0.072, -0.02);
  group.add(optic);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.012, -0.64);
  group.add(muzzle);

  return { group, muzzle };
}

function makeHitboxPair(
  w: number,
  h: number,
  d: number,
  offsetY: number,
  entityId: string,
  partId: BodyPartId,
  showWireframe: boolean,
): { box: THREE.Mesh; wire: THREE.LineSegments } {
  const zone = PART_TO_ZONE[partId];
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshBasicMaterial({ visible: false });
  const box = new THREE.Mesh(geo, mat);
  box.position.y = offsetY;
  box.userData = { entityId, partId, hitZone: zone } satisfies CharacterHitboxUserData;

  const edges = new THREE.EdgesGeometry(geo);
  const lineMat = new THREE.LineBasicMaterial({
    color: ZONE_WIRE_COLORS[zone],
    transparent: true,
    opacity: 0.88,
    depthTest: true,
  });
  const wire = new THREE.LineSegments(edges, lineMat);
  wire.position.y = offsetY;
  wire.visible = showWireframe;
  return { box, wire };
}

export function createCharacterRig(
  entityId: string,
  config: AvatarConfig,
  options: {
    withWeapon?: boolean;
    withNameplate?: boolean;
    showHitboxes?: boolean;
    castShadow?: boolean;
  } = {},
): CharacterRig {
  const {
    withWeapon = true,
    withNameplate = false,
    showHitboxes = false,
    castShadow = true,
  } = options;

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x1a1f27,
    roughness: 0.62,
    metalness: 0.35,
  });

  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    roughness: 0.85,
    metalness: 0.12,
  });

  const visorMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(config.visorColor),
    emissive: new THREE.Color(config.visorColor),
    emissiveIntensity: 0.28,
    roughness: 0.12,
    metalness: 0.82,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });

  const parts = {} as Record<BodyPartId, THREE.Group>;
  const partScales = {} as Record<BodyPartId, THREE.Group>;
  const primaryMaterials = {} as Record<BodyPartId, THREE.MeshStandardMaterial>;
  const accentMaterials = {} as Record<BodyPartId, THREE.MeshStandardMaterial>;
  const hitboxes: THREE.Mesh[] = [];
  const hitboxWireframes: THREE.LineSegments[] = [];

  for (const id of BODY_PART_IDS) {
    parts[id] = new THREE.Group();
    partScales[id] = new THREE.Group();
    parts[id].add(partScales[id]);
    primaryMaterials[id] = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.18,
    });
    accentMaterials[id] = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.34,
      metalness: 0.58,
    });
  }

  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // --- HEAD (pivot at bottom of neck base, faces -Z) ---
  const neck = addMesh(partScales.head, new THREE.CylinderGeometry(0.08, 0.095, 0.08, 10), jointMat, 0, 0.04, 0);
  neck.castShadow = false;
  addMesh(partScales.head, new THREE.BoxGeometry(0.3, 0.28, 0.31), primaryMaterials.head, 0, 0.21, 0);
  // Tactical helmet dome brow
  addMesh(partScales.head, new THREE.BoxGeometry(0.325, 0.11, 0.34), accentMaterials.head, 0, 0.315, -0.01);
  // Polarized wrap visor (-Z front)
  addMesh(partScales.head, new THREE.BoxGeometry(0.27, 0.095, 0.05), visorMaterial, 0, 0.215, -0.148);
  // Chin respirator guard
  addMesh(partScales.head, new THREE.BoxGeometry(0.2, 0.075, 0.06), jointMat, 0, 0.115, -0.145);
  // Side ear comms pods
  addMesh(partScales.head, new THREE.CylinderGeometry(0.05, 0.05, 0.045, 10), accentMaterials.head, -0.165, 0.21, 0.01).rotation.z = Math.PI / 2;
  addMesh(partScales.head, new THREE.CylinderGeometry(0.05, 0.05, 0.045, 10), accentMaterials.head, 0.165, 0.21, 0.01).rotation.z = Math.PI / 2;
  const headHb = makeHitboxPair(0.35, 0.36, 0.36, 0.2, entityId, 'head', showHitboxes);
  partScales.head.add(headHb.box, headHb.wire);
  hitboxes.push(headHb.box);
  hitboxWireframes.push(headHb.wire);

  // --- TORSO (pivot at bottom hip plane, height = 0.62) ---
  // Waist belt & pelvis block
  addMesh(partScales.torso, new THREE.BoxGeometry(0.46, 0.11, 0.27), jointMat, 0, 0.055, 0);
  // Core ballistic torso
  addMesh(partScales.torso, new THREE.BoxGeometry(0.49, 0.51, 0.28), primaryMaterials.torso, 0, 0.365, 0);
  // Front angled tactical plate carrier
  addMesh(partScales.torso, new THREE.BoxGeometry(0.39, 0.36, 0.055), accentMaterials.torso, 0, 0.39, -0.155);
  // 3 front rifle mag pouches
  for (const px of [-0.11, 0, 0.11]) {
    addMesh(partScales.torso, new THREE.BoxGeometry(0.075, 0.12, 0.045), jointMat, px, 0.24, -0.185);
  }
  // Rear tactical pack
  addMesh(partScales.torso, new THREE.BoxGeometry(0.32, 0.36, 0.11), accentMaterials.torso, 0, 0.39, 0.18);
  // Armored collar ridge
  addMesh(partScales.torso, new THREE.BoxGeometry(0.3, 0.055, 0.25), jointMat, 0, 0.625, 0.01);
  const torsoHb = makeHitboxPair(0.52, 0.64, 0.36, 0.32, entityId, 'torso', showHitboxes);
  partScales.torso.add(torsoHb.box, torsoHb.wire);
  hitboxes.push(torsoHb.box);
  hitboxWireframes.push(torsoHb.wire);

  // --- ARMS (pivot at top shoulder joint, extend downward to -0.68) ---
  const buildArm = (side: 'leftArm' | 'rightArm') => {
    const sign = side === 'leftArm' ? -1 : 1;
    const g = partScales[side];
    // Shoulder pauldron
    addMesh(g, new THREE.BoxGeometry(0.2, 0.16, 0.21), accentMaterials[side], sign * 0.012, -0.06, 0);
    // Upper arm
    addMesh(g, new THREE.BoxGeometry(0.16, 0.27, 0.165), primaryMaterials[side], 0, -0.22, 0);
    // Elbow pad
    addMesh(g, new THREE.BoxGeometry(0.172, 0.09, 0.18), jointMat, 0, -0.37, 0.015);
    // Forearm bracer
    addMesh(g, new THREE.BoxGeometry(0.15, 0.24, 0.155), primaryMaterials[side], 0, -0.5, 0);
    // Tactical cuff accent
    addMesh(g, new THREE.BoxGeometry(0.16, 0.06, 0.165), accentMaterials[side], 0, -0.56, 0);
    // Gloved hand
    addMesh(g, new THREE.BoxGeometry(0.125, 0.11, 0.13), bootMat, 0, -0.645, 0);
    const hb = makeHitboxPair(0.2, 0.72, 0.21, -0.34, entityId, side, showHitboxes);
    g.add(hb.box, hb.wire);
    hitboxes.push(hb.box);
    hitboxWireframes.push(hb.wire);
  };
  buildArm('leftArm');
  buildArm('rightArm');

  // --- LEGS (pivot at top hip joint, extend downward to -0.84) ---
  const buildLeg = (side: 'leftLeg' | 'rightLeg') => {
    const g = partScales[side];
    // Thigh
    addMesh(g, new THREE.BoxGeometry(0.2, 0.37, 0.21), primaryMaterials[side], 0, -0.185, 0);
    // Knee guard pad
    addMesh(g, new THREE.BoxGeometry(0.21, 0.11, 0.06), accentMaterials[side], 0, -0.39, -0.102);
    // Shin greave
    addMesh(g, new THREE.BoxGeometry(0.18, 0.34, 0.19), primaryMaterials[side], 0, -0.55, 0);
    // Ankle gaiter
    addMesh(g, new THREE.BoxGeometry(0.188, 0.07, 0.2), accentMaterials[side], 0, -0.71, 0);
    // Grounded combat boot (bottom face strictly at y = -0.84)
    addMesh(g, new THREE.BoxGeometry(0.195, 0.12, 0.28), bootMat, 0, -0.78, -0.042);
    const hb = makeHitboxPair(0.22, 0.84, 0.25, -0.42, entityId, side, showHitboxes);
    g.add(hb.box, hb.wire);
    hitboxes.push(hb.box);
    hitboxWireframes.push(hb.wire);
  };
  buildLeg('leftLeg');
  buildLeg('rightLeg');

  // Mount third-person assault rifle onto right arm
  const { group: weaponGroup, muzzle: muzzleAnchor } = createThirdPersonRifle();
  weaponGroup.visible = withWeapon;
  parts.rightArm.add(weaponGroup);

  for (const id of BODY_PART_IDS) {
    bodyPivot.add(parts[id]);
  }

  // Toggleable tactical parafoil parachute canopy deployed during air drop
  const parachuteGroup = new THREE.Group();
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.68, metalness: 0.08 });
  const canopyTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.12 });
  const cordMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const canopyMain = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 1.35), canopyMat);
  canopyMain.position.set(0, 3.65, 0);
  const canopyTipL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 1.3), canopyTrimMat);
  canopyTipL.position.set(-1.92, 3.38, 0);
  canopyTipL.rotation.z = 0.45;
  const canopyTipR = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 1.3), canopyTrimMat);
  canopyTipR.position.set(1.92, 3.38, 0);
  canopyTipR.rotation.z = -0.45;
  parachuteGroup.add(canopyMain, canopyTipL, canopyTipR);
  const cordGeo = new THREE.CylinderGeometry(0.012, 0.012, 2.35, 4);
  for (const [cx, cz, rz] of [
    [-0.95, -0.32, -0.34],
    [0.95, -0.32, 0.34],
    [-0.95, 0.32, -0.34],
    [0.95, 0.32, 0.34],
  ]) {
    const cord = new THREE.Mesh(cordGeo, cordMat);
    cord.position.set(cx, 2.45, cz);
    cord.rotation.z = rz;
    parachuteGroup.add(cord);
  }
  parachuteGroup.visible = false;
  root.add(parachuteGroup);

  // Contact shadow disc grounded at y = 0.025 (prevents Z-fighting with pavers)
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: sharedShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.58,
  });
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  // Optional floating match nameplate + HP bar sprite
  let nameplate: THREE.Sprite | undefined;
  let nameplateCanvas: HTMLCanvasElement | undefined;
  let nameplateTex: THREE.CanvasTexture | undefined;
  if (withNameplate) {
    nameplateCanvas = document.createElement('canvas');
    nameplateCanvas.width = 256;
    nameplateCanvas.height = 64;
    nameplateTex = new THREE.CanvasTexture(nameplateCanvas);
    nameplateTex.colorSpace = THREE.SRGBColorSpace;
    const spMat = new THREE.SpriteMaterial({
      map: nameplateTex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    nameplate = new THREE.Sprite(spMat);
    nameplate.scale.set(1.55, 0.39, 1);
    root.add(nameplate);
  }

  const rig: CharacterRig = {
    root,
    bodyPivot,
    parts,
    partScales,
    primaryMaterials,
    accentMaterials,
    visorMaterial,
    hitboxes,
    hitboxWireframes,
    weaponGroup,
    muzzleAnchor,
    parachuteGroup,
    contactShadow,
    nameplate,
    nameplateCanvas,
    nameplateTex,
    totalHeight: 1.82,
    hitFlash: 0,
    walkPhase: 0,
    deathTilt: 0,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => {
              if (m !== shadowMat) m.dispose();
            });
          } else if (obj.material !== shadowMat) {
            obj.material.dispose();
          }
        }
      });
      shadowMat.dispose();
      if (nameplate) {
        (nameplate.material as THREE.SpriteMaterial).dispose();
      }
      nameplateTex?.dispose();
    },
  };

  applyAvatarConfig(rig, config, withWeapon);
  return rig;
}

export function applyAvatarConfig(
  rig: CharacterRig,
  config: AvatarConfig,
  withWeapon = rig.weaponGroup.visible,
): void {
  for (const id of BODY_PART_IDS) {
    const p = config[id];
    const primary = rig.primaryMaterials[id];
    const accent = rig.accentMaterials[id];
    const patternTex = getPartPatternTexture(p.pattern, p.color, p.accentColor);
    if (patternTex) {
      primary.map = patternTex;
      primary.color.set('#ffffff');
    } else {
      primary.map = null;
      primary.color.set(p.color);
    }
    primary.needsUpdate = true;
    accent.color.set(p.accentColor);

    rig.partScales[id].scale.set(p.width, p.height, p.depth);
  }

  rig.visorMaterial.color.set(config.visorColor);
  rig.visorMaterial.emissive.set(config.visorColor);

  // Recompute kinematic joint anchors so boots sit strictly on y = 0 with zero detached gaps
  const leftLegH = config.leftLeg.height * 0.84;
  const rightLegH = config.rightLeg.height * 0.84;
  const hipY = Math.max(leftLegH, rightLegH);
  const torsoW = config.torso.width * 0.49;
  const torsoH = config.torso.height * 0.62;
  const headH = config.head.height * 0.36;

  rig.parts.leftLeg.position.set(
    -Math.max(0.11, torsoW * 0.27),
    leftLegH,
    0,
  );
  rig.parts.rightLeg.position.set(
    Math.max(0.11, torsoW * 0.27),
    rightLegH,
    0,
  );
  rig.parts.torso.position.set(0, hipY - 0.01, 0);
  rig.parts.head.position.set(0, hipY + torsoH + 0.01, 0);

  const shoulderY = hipY + torsoH - 0.06;
  rig.parts.leftArm.position.set(
    -(torsoW * 0.5 + config.leftArm.width * 0.095),
    shoulderY,
    0,
  );
  rig.parts.rightArm.position.set(
    torsoW * 0.5 + config.rightArm.width * 0.095,
    shoulderY,
    0,
  );

  // Keep rifle seated cleanly at the scaled right hand length
  const rightArmLen = config.rightArm.height * 0.63;
  rig.weaponGroup.visible = withWeapon;
  rig.weaponGroup.position.set(0, -rightArmLen, -0.14);
  if (withWeapon) {
    rig.parts.rightArm.rotation.x = Math.PI * 0.45;
    rig.parts.leftArm.rotation.x = Math.PI * 0.34;
    rig.parts.leftArm.rotation.z = 0.22;
    rig.parts.leftArm.rotation.y = -0.35;
    rig.weaponGroup.rotation.x = -Math.PI * 0.45;
  } else {
    rig.parts.rightArm.rotation.set(0, 0, -0.05);
    rig.parts.leftArm.rotation.set(0, 0, 0.05);
  }

  rig.totalHeight = hipY + torsoH + headH;
  const shadowScale = Math.max(0.95, (torsoW + 0.55));
  rig.contactShadow.scale.set(shadowScale, shadowScale, 1);

  if (rig.nameplate) {
    rig.nameplate.position.set(0, rig.totalHeight + 0.36, 0);
  }
}

export function setRigHitboxesVisible(rig: CharacterRig, visible: boolean): void {
  for (let i = 0; i < rig.hitboxWireframes.length; i++) {
    rig.hitboxWireframes[i].visible = visible;
  }
}

export function updateRigNameplate(
  rig: CharacterRig,
  name: string,
  hp: number,
  alive: boolean,
  team: 0 | 1 | 2 = 0,
): void {
  if (!rig.nameplate || !rig.nameplateCanvas || !rig.nameplateTex) return;
  rig.nameplate.visible = alive;
  if (!alive) return;
  const roundedHp = Math.max(0, Math.min(100, Math.ceil(hp)));
  const key = `${name}|${roundedHp}|${team}`;
  if (rig.lastLabelKey === key) return;
  rig.lastLabelKey = key;

  const ctx = rig.nameplateCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = team === 1 ? 'rgba(12, 32, 56, 0.84)' : team === 2 ? 'rgba(54, 16, 20, 0.84)' : 'rgba(12, 15, 20, 0.78)';
  ctx.fillRect(28, 8, 200, 44);

  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = team === 1 ? '#7dd3fc' : team === 2 ? '#fca5a5' : '#f8fafc';
  ctx.fillText(name.slice(0, 15), 128, 24);

  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(42, 40, 172, 6);
  ctx.fillStyle = team === 1 ? '#38bdf8' : team === 2 ? '#ef4444' : roundedHp > 45 ? '#f59e0b' : '#ef4444';
  ctx.fillRect(42, 40, (172 * roundedHp) / 100, 6);
  rig.nameplateTex.needsUpdate = true;
}

export function animateCombatRig(
  rig: CharacterRig,
  speed: number,
  pitch: number,
  grounded: boolean,
  alive: boolean,
  dt: number,
  sliding = false,
  parachuting = false,
): void {
  rig.parachuteGroup.visible = alive && parachuting;
  rig.contactShadow.visible = alive && !parachuting;
  if (alive && parachuting) {
    rig.deathTilt = THREE.MathUtils.damp(rig.deathTilt, 0, 14, dt);
    rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, 0.16, 10, dt);
    rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, 0, 12, dt);
    rig.parts.leftArm.rotation.x = Math.PI * 0.86;
    rig.parts.rightArm.rotation.x = Math.PI * 0.86;
    rig.parts.leftLeg.rotation.x = 0.25;
    rig.parts.rightLeg.rotation.x = -0.18;
    rig.parts.head.rotation.x = -0.22;
    return;
  }
  if (!alive) {
    rig.deathTilt = THREE.MathUtils.damp(rig.deathTilt, Math.PI * 0.48, 10, dt);
    rig.bodyPivot.rotation.x = -rig.deathTilt;
    rig.bodyPivot.position.y = -rig.deathTilt * 0.08;
  } else if (sliding) {
    rig.deathTilt = THREE.MathUtils.damp(rig.deathTilt, 0, 14, dt);
    rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, 0.56, 15, dt);
    rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, -0.52, 15, dt);
    rig.parts.leftLeg.rotation.x = -0.95;
    rig.parts.rightLeg.rotation.x = 0.65;
    const aimPitch = THREE.MathUtils.clamp(pitch, -0.75, 0.75);
    rig.parts.head.rotation.x = aimPitch * 0.6 - 0.42;
    rig.parts.rightArm.rotation.x = Math.PI * 0.45 + aimPitch * 0.7 - 0.48;
    rig.parts.leftArm.rotation.x = Math.PI * 0.34 + aimPitch * 0.6 - 0.42;
  } else {
    rig.deathTilt = THREE.MathUtils.damp(rig.deathTilt, 0, 14, dt);
    rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, 0, 14, dt);
    const moving = Math.min(1, speed / 7.5);
    rig.walkPhase += dt * (4 + speed * 1.45);
    const swing = grounded ? Math.sin(rig.walkPhase) * 0.58 * moving : 0.36;
    rig.parts.leftLeg.rotation.x = swing;
    rig.parts.rightLeg.rotation.x = -swing;
    const bobY = grounded ? Math.abs(Math.cos(rig.walkPhase)) * 0.045 * moving : 0.05;
    rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, bobY, 16, dt);

    const aimPitch = THREE.MathUtils.clamp(pitch, -0.75, 0.75);
    rig.parts.head.rotation.x = aimPitch * 0.85;
    rig.parts.rightArm.rotation.x = Math.PI * 0.45 + aimPitch * 0.8;
    rig.parts.leftArm.rotation.x = Math.PI * 0.34 + aimPitch * 0.65;
  }

  // Hit flash emissive decay
  if (rig.hitFlash > 0) {
    rig.hitFlash = Math.max(0, rig.hitFlash - dt * 6.5);
    const intensity = rig.hitFlash * 0.75;
    for (const id of BODY_PART_IDS) {
      rig.primaryMaterials[id].emissive.setHex(0xff5a36);
      rig.primaryMaterials[id].emissiveIntensity = intensity;
    }
  }
}

export function animateVictoryDance(rig: CharacterRig, time: number): void {
  rig.parachuteGroup.visible = false;
  rig.weaponGroup.visible = false;
  rig.contactShadow.visible = true;
  rig.deathTilt = 0;

  const beat = time * 6.4;
  const bounce = Math.abs(Math.sin(beat)) * 0.22;
  const sway = Math.sin(beat * 0.5);

  rig.bodyPivot.position.y = bounce;
  rig.bodyPivot.rotation.set(0.06 * Math.sin(beat), sway * 0.28, sway * 0.09);

  // Alternating celebratory fist-pumps overhead
  rig.parts.leftArm.rotation.set(Math.PI * 0.88 + Math.sin(beat) * 0.36, 0, -0.32 - Math.cos(beat * 0.5) * 0.22);
  rig.parts.rightArm.rotation.set(Math.PI * 0.88 - Math.sin(beat) * 0.36, 0, 0.32 - Math.cos(beat * 0.5) * 0.22);

  // Rhythmic alternating step knees
  const step = Math.sin(beat) * 0.42;
  rig.parts.leftLeg.rotation.set(step, 0, -0.08);
  rig.parts.rightLeg.rotation.set(-step, 0, 0.08);

  rig.parts.head.rotation.set(-0.08 + Math.sin(beat * 2) * 0.09, -sway * 0.24, sway * 0.1);
}

