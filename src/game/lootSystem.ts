import * as THREE from 'three';
import type { LootItem } from '../shared/types';
import { getWeaponDef, RARITY_COLORS, type WeaponRarity } from '../shared/weapons';

interface LootVisualNode {
  item: LootItem;
  group: THREE.Group;
  spinner: THREE.Object3D;
  phase: number;
}

const CULL_DIST_SQ = 76 * 76;

/**
 * Lightweight distance-culled 3D renderer for ground weapon pickups, ammo crates,
 * and medkit cases. Reuses shared unit geometries and pooled materials to stay fast.
 */
export class LootVisualSystem {
  private parent = new THREE.Group();
  private nodes = new Map<string, LootVisualNode>();

  // Shared geometries
  private ringGeo = new THREE.RingGeometry(0.42, 0.56, 18);
  private bodyGeo = new THREE.BoxGeometry(0.11, 0.14, 0.56);
  private barrelGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.36, 6);
  private magGeo = new THREE.BoxGeometry(0.075, 0.18, 0.1);
  private crateGeo = new THREE.BoxGeometry(0.56, 0.3, 0.38);
  private crateBandGeo = new THREE.BoxGeometry(0.58, 0.06, 0.12);
  private medBoxGeo = new THREE.BoxGeometry(0.54, 0.24, 0.42);
  private medCrossHGeo = new THREE.BoxGeometry(0.24, 0.03, 0.08);
  private medCrossVGeo = new THREE.BoxGeometry(0.08, 0.03, 0.24);
  private medHandleGeo = new THREE.BoxGeometry(0.2, 0.05, 0.06);

  // Shared materials
  private rarityRingMats: Record<WeaponRarity, THREE.MeshBasicMaterial>;
  private rarityAccentMats: Record<WeaponRarity, THREE.MeshStandardMaterial>;
  private gunDarkMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.36, metalness: 0.78 });
  private ammoBodyMat = new THREE.MeshStandardMaterial({ color: 0x3f5234, roughness: 0.72, metalness: 0.18 });
  private ammoBandMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.35 });
  private ammoRingMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  private medBodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.38, metalness: 0.08 });
  private medCrossMat = new THREE.MeshStandardMaterial({
    color: 0x16a34a,
    emissive: 0x15803d,
    emissiveIntensity: 0.38,
    roughness: 0.32,
  });
  private medRingMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  private animTime = 0;

  constructor(scene: THREE.Scene) {
    this.ringGeo.rotateX(-Math.PI / 2);
    this.barrelGeo.rotateX(Math.PI / 2);

    this.rarityRingMats = {} as Record<WeaponRarity, THREE.MeshBasicMaterial>;
    this.rarityAccentMats = {} as Record<WeaponRarity, THREE.MeshStandardMaterial>;
    (Object.keys(RARITY_COLORS) as WeaponRarity[]).forEach((rarity) => {
      const hex = RARITY_COLORS[rarity].hex;
      this.rarityRingMats[rarity] = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: rarity === 'legendary' || rarity === 'epic' ? 0.72 : 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.rarityAccentMats[rarity] = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.32,
        roughness: 0.34,
        metalness: 0.4,
      });
    });

    scene.add(this.parent);
  }

  public setItems(items: readonly LootItem[]): void {
    this.clearAll();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item.taken) {
        this.addNode(item, i * 0.73);
      }
    }
  }

  public markTaken(lootId: string): void {
    const node = this.nodes.get(lootId);
    if (!node) return;
    this.parent.remove(node.group);
    this.nodes.delete(lootId);
  }

  private addNode(item: LootItem, phase: number): void {
    const group = new THREE.Group();
    group.position.set(item.x, item.y + 0.04, item.z);

    const spinner = new THREE.Group();
    spinner.position.y = item.kind === 'weapon' ? 0.56 : 0.34;
    group.add(spinner);

    if (item.kind === 'weapon') {
      const def = getWeaponDef(item.weaponId ?? 'm41c');
      const ring = new THREE.Mesh(this.ringGeo, this.rarityRingMats[def.rarity]);
      group.add(ring);

      const lenScale =
        def.category === 'sniper'
          ? 1.48
          : def.category === 'lmg'
            ? 1.25
            : def.category === 'shotgun'
              ? 1.18
              : def.category === 'pistol'
                ? 0.56
                : def.category === 'smg'
                  ? 0.8
                  : 1.0;

      const body = new THREE.Mesh(this.bodyGeo, this.gunDarkMat);
      body.scale.set(def.category === 'lmg' ? 1.35 : 1, 1, lenScale);
      spinner.add(body);

      const stripe = new THREE.Mesh(this.bodyGeo, this.rarityAccentMats[def.rarity]);
      stripe.scale.set(def.category === 'lmg' ? 1.42 : 1.08, 0.28, lenScale * 0.65);
      stripe.position.y = 0.03;
      spinner.add(stripe);

      const barrel = new THREE.Mesh(this.barrelGeo, this.gunDarkMat);
      barrel.scale.set(1, 1, lenScale * (def.category === 'sniper' ? 1.5 : 1));
      barrel.position.set(0, 0.02, -0.32 * lenScale);
      spinner.add(barrel);

      if (def.category !== 'shotgun' && def.category !== 'pistol') {
        const mag = new THREE.Mesh(this.magGeo, this.rarityAccentMats[def.rarity]);
        mag.position.set(0, -0.13, -0.05);
        mag.scale.x = def.category === 'lmg' ? 2.1 : 1;
        spinner.add(mag);
      }

      spinner.rotation.z = 0.22;
      spinner.rotation.x = 0.14;
    } else if (item.kind === 'medkit') {
      const ring = new THREE.Mesh(this.ringGeo, this.medRingMat);
      group.add(ring);
      const box = new THREE.Mesh(this.medBoxGeo, this.medBodyMat);
      const cH = new THREE.Mesh(this.medCrossHGeo, this.medCrossMat);
      cH.position.y = 0.13;
      const cV = new THREE.Mesh(this.medCrossVGeo, this.medCrossMat);
      cV.position.y = 0.13;
      const handle = new THREE.Mesh(this.medHandleGeo, this.medCrossMat);
      handle.position.set(0, 0.02, -0.23);
      spinner.add(box, cH, cV, handle);
    } else {
      const ring = new THREE.Mesh(this.ringGeo, this.ammoRingMat);
      ring.scale.setScalar(0.84);
      group.add(ring);
      const crate = new THREE.Mesh(this.crateGeo, this.ammoBodyMat);
      const band1 = new THREE.Mesh(this.crateBandGeo, this.ammoBandMat);
      band1.position.set(0, 0.04, -0.08);
      const band2 = new THREE.Mesh(this.crateBandGeo, this.ammoBandMat);
      band2.position.set(0, 0.04, 0.08);
      spinner.add(crate, band1, band2);
    }

    group.visible = false;
    this.parent.add(group);
    this.nodes.set(item.id, { item, group, spinner, phase });
  }

  public step(dt: number, focusX: number, focusZ: number): void {
    this.animTime += dt;
    this.nodes.forEach((node) => {
      const dx = node.item.x - focusX;
      const dz = node.item.z - focusZ;
      const inRange = dx * dx + dz * dz <= CULL_DIST_SQ;
      node.group.visible = inRange;
      if (!inRange) return;
      node.spinner.rotation.y = this.animTime * 1.45 + node.phase;
      const baseH = node.item.kind === 'weapon' ? 0.56 : 0.34;
      node.spinner.position.y = baseH + Math.sin(this.animTime * 2.8 + node.phase) * 0.075;
    });
  }

  public clearAll(): void {
    this.nodes.forEach((node) => {
      this.parent.remove(node.group);
    });
    this.nodes.clear();
  }

  public dispose(): void {
    this.clearAll();
    this.ringGeo.dispose();
    this.bodyGeo.dispose();
    this.barrelGeo.dispose();
    this.magGeo.dispose();
    this.crateGeo.dispose();
    this.crateBandGeo.dispose();
    this.medBoxGeo.dispose();
    this.medCrossHGeo.dispose();
    this.medCrossVGeo.dispose();
    this.medHandleGeo.dispose();
    (Object.keys(this.rarityRingMats) as WeaponRarity[]).forEach((r) => {
      this.rarityRingMats[r].dispose();
      this.rarityAccentMats[r].dispose();
    });
    this.gunDarkMat.dispose();
    this.ammoBodyMat.dispose();
    this.ammoBandMat.dispose();
    this.ammoRingMat.dispose();
    this.medBodyMat.dispose();
    this.medCrossMat.dispose();
    this.medRingMat.dispose();
    this.parent.parent?.remove(this.parent);
  }
}
