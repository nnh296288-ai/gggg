import * as THREE from 'three';
import {
  ARENA_HALF_SIZE,
  CHUNK_LOAD_RADIUS,
  CHUNK_SIZE,
  chunkIndex,
  CHUNKS_PER_AXIS,
  getZoneNameAt,
  RENDER_CHUNKS,
  TOTAL_CHUNKS,
  worldToChunkCoord,
  type ChunkData,
  type MapRamp,
  type SurfaceMaterial,
} from '../shared/mapData';
import { createArenaTextures, type ArenaTextures } from './textures';

export interface StreamingStats {
  activeChunks: number;
  totalChunks: number;
  currentZone: string;
}

export interface BuiltArena {
  group: THREE.Group;
  textures: ArenaTextures;
  updateStreaming: (focusX: number, focusZ: number, force?: boolean) => StreamingStats;
  dispose: () => void;
}

const FOG_HEX = '#d8e2ea';

function buildSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(640, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color('#4783bf') },
      midColor: { value: new THREE.Color('#a4c7e3') },
      horizonColor: { value: new THREE.Color(FOG_HEX) },
      sunDir: { value: new THREE.Vector3(0.5, 0.62, 0.56).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.22, 0.92, h));
        float sunAmt = max(dot(normalize(vWorldDir), sunDir), 0.0);
        col += vec3(1.0, 0.94, 0.82) * pow(sunAmt, 36.0) * 0.42;
        col += vec3(1.0, 0.98, 0.92) * smoothstep(0.9982, 0.9994, sunAmt) * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  return mesh;
}

/** Unit wedge prism spanning X[-0.5..0.5], Y[0..1] (rising toward +X), Z[-0.5..0.5] */
function createUnitRampGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0.5, 1);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
  geo.translate(0, 0, -0.5);
  return geo;
}

export function buildUrbanArena(
  scene: THREE.Scene,
  maxAniso: number,
  isSoftwareGl: boolean,
): BuiltArena {
  const group = new THREE.Group();
  const chunkContainer = new THREE.Group();
  group.add(chunkContainer);

  const textures = createArenaTextures(maxAniso);

  // Smooth exponential horizon haze hides chunk streaming seamlessly
  scene.background = new THREE.Color(FOG_HEX);
  scene.fog = new THREE.FogExp2(FOG_HEX, 0.0074);

  const sky = buildSkyDome();
  group.add(sky);

  // Balanced daylight lighting rig: 1 player-following shadow-casting directional sun
  const hemi = new THREE.HemisphereLight('#c4e0ff', '#8b7f70', 0.94);
  hemi.position.set(0, 80, 0);
  group.add(hemi);

  const sunOffset = new THREE.Vector3(46, 68, 48);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.25);
  sun.position.copy(sunOffset);
  sun.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    sun.shadow.mapSize.set(2048, 2048);
    const d = 48;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 175;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
  }
  group.add(sun);
  group.add(sun.target);

  const fill = new THREE.DirectionalLight('#9cc3eb', 0.46);
  fill.position.set(-48, 32, -40);
  group.add(fill);

  // --- Shared geometry pool (reused across all 64 streamed chunks to minimize GPU buffers) ---
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const unitRampGeo = createUnitRampGeometry();
  const cTrunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.3, 6);
  const cTier1Geo = new THREE.ConeGeometry(0.95, 3.2, 7);
  const cTier2Geo = new THREE.ConeGeometry(0.7, 2.7, 7);
  const oTrunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 2.1, 6);
  const oCrownGeo = new THREE.DodecahedronGeometry(1.15, 0);
  const sharedGeos = [
    unitBoxGeo,
    unitPlaneGeo,
    unitRampGeo,
    cTrunkGeo,
    cTier1Geo,
    cTier2Geo,
    oTrunkGeo,
    oCrownGeo,
  ];

  // --- Shared PBR material pool ---
  const materials: Record<SurfaceMaterial, THREE.MeshStandardMaterial> = {
    concrete: new THREE.MeshStandardMaterial({ map: textures.concrete, roughness: 0.86, metalness: 0.05 }),
    concreteDark: new THREE.MeshStandardMaterial({ map: textures.concreteDark, roughness: 0.82, metalness: 0.1 }),
    plasterWarm: new THREE.MeshStandardMaterial({ map: textures.plasterWarm, roughness: 0.92, metalness: 0.02 }),
    plasterSand: new THREE.MeshStandardMaterial({ map: textures.plasterSand, roughness: 0.9, metalness: 0.02 }),
    slate: new THREE.MeshStandardMaterial({ map: textures.slate, roughness: 0.56, metalness: 0.34 }),
    steel: new THREE.MeshStandardMaterial({ map: textures.steel, roughness: 0.38, metalness: 0.68 }),
    containerRust: new THREE.MeshStandardMaterial({ map: textures.containerRust, roughness: 0.52, metalness: 0.52 }),
    containerBlue: new THREE.MeshStandardMaterial({ map: textures.containerBlue, roughness: 0.5, metalness: 0.55 }),
    containerOlive: new THREE.MeshStandardMaterial({ map: textures.containerOlive, roughness: 0.54, metalness: 0.48 }),
    crateWood: new THREE.MeshStandardMaterial({ map: textures.crateWood, roughness: 0.88, metalness: 0.04 }),
    crateTactical: new THREE.MeshStandardMaterial({ map: textures.crateTactical, roughness: 0.44, metalness: 0.32 }),
    barrier: new THREE.MeshStandardMaterial({ map: textures.barrier, roughness: 0.85, metalness: 0.06 }),
    deck: new THREE.MeshStandardMaterial({ map: textures.deck, roughness: 0.82, metalness: 0.08 }),
    planter: new THREE.MeshStandardMaterial({ map: textures.planter, roughness: 0.9, metalness: 0.02 }),
    grassHill: new THREE.MeshStandardMaterial({ map: textures.grassHill, roughness: 0.94, metalness: 0.0 }),
    rockCliff: new THREE.MeshStandardMaterial({ map: textures.rockCliff, roughness: 0.92, metalness: 0.04 }),
    road: new THREE.MeshStandardMaterial({
      map: textures.road,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  };

  const roadXTex = textures.road.clone();
  roadXTex.center.set(0.5, 0.5);
  roadXTex.rotation = Math.PI / 2;
  roadXTex.needsUpdate = true;
  const roadXMat = new THREE.MeshStandardMaterial({
    map: roadXTex,
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const rampMat = new THREE.MeshStandardMaterial({ map: textures.ramp, roughness: 0.72, metalness: 0.25 });
  const plazaGroundMat = new THREE.MeshStandardMaterial({
    map: textures.ground,
    roughness: 0.86,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const plazaLaneMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.38,
    metalness: 0.26,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.48, metalness: 0.42 });
  const amberBandMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.3 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x624d3b, roughness: 0.94, metalness: 0 });
  const cypressMat = new THREE.MeshStandardMaterial({ color: 0x3b583d, roughness: 0.88, metalness: 0 });
  const cypressTopMat = new THREE.MeshStandardMaterial({ color: 0x4b6d4c, roughness: 0.86, metalness: 0 });
  const oliveMat = new THREE.MeshStandardMaterial({ color: 0x677c58, roughness: 0.9, metalness: 0 });
  const baseTerrainMat = new THREE.MeshStandardMaterial({ map: textures.outerSand, roughness: 0.95, metalness: 0 });

  const sharedMats: THREE.Material[] = [
    ...Object.values(materials),
    roadXMat,
    rampMat,
    plazaGroundMat,
    plazaLaneMat,
    capMat,
    amberBandMat,
    trunkMat,
    cypressMat,
    cypressTopMat,
    oliveMat,
    baseTerrainMat,
  ];

  // Continuous sunlit island base ground plane separated vertically beneath all floor/road overlays
  textures.outerSand.repeat.set(92, 92);
  const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), baseTerrainMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.06;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // Paved plaza floor strictly inside Vanguard Town central block (offset above base terrain)
  const townFloor = new THREE.Mesh(new THREE.PlaneGeometry(92, 92), plazaGroundMat);
  townFloor.rotation.x = -Math.PI / 2;
  townFloor.position.y = -0.01;
  townFloor.receiveShadow = true;
  group.add(townFloor);

  // Subtle distant ridge / skyline mountains beyond the 480m island perimeter
  const rimCount = 56;
  const skylineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05 });
  const rimInst = new THREE.InstancedMesh(unitBoxGeo, skylineMat, rimCount);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const rimPalette = ['#b4c0ca', '#c5c1b8', '#a0aeb9', '#c9c3b9'];
  for (let i = 0; i < rimCount; i++) {
    const a = (i / rimCount) * Math.PI * 2;
    const dist = ARENA_HALF_SIZE + 52 + ((i * 23) % 45);
    const bw = 28 + ((i * 11) % 34);
    const bd = 26 + ((i * 7) % 28);
    const bh = 22 + ((i * 19) % 52);
    dummy.position.set(Math.cos(a) * dist, bh * 0.5 - 0.5, Math.sin(a) * dist);
    dummy.rotation.set(0, ((i * 3) % 5) * 0.25, 0);
    dummy.scale.set(bw, bh, bd);
    dummy.updateMatrix();
    rimInst.setMatrixAt(i, dummy.matrix);
    cTmp.set(rimPalette[i % rimPalette.length]);
    rimInst.setColorAt(i, cTmp);
  }
  rimInst.instanceMatrix.needsUpdate = true;
  if (rimInst.instanceColor) rimInst.instanceColor.needsUpdate = true;
  rimInst.computeBoundingSphere();
  group.add(rimInst);

  // --- Lazy Spatial Chunk Cache ---
  interface BuiltChunkEntry {
    group: THREE.Group;
    shadowCasters: THREE.Mesh[];
    mounted: boolean;
    shadowsEnabled: boolean;
  }

  const chunkEntries: (BuiltChunkEntry | null)[] = new Array(TOTAL_CHUNKS).fill(null);

  const buildRampInstance = (r: MapRamp, casters: THREE.Mesh[]): THREE.Mesh => {
    const len = r.axis === 'x+' || r.axis === 'x-' ? r.w : r.d;
    const wid = r.axis === 'x+' || r.axis === 'x-' ? r.d : r.w;
    const h = r.yEnd - r.yStart;
    const mat = r.mat === 'grassHill' ? materials.grassHill : r.mat === 'steel' ? materials.steel : rampMat;
    const m = new THREE.Mesh(unitRampGeo, mat);
    m.position.set(r.x, r.yStart, r.z);
    m.scale.set(len, h, wid);
    if (r.axis === 'x-') m.rotation.y = Math.PI;
    else if (r.axis === 'z+') m.rotation.y = -Math.PI / 2;
    else if (r.axis === 'z-') m.rotation.y = Math.PI / 2;
    m.receiveShadow = true;
    if (!isSoftwareGl && h >= 1.5) casters.push(m);
    return m;
  };

  const buildChunkEntry = (data: ChunkData): BuiltChunkEntry => {
    const cg = new THREE.Group();
    const shadowCasters: THREE.Mesh[] = [];

    // Road slabs sliced cleanly to this chunk; separate X and Z axes vertically to prevent crossing z-fighting
    for (let i = 0; i < data.roads.length; i++) {
      const rd = data.roads[i];
      const isX = rd.axis === 'x';
      const rm = new THREE.Mesh(unitPlaneGeo, isX ? roadXMat : materials.road);
      rm.rotation.x = -Math.PI / 2;
      rm.position.set(rd.x, isX ? 0.05 : 0.025, rd.z);
      rm.scale.set(rd.w, rd.d, 1);
      rm.receiveShadow = true;
      cg.add(rm);
    }

    // Boxes sharing unitBoxGeo and pooled materials
    for (let i = 0; i < data.boxes.length; i++) {
      const b = data.boxes[i];
      const m = new THREE.Mesh(unitBoxGeo, materials[b.mat]);
      m.position.set(b.x, b.y + b.h * 0.5, b.z);
      m.scale.set(b.w, b.h, b.d);
      m.receiveShadow = true;
      if (!isSoftwareGl && b.h > 0.65) shadowCasters.push(m);
      cg.add(m);

      // Subtle architectural trim accents on signature landmarks
      if (b.id === 'mid-monolith' || b.id === 'ct-twr-core') {
        const band = new THREE.Mesh(unitBoxGeo, amberBandMat);
        band.position.set(b.x, b.y + b.h - 0.55, b.z);
        band.scale.set(b.w + 0.16, 0.36, b.d + 0.16);
        cg.add(band);
      }
      if (b.mat === 'deck' && b.h <= 0.5 && b.w >= 12) {
        const fascia = new THREE.Mesh(unitBoxGeo, capMat);
        fascia.position.set(b.x, b.y + b.h - 0.075, b.z);
        fascia.scale.set(b.w + 0.14, 0.12, b.d + 0.14);
        cg.add(fascia);
      }
    }

    // Walkable ramps
    for (let i = 0; i < data.ramps.length; i++) {
      cg.add(buildRampInstance(data.ramps[i], shadowCasters));
    }

    // Multi-part stylized Mediterranean trees sharing cached geometries
    for (let i = 0; i < data.trees.length; i++) {
      const t = data.trees[i];
      const tg = new THREE.Group();
      if (t.kind === 'cypress') {
        const tr = new THREE.Mesh(cTrunkGeo, trunkMat);
        tr.position.y = 0.65;
        const c1 = new THREE.Mesh(cTier1Geo, cypressMat);
        c1.position.y = 2.6;
        const c2 = new THREE.Mesh(cTier2Geo, cypressTopMat);
        c2.position.y = 4.3;
        tg.add(tr, c1, c2);
        if (!isSoftwareGl) shadowCasters.push(c1);
      } else {
        const tr = new THREE.Mesh(oTrunkGeo, trunkMat);
        tr.position.y = 1.05;
        const cr1 = new THREE.Mesh(oCrownGeo, oliveMat);
        cr1.position.set(0, 2.85, 0);
        cr1.scale.set(1.25, 0.82, 1.18);
        const cr2 = new THREE.Mesh(oCrownGeo, cypressTopMat);
        cr2.position.set(0.62, 2.65, -0.32);
        cr2.scale.set(0.82, 0.7, 0.82);
        tg.add(tr, cr1, cr2);
        if (!isSoftwareGl) shadowCasters.push(cr1);
      }
      tg.position.set(t.x, t.y, t.z);
      tg.scale.setScalar(t.scale);
      cg.add(tg);
    }

    // Center plaza ring accent lives on the central chunk (4,4), layered cleanly above plaza & roads
    if (data.cx === 4 && data.cz === 4) {
      for (const zOff of [-16.2, 16.2]) {
        const lane = new THREE.Mesh(unitPlaneGeo, plazaLaneMat);
        lane.rotation.x = -Math.PI / 2;
        lane.position.set(0, 0.075, zOff);
        lane.scale.set(18, 0.36, 1);
        cg.add(lane);
      }
    }

    return { group: cg, shadowCasters, mounted: false, shadowsEnabled: false };
  };

  let lastCenterCx = -999;
  let lastCenterCz = -999;
  let lastShadowSnapX = -999;
  let lastShadowSnapZ = -999;
  let lastStats: StreamingStats = { activeChunks: 0, totalChunks: TOTAL_CHUNKS, currentZone: 'Vanguard Town' };

  const updateStreaming = (focusX: number, focusZ: number, force = false): StreamingStats => {
    // Keep sky dome centered on camera so horizon never clips across 480m travel
    sky.position.set(focusX, 0, focusZ);

    // Track tight directional shadow frustum around the player snapped to 4m increments to prevent shadow swimming
    if (!isSoftwareGl) {
      const snapX = Math.round(focusX / 4) * 4;
      const snapZ = Math.round(focusZ / 4) * 4;
      if (snapX !== lastShadowSnapX || snapZ !== lastShadowSnapZ) {
        lastShadowSnapX = snapX;
        lastShadowSnapZ = snapZ;
        sun.position.set(snapX + sunOffset.x, sunOffset.y, snapZ + sunOffset.z);
        sun.target.position.set(snapX, 0, snapZ);
        sun.target.updateMatrixWorld();
      }
    }

    const cx = worldToChunkCoord(focusX);
    const cz = worldToChunkCoord(focusZ);
    const currentZone = getZoneNameAt(focusX, focusZ);

    if (!force && cx === lastCenterCx && cz === lastCenterCz) {
      if (lastStats.currentZone !== currentZone) {
        lastStats = { ...lastStats, currentZone };
      }
      return lastStats;
    }

    lastCenterCx = cx;
    lastCenterCz = cz;

    let activeCount = 0;
    for (let z = 0; z < CHUNKS_PER_AXIS; z++) {
      for (let x = 0; x < CHUNKS_PER_AXIS; x++) {
        const idx = chunkIndex(x, z);
        const dist = Math.max(Math.abs(x - cx), Math.abs(z - cz));
        const shouldMount = dist <= CHUNK_LOAD_RADIUS;
        let entry = chunkEntries[idx];

        if (shouldMount) {
          if (!entry) {
            entry = buildChunkEntry(RENDER_CHUNKS[idx]);
            chunkEntries[idx] = entry;
          }
          if (!entry.mounted) {
            chunkContainer.add(entry.group);
            entry.mounted = true;
          }
          // Only cast dynamic directional shadows from nearby 3x3 chunks inside the sun frustum
          const wantShadows = !isSoftwareGl && dist <= 1;
          if (entry.shadowsEnabled !== wantShadows) {
            entry.shadowsEnabled = wantShadows;
            for (let i = 0; i < entry.shadowCasters.length; i++) {
              entry.shadowCasters[i].castShadow = wantShadows;
            }
          }
          activeCount++;
        } else if (entry && entry.mounted) {
          chunkContainer.remove(entry.group);
          entry.mounted = false;
        }
      }
    }

    lastStats = { activeChunks: activeCount, totalChunks: TOTAL_CHUNKS, currentZone };
    return lastStats;
  };

  // Mount initial central sector around origin
  updateStreaming(0, 0, true);
  scene.add(group);

  void CHUNK_SIZE;

  return {
    group,
    textures,
    updateStreaming,
    dispose: () => {
      sky.geometry.dispose();
      (sky.material as THREE.Material).dispose();
      outerGround.geometry.dispose();
      townFloor.geometry.dispose();
      skylineMat.dispose();
      for (const g of sharedGeos) g.dispose();
      for (const m of sharedMats) m.dispose();
      roadXTex.dispose();
      textures.dispose();
      scene.remove(group);
    },
  };
}
