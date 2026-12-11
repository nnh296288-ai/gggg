import * as THREE from 'three';

/**
 * Twin-turboprop military cargo transport aircraft used for Battle Royale drop flyovers.
 * Oriented so nose points toward -Z matching the global yaw convention.
 */
export class TransportPlaneVisual {
  public readonly root = new THREE.Group();
  private props: THREE.Mesh[] = [];
  private bayLightMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.56, metalness: 0.38 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0x2d3748, roughness: 0.65, metalness: 0.32 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.28 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.45, metalness: 0.72 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.14, metalness: 0.85 });
    const propMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.bayLightMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

    // Main cargo fuselage
    const body = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.4, 21), hullMat);
    this.root.add(body);

    const belly = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.1, 19.5), bellyMat);
    belly.position.set(0, -2.0, 0);
    this.root.add(belly);

    // Tapered forward nose cone
    const nose = new THREE.Mesh(new THREE.BoxGeometry(4.3, 3.3, 5.2), hullMat);
    nose.position.set(0, -0.35, -12.8);
    nose.rotation.x = 0.08;
    this.root.add(nose);

    const noseTip = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.0, 2.8), darkMat);
    noseTip.position.set(0, -0.75, -16.2);
    this.root.add(noseTip);

    // Cockpit wrap window
    const cockpit = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.25, 2.1), glassMat);
    cockpit.position.set(0, 0.85, -12.6);
    cockpit.rotation.x = -0.38;
    this.root.add(cockpit);

    // High-contrast signal amber squadron stripes
    const leftStripe = new THREE.Mesh(new THREE.BoxGeometry(5.32, 0.55, 16), stripeMat);
    leftStripe.position.set(0, 0.4, 0.5);
    this.root.add(leftStripe);

    // Open rear cargo jump ramp + glowing bay interior
    const bayGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.8), this.bayLightMat);
    bayGlow.position.set(0, -0.3, 10.56);
    this.root.add(bayGlow);

    const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.32, 4.4), bellyMat);
    ramp.position.set(0, -2.15, 12.4);
    ramp.rotation.x = -0.36;
    this.root.add(ramp);

    // Tail boom + stabilizers
    const tailBoom = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.4, 7.5), hullMat);
    tailBoom.position.set(0, 1.4, 13.6);
    tailBoom.rotation.x = 0.16;
    this.root.add(tailBoom);

    const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.65, 7.6, 5.2), hullMat);
    vStab.position.set(0, 5.8, 15.8);
    vStab.rotation.x = -0.26;
    this.root.add(vStab);

    const vStripe = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.1, 4.2), stripeMat);
    vStripe.position.set(0, 7.6, 16.3);
    this.root.add(vStripe);

    const hStab = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.48, 3.2), hullMat);
    hStab.position.set(0, 3.1, 16.6);
    this.root.add(hStab);

    // High-mounted transport wings
    const wing = new THREE.Mesh(new THREE.BoxGeometry(36, 0.72, 5.2), hullMat);
    wing.position.set(0, 2.15, -1.5);
    this.root.add(wing);

    // Wingtip amber/crimson navigation strobes
    const navLeft = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.9), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    navLeft.position.set(-18.1, 2.15, -2.0);
    const navRight = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.9), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    navRight.position.set(18.1, 2.15, -2.0);
    this.root.add(navLeft, navRight);

    // Twin twin-blade turboprop nacelles (4 engines total for heroic cargo silhouette)
    const propGeo = new THREE.CircleGeometry(1.95, 16);
    const bladeGeo = new THREE.BoxGeometry(3.65, 0.24, 0.08);
    for (const ex of [-11.4, -6.2, 6.2, 11.4]) {
      const nacelle = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.65, 5.4), darkMat);
      nacelle.position.set(ex, 1.45, -3.2);
      this.root.add(nacelle);

      const disc = new THREE.Mesh(propGeo, propMat);
      disc.position.set(ex, 1.45, -6.05);
      const bladeA = new THREE.Mesh(bladeGeo, darkMat);
      const bladeB = new THREE.Mesh(bladeGeo, darkMat);
      bladeB.rotation.z = Math.PI / 2;
      disc.add(bladeA, bladeB);
      this.root.add(disc);
      this.props.push(disc);
    }

    this.root.visible = false;
    scene.add(this.root);
  }

  public update(visible: boolean, x: number, y: number, z: number, yaw: number, dt: number, timeSec: number): void {
    this.root.visible = visible;
    if (!visible) return;
    this.root.position.set(x, y + Math.sin(timeSec * 1.4) * 0.45, z);
    this.root.rotation.set(0, yaw, Math.sin(timeSec * 0.85) * 0.025);
    for (let i = 0; i < this.props.length; i++) {
      this.props[i].rotation.z += dt * (i % 2 === 0 ? 28 : -28);
    }
    const pulse = 0.78 + Math.sin(timeSec * 4.5) * 0.22;
    this.bayLightMat.color.setRGB(pulse, pulse * 0.75, pulse * 0.18);
  }

  public dispose(): void {
    const mats = new Set<THREE.Material>();
    const geos = new Set<THREE.BufferGeometry>();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geos.add(obj.geometry);
        if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
        else mats.add(obj.material);
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    this.root.parent?.remove(this.root);
  }
}
