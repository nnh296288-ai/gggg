import * as THREE from 'three';
import { getWeaponDef, type WeaponId } from '../shared/weapons';

export interface WeaponViewModel {
  root: THREE.Group;
  muzzlePoint: THREE.Object3D;
  setWeapon: (weaponId: WeaponId) => void;
  triggerFire: (recoilStrength?: number) => void;
  triggerMelee: () => void;
  update: (params: {
    dt: number;
    ads: boolean;
    sprinting: boolean;
    moveSpeed: number;
    grounded: boolean;
    reloading: boolean;
    reloadProgress: number;
    healing: boolean;
    healProgress: number;
    swayX: number;
    swayY: number;
  }) => void;
  dispose: () => void;
}

const HIP_POS_RIFLE = new THREE.Vector3(0.245, -0.225, -0.43);
const HIP_POS_PISTOL = new THREE.Vector3(0.205, -0.205, -0.39);
const HIP_POS_KNIFE = new THREE.Vector3(0.23, -0.21, -0.36);

/**
 * Procedural first-person weapon renderer supporting all 20 firearms across 6 categories
 * (distinct lengths, silhouettes, finishes, mags, suppressors, optics) plus the Combat Knife.
 */
export function createWeaponViewModel(initialWeapon: WeaponId = 'm41c'): WeaponViewModel {
  const root = new THREE.Group();
  const gun = new THREE.Group();
  root.add(gun);

  const modelContainer = new THREE.Group();
  gun.add(modelContainer);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.02, -0.76);
  gun.add(muzzlePoint);

  // Reusable additive muzzle flash planes + dynamic flash point light
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd27d,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flashGroup = new THREE.Group();
  const fp1 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), flashMat);
  const fp2 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), flashMat);
  fp2.rotation.y = Math.PI / 2;
  const fp3 = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.19), flashMat);
  fp3.rotation.x = Math.PI / 2;
  flashGroup.add(fp1, fp2, fp3);
  flashGroup.visible = false;
  muzzlePoint.add(flashGroup);

  const flashLight = new THREE.PointLight(0xffb84d, 0, 7, 2);
  muzzlePoint.add(flashLight);

  let currentWeaponId: WeaponId | null = null;
  let magGroup: THREE.Group | null = null;
  let chargingHandle: THREE.Mesh | null = null;
  let leftHand: THREE.Mesh | null = null;
  let leftHandBaseZ = -0.32;
  let hipPos = HIP_POS_RIFLE.clone();
  let targetAdsPos = new THREE.Vector3(0, -0.122, -0.32);
  let suppressed = false;
  let isMelee = false;

  const disposeContainer = () => {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    modelContainer.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geos.add(obj.geometry);
        if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
        else mats.add(obj.material);
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    while (modelContainer.children.length > 0) {
      modelContainer.remove(modelContainer.children[0]);
    }
    magGroup = null;
    chargingHandle = null;
    leftHand = null;
  };

  const add = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.frustumCulled = false;
    parent.add(m);
    return m;
  };

  const buildWeapon = (weaponId: WeaponId) => {
    if (currentWeaponId === weaponId) return;
    currentWeaponId = weaponId;
    disposeContainer();

    const def = getWeaponDef(weaponId);
    const v = def.visual;
    isMelee = def.category === 'melee';
    suppressed = Boolean(v.suppressed);

    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.78, metalness: 0.12 });

    if (isMelee) {
      // Brushed tactical Combat Knife
      hipPos.copy(HIP_POS_KNIFE);
      targetAdsPos.set(0.11, -0.17, -0.34);

      const handleMat = new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.84, metalness: 0.1 });
      const guardMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.36, metalness: 0.65 });
      const bladeMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.22, metalness: 0.92 });
      const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.12, metalness: 0.96 });

      const knifeGroup = new THREE.Group();
      knifeGroup.rotation.set(0.32, -0.18, 0.25);
      add(knifeGroup, new THREE.BoxGeometry(0.032, 0.135, 0.04), handleMat, 0, -0.055, 0);
      add(knifeGroup, new THREE.BoxGeometry(0.044, 0.016, 0.088), guardMat, 0, 0.018, -0.008);
      add(knifeGroup, new THREE.BoxGeometry(0.01, 0.22, 0.046), bladeMat, 0, 0.132, -0.008);
      add(knifeGroup, new THREE.BoxGeometry(0.005, 0.21, 0.014), edgeMat, 0, 0.136, -0.032);
      const tip = add(knifeGroup, new THREE.ConeGeometry(0.025, 0.075, 4), bladeMat, 0, 0.275, -0.01);
      tip.scale.set(0.28, 1, 1);
      tip.rotation.y = Math.PI / 4;
      add(knifeGroup, new THREE.BoxGeometry(0.076, 0.082, 0.085), gloveMat, 0, -0.055, 0.004);

      modelContainer.add(knifeGroup);
      muzzlePoint.position.set(0, 0.12, -0.26);
      return;
    }

    const receiverMat = new THREE.MeshStandardMaterial({ color: v.receiverColor, roughness: 0.34, metalness: 0.8 });
    const gunmetalMat = new THREE.MeshStandardMaterial({ color: 0x353e4b, roughness: 0.42, metalness: 0.72 });
    const polymerMat = new THREE.MeshStandardMaterial({ color: v.polymerColor, roughness: 0.8, metalness: 0.1 });
    const accentMat = new THREE.MeshStandardMaterial({ color: v.accentColor, roughness: 0.4, metalness: 0.35 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: v.barrelColor, roughness: 0.24, metalness: 0.9 });
    const lensMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const dotMat = new THREE.MeshBasicMaterial({ color: v.accentColor, depthTest: false });

    const isPistol = def.category === 'pistol';
    hipPos.copy(isPistol ? HIP_POS_PISTOL : HIP_POS_RIFLE);

    // Upper & lower receiver scaled uniquely per firearm
    add(modelContainer, new THREE.BoxGeometry(v.bodyWidth, v.bodyHeight, v.bodyLen), receiverMat, 0, 0.02, -0.02);
    if (!isPistol) {
      add(
        modelContainer,
        new THREE.BoxGeometry(v.bodyWidth * 0.88, v.bodyHeight * 0.68, v.bodyLen * 0.72),
        gunmetalMat,
        0,
        -v.bodyHeight * 0.44,
        0.01,
      );
    }
    // Signature accent stripe along receiver flank
    add(
      modelContainer,
      new THREE.BoxGeometry(v.bodyWidth + 0.004, 0.012, v.bodyLen * 0.36),
      accentMat,
      0,
      0.022,
      0.02,
    );

    const frontZ = -0.02 - v.bodyLen * 0.5;
    const handguardLen = isPistol ? 0 : Math.max(0.11, v.bodyLen * 0.78);
    if (!isPistol) {
      add(
        modelContainer,
        new THREE.BoxGeometry(v.bodyWidth * 0.84, v.bodyHeight * 0.84, handguardLen),
        polymerMat,
        0,
        0.018,
        frontZ - handguardLen * 0.5,
      );
      // Top picatinny rail strip
      const railLen = v.bodyLen + handguardLen * 0.86;
      add(
        modelContainer,
        new THREE.BoxGeometry(v.bodyWidth * 0.52, 0.012, railLen),
        gunmetalMat,
        0,
        0.02 + v.bodyHeight * 0.5 + 0.005,
        -0.02 - handguardLen * 0.4,
      );
      if (def.category === 'shotgun') {
        // Under-barrel tube magazine + chunky pump slide
        const tube = add(
          modelContainer,
          new THREE.CylinderGeometry(v.barrelRadius * 0.86, v.barrelRadius * 0.86, handguardLen + v.barrelLen * 0.75, 8),
          gunmetalMat,
          0,
          -0.012,
          frontZ - (handguardLen + v.barrelLen * 0.75) * 0.5,
        );
        tube.rotation.x = Math.PI / 2;
      }
      if (def.category === 'lmg') {
        // Carry handle rail & vents
        add(modelContainer, new THREE.BoxGeometry(0.018, 0.024, 0.16), gunmetalMat, 0.032, 0.088, -0.18);
      }
    }

    const barrelStartZ = frontZ - handguardLen;
    const barrel = add(
      modelContainer,
      new THREE.CylinderGeometry(v.barrelRadius, v.barrelRadius * 1.05, v.barrelLen, 10),
      barrelMat,
      0,
      0.02,
      barrelStartZ - v.barrelLen * 0.5,
    );
    barrel.rotation.x = Math.PI / 2;

    if (!v.suppressed && !isPistol) {
      const comp = add(
        modelContainer,
        new THREE.CylinderGeometry(v.barrelRadius * 1.4, v.barrelRadius * 1.22, 0.055, 8),
        gunmetalMat,
        0,
        0.02,
        barrelStartZ - v.barrelLen - 0.022,
      );
      comp.rotation.x = Math.PI / 2;
    }

    muzzlePoint.position.set(0, 0.02, barrelStartZ - v.barrelLen - 0.06);

    // Stock styles
    const rearZ = -0.02 + v.bodyLen * 0.5;
    if (v.stockStyle === 'full') {
      add(modelContainer, new THREE.BoxGeometry(v.bodyWidth * 0.72, 0.084, 0.23), polymerMat, 0, -0.002, rearZ + 0.11);
    } else if (v.stockStyle === 'compact') {
      add(modelContainer, new THREE.BoxGeometry(v.bodyWidth * 0.68, 0.078, 0.15), polymerMat, 0, 0.0, rearZ + 0.075);
    } else if (v.stockStyle === 'skeleton') {
      add(modelContainer, new THREE.BoxGeometry(0.014, 0.016, 0.21), gunmetalMat, 0, 0.026, rearZ + 0.1);
      add(modelContainer, new THREE.BoxGeometry(0.014, 0.014, 0.21), gunmetalMat, 0, -0.028, rearZ + 0.1);
      add(modelContainer, new THREE.BoxGeometry(0.038, 0.082, 0.024), polymerMat, 0, 0.0, rearZ + 0.2);
    }

    // Pistol grip
    const grip = add(
      modelContainer,
      new THREE.BoxGeometry(isPistol ? 0.036 : 0.042, 0.125, 0.054),
      polymerMat,
      0,
      -0.088,
      isPistol ? 0.055 : rearZ - 0.07,
    );
    grip.rotation.x = -0.28;

    // Charging handle / slide lug
    chargingHandle = add(
      modelContainer,
      new THREE.BoxGeometry(0.028, 0.012, 0.022),
      gunmetalMat,
      -(v.bodyWidth * 0.5 + 0.01),
      0.036,
      0.03,
    );

    // Optics aligned cleanly to ADS screen center
    const topY = 0.02 + v.bodyHeight * 0.5 + 0.01;
    let sightCenterY = topY + 0.025;
    if (v.opticStyle === 'reflex') {
      add(modelContainer, new THREE.BoxGeometry(0.05, 0.018, 0.088), receiverMat, 0, topY + 0.009, -0.02);
      add(modelContainer, new THREE.BoxGeometry(0.008, 0.058, 0.068), receiverMat, -0.026, topY + 0.048, -0.02);
      add(modelContainer, new THREE.BoxGeometry(0.008, 0.058, 0.068), receiverMat, 0.026, topY + 0.048, -0.02);
      add(modelContainer, new THREE.BoxGeometry(0.06, 0.008, 0.068), receiverMat, 0, topY + 0.078, -0.02);
      add(modelContainer, new THREE.PlaneGeometry(0.046, 0.052), lensMat, 0, topY + 0.048, -0.02);
      const dot = add(modelContainer, new THREE.CircleGeometry(0.0022, 10), dotMat, 0, topY + 0.048, -0.021);
      dot.renderOrder = 20;
      sightCenterY = topY + 0.048;
    } else if (v.opticStyle === 'holo') {
      add(modelContainer, new THREE.BoxGeometry(0.06, 0.022, 0.115), receiverMat, 0, topY + 0.011, -0.03);
      add(modelContainer, new THREE.BoxGeometry(0.01, 0.066, 0.092), gunmetalMat, -0.031, topY + 0.052, -0.03);
      add(modelContainer, new THREE.BoxGeometry(0.01, 0.066, 0.092), gunmetalMat, 0.031, topY + 0.052, -0.03);
      add(modelContainer, new THREE.BoxGeometry(0.072, 0.01, 0.092), gunmetalMat, 0, topY + 0.086, -0.03);
      add(modelContainer, new THREE.PlaneGeometry(0.052, 0.058), lensMat, 0, topY + 0.052, -0.03);
      const dot = add(modelContainer, new THREE.CircleGeometry(0.0025, 10), dotMat, 0, topY + 0.052, -0.031);
      dot.renderOrder = 20;
      sightCenterY = topY + 0.052;
    } else if (v.opticStyle === 'scope') {
      add(modelContainer, new THREE.BoxGeometry(0.026, 0.038, 0.026), gunmetalMat, 0, topY + 0.018, 0.03);
      add(modelContainer, new THREE.BoxGeometry(0.026, 0.038, 0.026), gunmetalMat, 0, topY + 0.018, -0.11);
      const tube = add(modelContainer, new THREE.CylinderGeometry(0.026, 0.022, 0.3, 12), barrelMat, 0, topY + 0.055, -0.05);
      tube.rotation.x = Math.PI / 2;
      const bell = add(modelContainer, new THREE.CylinderGeometry(0.036, 0.026, 0.085, 12), receiverMat, 0, topY + 0.055, -0.22);
      bell.rotation.x = Math.PI / 2;
      add(modelContainer, new THREE.CylinderGeometry(0.012, 0.012, 0.022, 8), accentMat, 0, topY + 0.082, -0.04);
      sightCenterY = topY + 0.055;
    } else {
      // Crisp three-dot iron sight
      const ironZ = rearZ - 0.05;
      add(modelContainer, new THREE.BoxGeometry(0.008, 0.026, 0.016), gunmetalMat, -0.016, topY + 0.012, ironZ);
      add(modelContainer, new THREE.BoxGeometry(0.008, 0.026, 0.016), gunmetalMat, 0.016, topY + 0.012, ironZ);
      add(modelContainer, new THREE.BoxGeometry(0.008, 0.028, 0.016), accentMat, 0, topY + 0.013, barrelStartZ + 0.03);
      sightCenterY = topY + 0.018;
    }
    targetAdsPos.set(0, -sightCenterY, isPistol ? -0.34 : -0.31);

    // Animated magazine group
    magGroup = new THREE.Group();
    magGroup.position.set(0, -0.052, isPistol ? 0.055 : -0.085);
    if (v.magStyle === 'curved') {
      const m1 = add(magGroup, new THREE.BoxGeometry(0.04, 0.11, 0.066), gunmetalMat, 0, -0.04, 0);
      m1.rotation.x = 0.14;
      const m2 = add(magGroup, new THREE.BoxGeometry(0.04, 0.095, 0.064), polymerMat, 0, -0.13, -0.02);
      m2.rotation.x = 0.28;
      add(magGroup, new THREE.BoxGeometry(0.044, 0.015, 0.072), accentMat, 0, -0.175, -0.032);
    } else if (v.magStyle === 'straight') {
      add(magGroup, new THREE.BoxGeometry(0.036, 0.185, 0.052), gunmetalMat, 0, -0.075, 0);
      add(magGroup, new THREE.BoxGeometry(0.042, 0.016, 0.058), accentMat, 0, -0.168, 0);
    } else if (v.magStyle === 'drum') {
      const drum = add(magGroup, new THREE.CylinderGeometry(0.088, 0.088, 0.072, 14), polymerMat, 0, -0.078, 0);
      drum.rotation.x = Math.PI / 2;
      const hub = add(magGroup, new THREE.CylinderGeometry(0.034, 0.034, 0.078, 10), accentMat, 0, -0.078, 0);
      hub.rotation.x = Math.PI / 2;
    } else if (v.magStyle === 'box') {
      add(magGroup, new THREE.BoxGeometry(0.118, 0.145, 0.098), polymerMat, 0, -0.072, 0);
      add(magGroup, new THREE.BoxGeometry(0.124, 0.026, 0.104), accentMat, 0, -0.03, 0);
    } else if (v.magStyle === 'pistol') {
      const pm = add(magGroup, new THREE.BoxGeometry(0.028, 0.11, 0.04), gunmetalMat, 0, -0.045, 0);
      pm.rotation.x = -0.28;
    }
    modelContainer.add(magGroup);

    // Support glove for two-handed firearms
    if (!isPistol) {
      leftHandBaseZ = frontZ - handguardLen * 0.52;
      leftHand = add(modelContainer, new THREE.BoxGeometry(0.074, 0.066, 0.105), gloveMat, -0.018, -0.024, leftHandBaseZ);
      leftHand.rotation.z = 0.18;
    }
  };

  buildWeapon(initialWeapon);

  let adsBlend = 0;
  let sprintBlend = 0;
  let healBlend = 0;
  let recoilZ = 0;
  let recoilPitch = 0;
  let meleeSwing = 0;
  let flashTimer = 0;
  let bobTime = 0;
  let curSwayX = 0;
  let curSwayY = 0;
  const curPos = hipPos.clone();

  root.position.copy(hipPos);

  return {
    root,
    muzzlePoint,
    setWeapon: (weaponId) => {
      buildWeapon(weaponId);
      recoilZ = 0.04;
      recoilPitch = -0.14;
      flashGroup.visible = false;
      flashLight.intensity = 0;
      flashTimer = 0;
    },
    triggerFire: (recoilStrength = 1) => {
      const r = THREE.MathUtils.clamp(recoilStrength, 0.45, 2.2);
      recoilZ = Math.min(0.095, recoilZ + 0.042 * r);
      recoilPitch = Math.min(0.22, recoilPitch + 0.062 * r);
      flashTimer = suppressed ? 0.025 : 0.045;
      flashGroup.visible = true;
      flashGroup.rotation.z = Math.random() * Math.PI * 2;
      const s = (suppressed ? 0.36 : 0.8 + Math.random() * 0.42) * Math.min(1.65, 0.75 + r * 0.32);
      flashGroup.scale.setScalar(s);
    },
    triggerMelee: () => {
      meleeSwing = 1.0;
    },
    update: ({ dt, ads, sprinting, moveSpeed, grounded, reloading, reloadProgress, healing, healProgress, swayX, swayY }) => {
      const wantAds = ads && !reloading && !sprinting && !healing && !isMelee ? 1 : 0;
      const wantSprint = sprinting && !reloading && !healing && moveSpeed > 1.5 ? 1 : 0;
      const wantHeal = healing ? 1 : 0;

      adsBlend = THREE.MathUtils.damp(adsBlend, wantAds, 15, dt);
      sprintBlend = THREE.MathUtils.damp(sprintBlend, wantSprint, 10, dt);
      healBlend = THREE.MathUtils.damp(healBlend, wantHeal, 10, dt);

      recoilZ = THREE.MathUtils.damp(recoilZ, 0, 17, dt);
      recoilPitch = THREE.MathUtils.damp(recoilPitch, 0, 15, dt);
      if (meleeSwing > 0) {
        meleeSwing = Math.max(0, meleeSwing - dt * 4.4);
      }

      curSwayX = THREE.MathUtils.damp(curSwayX, THREE.MathUtils.clamp(swayX, -0.025, 0.025), 11, dt);
      curSwayY = THREE.MathUtils.damp(curSwayY, THREE.MathUtils.clamp(swayY, -0.022, 0.022), 11, dt);

      const speedNorm = Math.min(1.25, moveSpeed / 6.5);
      if (grounded && moveSpeed > 0.3) {
        bobTime += dt * (7.2 + moveSpeed * 0.72);
      }
      const bobAmt = (1 - adsBlend * 0.85) * speedNorm;
      const bobX = Math.cos(bobTime * 0.5) * 0.0085 * bobAmt;
      const bobY = Math.abs(Math.sin(bobTime)) * -0.011 * bobAmt;

      // Diagonal knife slash envelope
      const swingArc = Math.sin(meleeSwing * Math.PI);
      const slashX = -swingArc * 0.24;
      const slashY = -swingArc * 0.06;
      const slashZ = -swingArc * 0.16;

      // Medkit bandaging lower motion
      const healDipY = healBlend * (-0.2 + Math.sin(healProgress * Math.PI * 10) * 0.018);

      curPos.lerpVectors(hipPos, targetAdsPos, adsBlend);
      root.position.set(
        curPos.x + bobX + slashX - curSwayX * (1 - adsBlend * 0.65) - sprintBlend * 0.04,
        curPos.y + bobY + slashY + healDipY - curSwayY * (1 - adsBlend * 0.65) - sprintBlend * 0.045,
        curPos.z + slashZ + recoilZ * (1 - adsBlend * 0.45),
      );

      let rotX = recoilPitch * (1 - adsBlend * 0.52) - sprintBlend * 0.14 - healBlend * 0.68 - swingArc * 0.85;
      let rotY = sprintBlend * 0.48 - curSwayX * 1.4 + swingArc * 0.95;
      let rotZ = sprintBlend * 0.24 + curSwayX * 0.9 + swingArc * 0.82 - healBlend * 0.28;

      let magDropY = 0;
      let boltPullZ = 0;
      if (reloading && !isMelee) {
        const p = THREE.MathUtils.clamp(reloadProgress, 0, 1);
        const tiltEnv = Math.sin(Math.min(1, p * 4) * (Math.PI / 2)) * (p > 0.85 ? (1 - p) / 0.15 : 1);
        rotX += 0.24 * tiltEnv;
        rotZ -= 0.44 * tiltEnv;
        rotY += 0.16 * tiltEnv;

        if (p < 0.28) magDropY = -(p / 0.28) * 0.26;
        else if (p < 0.58) magDropY = -0.26;
        else if (p < 0.74) magDropY = -(1 - (p - 0.58) / 0.16) * 0.26;
        else if (p > 0.78 && p < 0.92) boltPullZ = Math.sin(((p - 0.78) / 0.14) * Math.PI) * 0.068;

        if (leftHand) {
          leftHand.position.y = -0.024 + magDropY * 0.65;
          leftHand.position.z = leftHandBaseZ + (p > 0.1 && p < 0.76 ? 0.16 : 0);
        }
      } else if (leftHand) {
        leftHand.position.set(-0.018, -0.024, leftHandBaseZ);
      }

      if (magGroup) magGroup.position.y = -0.052 + magDropY;
      if (chargingHandle) chargingHandle.position.z = 0.03 + boltPullZ;
      gun.rotation.set(rotX, rotY, rotZ);

      if (flashTimer > 0) {
        flashTimer -= dt;
        const maxT = suppressed ? 0.025 : 0.045;
        const k = Math.max(0, flashTimer / maxT);
        flashMat.opacity = k * (suppressed ? 0.42 : 0.95);
        flashLight.intensity = k * (suppressed ? 1.2 : 4.5);
        if (flashTimer <= 0) {
          flashGroup.visible = false;
          flashLight.intensity = 0;
        }
      }
    },
    dispose: () => {
      disposeContainer();
      flashGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      flashMat.dispose();
    },
  };
}
