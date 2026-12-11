import * as THREE from 'three';

export const STAGING_CABIN_Y = 172;
export const STAGING_HALF_W = 2.05;
export const STAGING_HALF_L = 14.4;

export interface StagingCabinVisual {
  group: THREE.Group;
  setVisible: (visible: boolean) => void;
  update: (time: number, remainingSec: number) => void;
  dispose: () => void;
}

/**
 * Enclosed tactical cargo aircraft interior used during the 20-second
 * pre-match Ranked Battle Royale staging countdown.
 */
export function createStagingCabinVisual(scene: THREE.Scene): StagingCabinVisual {
  const group = new THREE.Group();
  group.position.set(0, STAGING_CABIN_Y, 0);
  group.visible = false;

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const floorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.78, metalness: 0.35 }));
  const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x363f4a, roughness: 0.72, metalness: 0.42 }));
  const ribMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1d232b, roughness: 0.55, metalness: 0.6 }));
  const benchMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b3d30, roughness: 0.86, metalness: 0.1 }));
  const stripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.4,
      metalness: 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const ceilingLightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffe4b5 }));
  const statusLightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const windowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x8ec5e8 }));

  const W = 9.0;
  const H = 4.4;
  const L = 34.0;

  // Cargo deck floor
  const floor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(W, 0.3, L)), floorMat);
  floor.position.set(0, -0.15, 0);
  group.add(floor);

  // Center hazard aisle guide strips
  const stripeGeo = trackGeo(new THREE.PlaneGeometry(0.18, L - 2.4));
  for (const sx of [-1.25, 1.25]) {
    const s = new THREE.Mesh(stripeGeo, stripeMat);
    s.rotation.x = -Math.PI / 2;
    s.position.set(sx, 0.015, 0);
    group.add(s);
  }

  // Side fuselage bulkheads + ceiling
  const sideGeo = trackGeo(new THREE.BoxGeometry(0.28, H, L));
  const leftWall = new THREE.Mesh(sideGeo, wallMat);
  leftWall.position.set(-W * 0.5, H * 0.5, 0);
  const rightWall = new THREE.Mesh(sideGeo, wallMat);
  rightWall.position.set(W * 0.5, H * 0.5, 0);
  const ceiling = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(W, 0.28, L)), wallMat);
  ceiling.position.set(0, H, 0);
  group.add(leftWall, rightWall, ceiling);

  // Front cockpit bulkhead (-Z) and rear jump ramp door (+Z)
  const frontWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(W, H, 0.35)), ribMat);
  frontWall.position.set(0, H * 0.5, -L * 0.5);
  const rampDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(W - 0.8, H - 0.4, 0.35)), ribMat);
  rampDoor.position.set(0, H * 0.5, L * 0.5);
  group.add(frontWall, rampDoor);

  // Cockpit slit window glowing with daylight sky
  const cockpitGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.4, 0.72)), windowMat);
  cockpitGlass.position.set(0, 2.55, -L * 0.5 + 0.19);
  group.add(cockpitGlass);

  // Structural arched ribs & porthole windows along length
  const ribPostGeo = trackGeo(new THREE.BoxGeometry(0.26, H, 0.28));
  const ribBeamGeo = trackGeo(new THREE.BoxGeometry(W, 0.3, 0.28));
  const portGeo = trackGeo(new THREE.CircleGeometry(0.28, 12));
  for (let z = -14.0; z <= 14.0; z += 3.5) {
    const lp = new THREE.Mesh(ribPostGeo, ribMat);
    lp.position.set(-W * 0.5 + 0.22, H * 0.5, z);
    const rp = new THREE.Mesh(ribPostGeo, ribMat);
    rp.position.set(W * 0.5 - 0.22, H * 0.5, z);
    const beam = new THREE.Mesh(ribBeamGeo, ribMat);
    beam.position.set(0, H - 0.18, z);
    group.add(lp, rp, beam);

    if (z < 12) {
      const lw = new THREE.Mesh(portGeo, windowMat);
      lw.rotation.y = Math.PI / 2;
      lw.position.set(-W * 0.5 + 0.16, 2.2, z + 1.75);
      const rw = new THREE.Mesh(portGeo, windowMat);
      rw.rotation.y = -Math.PI / 2;
      rw.position.set(W * 0.5 - 0.16, 2.2, z + 1.75);
      group.add(lw, rw);
    }
  }

  // Side paratrooper jump benches
  const benchGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.12, L - 3.6));
  const leftBench = new THREE.Mesh(benchGeo, benchMat);
  leftBench.position.set(-W * 0.5 + 0.62, 0.56, 0);
  const rightBench = new THREE.Mesh(benchGeo, benchMat);
  rightBench.position.set(W * 0.5 - 0.62, 0.56, 0);
  group.add(leftBench, rightBench);

  // Overhead cabin light strips
  const lightBarGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.08, 2.4));
  for (let z = -12.0; z <= 12.0; z += 4.8) {
    const bar = new THREE.Mesh(lightBarGeo, ceilingLightMat);
    bar.position.set(0, H - 0.18, z);
    group.add(bar);
  }

  // Rear jump-signal light bar (shifts crimson -> amber -> green as countdown reaches 0)
  const signalBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.24, 0.14)), statusLightMat);
  signalBar.position.set(0, H - 0.72, L * 0.5 - 0.22);
  group.add(signalBar);

  // Interior point lights along the enlarged fuselage so all 50 customized avatars read crisply
  const lightFront = new THREE.PointLight(0xffe7c2, 20, 26, 1.35);
  lightFront.position.set(0, 3.7, -9.8);
  const lightMid = new THREE.PointLight(0xfff0d4, 18, 24, 1.35);
  lightMid.position.set(0, 3.7, 0);
  const lightRear = new THREE.PointLight(0xffb48a, 18, 26, 1.35);
  lightRear.position.set(0, 3.7, 9.8);
  group.add(lightFront, lightMid, lightRear);

  scene.add(group);

  return {
    group,
    setVisible: (v) => {
      group.visible = v;
    },
    update: (time, remainingSec) => {
      if (!group.visible) return;
      const pulse = 0.7 + 0.3 * Math.sin(time * (remainingSec <= 5 ? 10 : 3.2));
      if (remainingSec <= 2) {
        statusLightMat.color.setHex(0x22c55e);
        lightRear.color.setHex(0x6ee7b7);
      } else if (remainingSec <= 6) {
        statusLightMat.color.setHex(0xf59e0b);
        lightRear.color.setHex(0xfcd34d);
      } else {
        statusLightMat.color.setHex(0xef4444);
        lightRear.color.setHex(0xffb48a);
      }
      lightRear.intensity = 13 + pulse * 6;
    },
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      scene.remove(group);
    },
  };
}

export interface VictoryFxVisual {
  group: THREE.Group;
  setActive: (active: boolean, x?: number, y?: number, z?: number) => void;
  update: (time: number, dt: number) => void;
  dispose: () => void;
}

/**
 * Golden halo ring and swirling celebratory confetti burst orbiting the
 * winning character during the "Booyah / النصر!" Victory Dance.
 */
export function createVictoryFxVisual(scene: THREE.Scene): VictoryFxVisual {
  const group = new THREE.Group();
  group.visible = false;

  const ringGeo = new THREE.RingGeometry(0.92, 1.24, 40);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);

  const outerRingGeo = new THREE.RingGeometry(1.52, 1.66, 40);
  const outerRingMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = 0.085;
  group.add(outerRing);

  const beamGeo = new THREE.CylinderGeometry(1.18, 1.32, 8.5, 24, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = 4.25;
  group.add(beam);

  const confettiGeo = new THREE.PlaneGeometry(0.11, 0.19);
  const palette = [0xf59e0b, 0xef4444, 0xfef08a, 0x38bdf8, 0x22c55e, 0xffffff];
  const confettiMats = palette.map(
    (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }),
  );
  const pieces: { mesh: THREE.Mesh; radius: number; speed: number; phase: number; rise: number; y: number }[] = [];
  for (let i = 0; i < 48; i++) {
    const mesh = new THREE.Mesh(confettiGeo, confettiMats[i % confettiMats.length]);
    const radius = 0.75 + (i % 7) * 0.24;
    const speed = 1.2 + (i % 5) * 0.36;
    const phase = (i / 48) * Math.PI * 2;
    const rise = 0.95 + (i % 4) * 0.34;
    const y = (i / 48) * 3.6;
    group.add(mesh);
    pieces.push({ mesh, radius, speed, phase, rise, y });
  }

  scene.add(group);

  return {
    group,
    setActive: (active, x = 0, y = 0, z = 0) => {
      group.visible = active;
      if (active) {
        group.position.set(x, y, z);
      }
    },
    update: (time, dt) => {
      if (!group.visible) return;
      const pulse = 1 + Math.sin(time * 5.2) * 0.06;
      ring.scale.setScalar(pulse);
      outerRing.scale.setScalar(1 + Math.cos(time * 3.8) * 0.09);
      beamMat.opacity = 0.1 + 0.05 * Math.sin(time * 4.0);
      for (const p of pieces) {
        p.y += p.rise * dt;
        if (p.y > 3.8) p.y = 0.15;
        const a = p.phase + time * p.speed;
        p.mesh.position.set(Math.cos(a) * p.radius, p.y, Math.sin(a) * p.radius);
        p.mesh.rotation.set(time * 4.5 + p.phase, time * 6.2, p.phase);
      }
    },
    dispose: () => {
      ringGeo.dispose();
      ringMat.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      confettiGeo.dispose();
      for (const m of confettiMats) m.dispose();
      scene.remove(group);
    },
  };
}
