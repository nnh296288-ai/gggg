import * as THREE from 'three';
import {
  ARENA_HALF_SIZE,
  BUILD_GRID_SIZE_FALLBACK,
} from './buildHelpers';
import {
  BUILD_GRID_SIZE,
  BUILD_PIECE_SPECS,
  type BuildPieceKind,
  type BuiltStructure,
} from '../shared/types';

void BUILD_GRID_SIZE_FALLBACK;

export interface BuildPreview {
  kind: BuildPieceKind;
  x: number;
  y: number;
  z: number;
  rot: 0 | 1 | 2 | 3;
  valid: boolean;
}

interface BuildMeshRecord {
  data: BuiltStructure;
  group: THREE.Group;
  body: THREE.Mesh;
  popProgress: number;
  hitFlash: number;
}

function createRampSlabGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  // Build thick sloped ramp rising from +Z (y = 0) to -Z (y = h)
  const thickness = 0.24;
  const shape = new THREE.Shape();
  shape.moveTo(-d * 0.5, h);
  shape.lineTo(d * 0.5, 0);
  shape.lineTo(d * 0.5, thickness);
  shape.lineTo(-d * 0.5, h + thickness);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  // Map shape X -> world Z, shape Y -> world Y, extrude depth -> world X
  geo.rotateY(Math.PI / 2);
  geo.translate(-w * 0.5, -thickness * 0.5, 0);
  // Rotate 180 on Y? Check: rotateY(+PI/2) sends (x, y, z) -> (z, y, -x),
  // so x = -d/2 becomes z = +d/2. Flip with rotateY(-PI/2) so x = -d/2 stays z = -d/2!
  geo.rotateY(Math.PI);
  return geo;
}

/**
 * Manages Fortnite-style tactical quick-build meshes & snapped placement preview ghost.
 * Reuses shared geometries across every placed wall, ramp, and barrier to minimize draw cost.
 */
export class BuildVisualSystem {
  private group = new THREE.Group();
  private records = new Map<string, BuildMeshRecord>();
  private geos: Record<BuildPieceKind, THREE.BufferGeometry>;
  private edgeGeos: Record<BuildPieceKind, THREE.EdgesGeometry>;
  private panelTex: THREE.Texture;
  private tierMats: THREE.MeshStandardMaterial[];
  private frameMat: THREE.LineBasicMaterial;
  private ghostGroup = new THREE.Group();
  private ghostMeshes: Record<BuildPieceKind, THREE.Mesh>;
  private ghostMatValid: THREE.MeshBasicMaterial;
  private ghostMatInvalid: THREE.MeshBasicMaterial;
  private ghostEdgeValid: THREE.LineBasicMaterial;
  private ghostEdgeInvalid: THREE.LineBasicMaterial;
  private ghostEdges: Record<BuildPieceKind, THREE.LineSegments>;
  private isSoftwareGl: boolean;

  constructor(scene: THREE.Scene, panelTex: THREE.Texture, isSoftwareGl: boolean) {
    this.panelTex = panelTex;
    this.isSoftwareGl = isSoftwareGl;

    const wallSpec = BUILD_PIECE_SPECS.wall;
    const rampSpec = BUILD_PIECE_SPECS.ramp;
    const barSpec = BUILD_PIECE_SPECS.barrier;

    const wallGeo = new THREE.BoxGeometry(wallSpec.width, wallSpec.height, wallSpec.depth);
    wallGeo.translate(0, wallSpec.height * 0.5, 0);

    const barGeo = new THREE.BoxGeometry(barSpec.width, barSpec.height, barSpec.depth);
    barGeo.translate(0, barSpec.height * 0.5, 0);

    const rampGeo = createRampSlabGeometry(rampSpec.width, rampSpec.height, rampSpec.depth);

    this.geos = { wall: wallGeo, ramp: rampGeo, barrier: barGeo };
    this.edgeGeos = {
      wall: new THREE.EdgesGeometry(wallGeo),
      ramp: new THREE.EdgesGeometry(rampGeo),
      barrier: new THREE.EdgesGeometry(barGeo),
    };

    // 4 reused damage-state PBR materials (intact -> worn -> cracked -> critical) instead of 1 material per build
    this.tierMats = [
      new THREE.MeshStandardMaterial({ map: this.panelTex, color: '#ffffff', roughness: 0.72, metalness: 0.14 }),
      new THREE.MeshStandardMaterial({ map: this.panelTex, color: '#d6bfa8', roughness: 0.78, metalness: 0.12 }),
      new THREE.MeshStandardMaterial({ map: this.panelTex, color: '#a8836c', roughness: 0.85, metalness: 0.1 }),
      new THREE.MeshStandardMaterial({ map: this.panelTex, color: '#7a4b3a', roughness: 0.9, metalness: 0.08 }),
    ];

    this.frameMat = new THREE.LineBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.75 });

    // Holographic placement preview ghost
    this.ghostMatValid = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostMatInvalid = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostEdgeValid = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.92 });
    this.ghostEdgeInvalid = new THREE.LineBasicMaterial({ color: 0xfca5a5, transparent: true, opacity: 0.92 });

    this.ghostMeshes = {
      wall: new THREE.Mesh(this.geos.wall, this.ghostMatValid),
      ramp: new THREE.Mesh(this.geos.ramp, this.ghostMatValid),
      barrier: new THREE.Mesh(this.geos.barrier, this.ghostMatValid),
    };
    this.ghostEdges = {
      wall: new THREE.LineSegments(this.edgeGeos.wall, this.ghostEdgeValid),
      ramp: new THREE.LineSegments(this.edgeGeos.ramp, this.ghostEdgeValid),
      barrier: new THREE.LineSegments(this.edgeGeos.barrier, this.ghostEdgeValid),
    };

    for (const kind of ['wall', 'ramp', 'barrier'] as const) {
      this.ghostMeshes[kind].visible = false;
      this.ghostEdges[kind].visible = false;
      this.ghostGroup.add(this.ghostMeshes[kind], this.ghostEdges[kind]);
    }
    this.ghostGroup.visible = false;
    this.group.add(this.ghostGroup);
    scene.add(this.group);
  }

  public computeSnappedPreview(
    px: number,
    py: number,
    pz: number,
    yaw: number,
    kind: BuildPieceKind,
    rotOffset: number,
    canAfford: boolean,
    existing: readonly BuiltStructure[],
  ): BuildPreview {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const placeDist = kind === 'ramp' ? 4.3 : 3.9;
    const rawX = px + fx * placeDist;
    const rawZ = pz + fz * placeDist;

    const x = Math.round(rawX / BUILD_GRID_SIZE) * BUILD_GRID_SIZE;
    const z = Math.round(rawZ / BUILD_GRID_SIZE) * BUILD_GRID_SIZE;
    // Snap elevation neatly to 2.8m building stories or ground plane
    const storyH = BUILD_PIECE_SPECS.wall.height;
    const y = Math.max(0, Math.round(py / storyH) * storyH);

    const baseRot = ((Math.round(-yaw / (Math.PI / 2)) % 4) + 4) % 4;
    const rot = ((baseRot + rotOffset) % 4) as 0 | 1 | 2 | 3;

    const inBounds = Math.abs(x) < ARENA_HALF_SIZE - 2.2 && Math.abs(z) < ARENA_HALF_SIZE - 2.2;
    let duplicate = false;
    for (let i = 0; i < existing.length; i++) {
      const e = existing[i];
      if (e.kind === kind && Math.abs(e.x - x) < 0.4 && Math.abs(e.z - z) < 0.4 && Math.abs(e.y - y) < 0.4 && e.rot === rot) {
        duplicate = true;
        break;
      }
    }

    return { kind, x, y, z, rot, valid: canAfford && inBounds && !duplicate };
  }

  public updateGhost(preview: BuildPreview | null): void {
    if (!preview) {
      this.ghostGroup.visible = false;
      return;
    }
    this.ghostGroup.visible = true;
    this.ghostGroup.position.set(preview.x, preview.y, preview.z);
    this.ghostGroup.rotation.y = -preview.rot * (Math.PI / 2);

    for (const kind of ['wall', 'ramp', 'barrier'] as const) {
      const active = kind === preview.kind;
      const mesh = this.ghostMeshes[kind];
      const edge = this.ghostEdges[kind];
      mesh.visible = active;
      edge.visible = active;
      if (active) {
        mesh.material = preview.valid ? this.ghostMatValid : this.ghostMatInvalid;
        edge.material = preview.valid ? this.ghostEdgeValid : this.ghostEdgeInvalid;
      }
    }
  }

  private pickTierMaterial(hp: number, maxHp: number): THREE.MeshStandardMaterial {
    const ratio = maxHp > 0 ? hp / maxHp : 1;
    if (ratio > 0.72) return this.tierMats[0];
    if (ratio > 0.46) return this.tierMats[1];
    if (ratio > 0.24) return this.tierMats[2];
    return this.tierMats[3];
  }

  public upsertBuild(data: BuiltStructure): void {
    const existing = this.records.get(data.id);
    if (existing) {
      existing.data = data;
      existing.body.material = this.pickTierMaterial(data.hp, data.maxHp);
      existing.hitFlash = 1;
      return;
    }

    const holder = new THREE.Group();
    holder.position.set(data.x, data.y, data.z);
    holder.rotation.y = -data.rot * (Math.PI / 2);

    const body = new THREE.Mesh(this.geos[data.kind], this.pickTierMaterial(data.hp, data.maxHp));
    body.castShadow = !this.isSoftwareGl;
    body.receiveShadow = true;

    const frame = new THREE.LineSegments(this.edgeGeos[data.kind], this.frameMat);
    holder.add(body, frame);
    holder.scale.set(1, 0.2, 1);

    this.group.add(holder);
    this.records.set(data.id, { data, group: holder, body, popProgress: 0, hitFlash: 0 });
  }

  public updateHp(id: string, hp: number): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.data.hp = hp;
    rec.body.material = this.pickTierMaterial(hp, rec.data.maxHp);
    rec.hitFlash = 1;
  }

  public removeBuild(id: string): void {
    const rec = this.records.get(id);
    if (!rec) return;
    this.group.remove(rec.group);
    this.records.delete(id);
  }

  public clearAll(): void {
    this.records.forEach((rec) => this.group.remove(rec.group));
    this.records.clear();
    this.ghostGroup.visible = false;
  }

  public step(dt: number): void {
    this.records.forEach((rec) => {
      if (rec.popProgress < 1) {
        rec.popProgress = Math.min(1, rec.popProgress + dt * 9.5);
        const ease = 1 - (1 - rec.popProgress) ** 3;
        rec.group.scale.set(1, 0.2 + 0.8 * ease, 1);
      }
      if (rec.hitFlash > 0) {
        rec.hitFlash = Math.max(0, rec.hitFlash - dt * 10);
        const shake = 1 - rec.hitFlash * 0.035;
        rec.group.scale.x = shake;
        rec.group.scale.z = shake;
      }
    });
  }

  public dispose(): void {
    this.clearAll();
    Object.values(this.geos).forEach((g) => g.dispose());
    Object.values(this.edgeGeos).forEach((e) => e.dispose());
    this.tierMats.forEach((m) => m.dispose());
    this.frameMat.dispose();
    this.ghostMatValid.dispose();
    this.ghostMatInvalid.dispose();
    this.ghostEdgeValid.dispose();
    this.ghostEdgeInvalid.dispose();
    this.group.parent?.remove(this.group);
  }
}
