import * as THREE from 'three';
import type { TexturePattern } from '../shared/types';

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function addFineGrain(ctx: CanvasRenderingContext2D, size: number, amount: number, seed: number) {
  const rand = seededNoise(seed);
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  maxAniso = 4,
  srgb = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

export interface ArenaTextures {
  ground: THREE.CanvasTexture;
  outerSand: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  concreteDark: THREE.CanvasTexture;
  plasterWarm: THREE.CanvasTexture;
  plasterSand: THREE.CanvasTexture;
  slate: THREE.CanvasTexture;
  steel: THREE.CanvasTexture;
  containerRust: THREE.CanvasTexture;
  containerBlue: THREE.CanvasTexture;
  containerOlive: THREE.CanvasTexture;
  crateWood: THREE.CanvasTexture;
  crateTactical: THREE.CanvasTexture;
  barrier: THREE.CanvasTexture;
  deck: THREE.CanvasTexture;
  ramp: THREE.CanvasTexture;
  planter: THREE.CanvasTexture;
  grassHill: THREE.CanvasTexture;
  rockCliff: THREE.CanvasTexture;
  road: THREE.CanvasTexture;
  buildPanel: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function buildContainerTex(baseHex: string, darkHex: string, maxAniso: number, seed: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  const ribs = 16;
  const ribW = 256 / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * ribW;
    ctx.fillStyle = 'rgba(255,255,255,0.11)';
    ctx.fillRect(x, 0, ribW * 0.28, 256);
    ctx.fillStyle = darkHex;
    ctx.fillRect(x + ribW * 0.55, 0, ribW * 0.34, 256);
  }
  // Top and bottom steel frame rails
  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, 256, 16);
  ctx.fillRect(0, 240, 256, 16);
  // Crisp white serial stripe
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.fillRect(22, 42, 68, 8);
  ctx.fillRect(22, 56, 36, 5);
  addFineGrain(ctx, 256, 16, seed);
  return finalizeTexture(c, 2, 1, maxAniso);
}

export function createArenaTextures(maxAniso: number): ArenaTextures {
  // 1. Courtyard stone paver / asphalt tile
  const [gC, gCtx] = makeCanvas(512);
  gCtx.fillStyle = '#b9b4ab';
  gCtx.fillRect(0, 0, 512, 512);
  const randG = seededNoise(11);
  const tile = 64;
  for (let y = 0; y < 512; y += tile) {
    for (let x = 0; x < 512; x += tile) {
      const shade = 176 + Math.floor((randG() - 0.5) * 14);
      gCtx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 10})`;
      gCtx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
    }
  }
  gCtx.strokeStyle = 'rgba(72, 68, 62, 0.35)';
  gCtx.lineWidth = 2;
  for (let i = 0; i <= 512; i += tile) {
    gCtx.beginPath();
    gCtx.moveTo(i, 0);
    gCtx.lineTo(i, 512);
    gCtx.stroke();
    gCtx.beginPath();
    gCtx.moveTo(0, i);
    gCtx.lineTo(512, i);
    gCtx.stroke();
  }
  // Subtle large expansion seam
  gCtx.strokeStyle = 'rgba(55, 52, 48, 0.5)';
  gCtx.lineWidth = 4;
  gCtx.strokeRect(2, 2, 508, 508);
  addFineGrain(gCtx, 512, 14, 12);
  const ground = finalizeTexture(gC, 22, 22, maxAniso);

  // 2. Outer terrain arid sand/concrete surround
  const [oC, oCtx] = makeCanvas(256);
  oCtx.fillStyle = '#c9beac';
  oCtx.fillRect(0, 0, 256, 256);
  const randO = seededNoise(19);
  for (let i = 0; i < 65; i++) {
    oCtx.fillStyle = randO() > 0.5 ? 'rgba(255,250,240,0.08)' : 'rgba(110,96,76,0.08)';
    oCtx.beginPath();
    oCtx.arc(randO() * 256, randO() * 256, 8 + randO() * 28, 0, Math.PI * 2);
    oCtx.fill();
  }
  addFineGrain(oCtx, 256, 18, 20);
  const outerSand = finalizeTexture(oC, 28, 28, maxAniso);

  // 3. Architectural board-formed concrete
  const [cC, cCtx] = makeCanvas(256);
  cCtx.fillStyle = '#9aa1a8';
  cCtx.fillRect(0, 0, 256, 256);
  cCtx.strokeStyle = 'rgba(52, 58, 66, 0.32)';
  cCtx.lineWidth = 2;
  for (let y = 0; y < 256; y += 64) {
    cCtx.strokeRect(0, y, 128, 64);
    cCtx.strokeRect(128, y, 128, 64);
    // Formwork tie holes
    cCtx.fillStyle = 'rgba(44, 49, 56, 0.45)';
    for (const tx of [24, 104, 152, 232]) {
      cCtx.beginPath();
      cCtx.arc(tx, y + 32, 3, 0, Math.PI * 2);
      cCtx.fill();
    }
  }
  addFineGrain(cCtx, 256, 14, 31);
  const concrete = finalizeTexture(cC, 2, 1, maxAniso);

  // 4. Dark architectural concrete
  const [cdC, cdCtx] = makeCanvas(256);
  cdCtx.fillStyle = '#4e555e';
  cdCtx.fillRect(0, 0, 256, 256);
  cdCtx.strokeStyle = 'rgba(20, 24, 30, 0.42)';
  cdCtx.lineWidth = 2;
  for (let y = 0; y < 256; y += 64) {
    cdCtx.beginPath();
    cdCtx.moveTo(0, y);
    cdCtx.lineTo(256, y);
    cdCtx.stroke();
  }
  for (let x = 0; x < 256; x += 128) {
    cdCtx.beginPath();
    cdCtx.moveTo(x, 0);
    cdCtx.lineTo(x, 256);
    cdCtx.stroke();
  }
  addFineGrain(cdCtx, 256, 15, 37);
  const concreteDark = finalizeTexture(cdC, 2, 1, maxAniso);

  // 5. Warm sunlit limestone plaster
  const [pwC, pwCtx] = makeCanvas(256);
  pwCtx.fillStyle = '#ddd3c2';
  pwCtx.fillRect(0, 0, 256, 256);
  pwCtx.fillStyle = 'rgba(130, 114, 92, 0.14)';
  pwCtx.fillRect(0, 224, 256, 32); // lower weathering strip
  pwCtx.strokeStyle = 'rgba(120, 106, 86, 0.18)';
  pwCtx.lineWidth = 2;
  pwCtx.strokeRect(0, 0, 256, 128);
  pwCtx.strokeRect(0, 128, 256, 128);
  addFineGrain(pwCtx, 256, 16, 43);
  const plasterWarm = finalizeTexture(pwC, 2, 1, maxAniso);

  // 6. Sandstone plaster (South Bastion warm differentiation for instant map callout read)
  const [psC, psCtx] = makeCanvas(256);
  psCtx.fillStyle = '#cfbda5';
  psCtx.fillRect(0, 0, 256, 256);
  psCtx.fillStyle = 'rgba(105, 86, 62, 0.16)';
  psCtx.fillRect(0, 220, 256, 36);
  psCtx.fillStyle = 'rgba(180, 108, 48, 0.22)';
  psCtx.fillRect(0, 18, 256, 12); // architectural trim band
  addFineGrain(psCtx, 256, 16, 47);
  const plasterSand = finalizeTexture(psC, 2, 1, maxAniso);

  // 7. Slate panel cladding
  const [slC, slCtx] = makeCanvas(256);
  slCtx.fillStyle = '#36414f';
  slCtx.fillRect(0, 0, 256, 256);
  slCtx.strokeStyle = 'rgba(15, 20, 28, 0.5)';
  slCtx.lineWidth = 3;
  for (let x = 0; x < 256; x += 64) {
    slCtx.strokeRect(x, 0, 64, 128);
    slCtx.strokeRect(x, 128, 64, 128);
  }
  addFineGrain(slCtx, 256, 12, 53);
  const slate = finalizeTexture(slC, 2, 1, maxAniso);

  // 8. Brushed industrial steel deck
  const [stC, stCtx] = makeCanvas(256);
  stCtx.fillStyle = '#5b6673';
  stCtx.fillRect(0, 0, 256, 256);
  stCtx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      stCtx.fillRect(x + 8, y + 14, 14, 4);
      stCtx.fillRect(x + 20, y + 4, 4, 14);
    }
  }
  stCtx.strokeStyle = 'rgba(20,25,32,0.38)';
  stCtx.lineWidth = 3;
  stCtx.strokeRect(1, 1, 254, 254);
  addFineGrain(stCtx, 256, 10, 59);
  const steel = finalizeTexture(stC, 3, 3, maxAniso);

  // 9. Shipping containers
  const containerRust = buildContainerTex('#b45435', 'rgba(65, 24, 12, 0.45)', maxAniso, 61);
  const containerBlue = buildContainerTex('#325b80', 'rgba(14, 30, 48, 0.45)', maxAniso, 67);
  const containerOlive = buildContainerTex('#4d6047', 'rgba(24, 34, 20, 0.45)', maxAniso, 71);

  // 10. Wooden supply crate
  const [cwC, cwCtx] = makeCanvas(256);
  cwCtx.fillStyle = '#a98455';
  cwCtx.fillRect(0, 0, 256, 256);
  cwCtx.strokeStyle = '#6f522e';
  cwCtx.lineWidth = 4;
  for (let y = 24; y < 232; y += 34) {
    cwCtx.beginPath();
    cwCtx.moveTo(22, y);
    cwCtx.lineTo(234, y);
    cwCtx.stroke();
  }
  // Diagonal brace
  cwCtx.fillStyle = '#977246';
  cwCtx.save();
  cwCtx.translate(128, 128);
  cwCtx.rotate(Math.PI / 4);
  cwCtx.fillRect(-130, -14, 260, 28);
  cwCtx.strokeRect(-130, -14, 260, 28);
  cwCtx.restore();
  // Perimeter frame
  cwCtx.fillStyle = '#8b683e';
  cwCtx.fillRect(0, 0, 256, 24);
  cwCtx.fillRect(0, 232, 256, 24);
  cwCtx.fillRect(0, 0, 24, 256);
  cwCtx.fillRect(232, 0, 24, 256);
  cwCtx.strokeRect(2, 2, 252, 252);
  addFineGrain(cwCtx, 256, 18, 73);
  const crateWood = finalizeTexture(cwC, 1, 1, maxAniso);

  // 11. Ribbed tactical equipment case
  const [ctC, ctCtx] = makeCanvas(256);
  ctCtx.fillStyle = '#3b454e';
  ctCtx.fillRect(0, 0, 256, 256);
  ctCtx.fillStyle = '#2b333a';
  for (let x = 28; x < 228; x += 28) {
    ctCtx.fillRect(x, 34, 14, 188);
  }
  ctCtx.strokeStyle = '#1b2026';
  ctCtx.lineWidth = 14;
  ctCtx.strokeRect(7, 7, 242, 242);
  ctCtx.fillStyle = '#d97706';
  ctCtx.fillRect(36, 118, 184, 18);
  addFineGrain(ctCtx, 256, 10, 79);
  const crateTactical = finalizeTexture(ctC, 1, 1, maxAniso);

  // 12. Concrete barrier with subtle amber hazard stripe
  const [bC, bCtx] = makeCanvas(256);
  bCtx.fillStyle = '#8c9299';
  bCtx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = '#2d333b';
  bCtx.fillRect(0, 26, 256, 34);
  bCtx.fillStyle = '#d97706';
  for (let x = -64; x < 320; x += 44) {
    bCtx.beginPath();
    bCtx.moveTo(x, 60);
    bCtx.lineTo(x + 22, 60);
    bCtx.lineTo(x + 40, 26);
    bCtx.lineTo(x + 18, 26);
    bCtx.closePath();
    bCtx.fill();
  }
  addFineGrain(bCtx, 256, 18, 83);
  const barrier = finalizeTexture(bC, 2, 1, maxAniso);

  // 13. Upper terrace deck tile
  const [dC, dCtx] = makeCanvas(256);
  dCtx.fillStyle = '#a9aeb3';
  dCtx.fillRect(0, 0, 256, 256);
  dCtx.strokeStyle = 'rgba(54, 60, 68, 0.34)';
  dCtx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    dCtx.beginPath();
    dCtx.moveTo(i, 0);
    dCtx.lineTo(i, 256);
    dCtx.stroke();
    dCtx.beginPath();
    dCtx.moveTo(0, i);
    dCtx.lineTo(256, i);
    dCtx.stroke();
  }
  addFineGrain(dCtx, 256, 12, 89);
  const deck = finalizeTexture(dC, 4, 3, maxAniso);

  // 14. Anti-slip ramp treads
  const [rC, rCtx] = makeCanvas(256);
  rCtx.fillStyle = '#6f7782';
  rCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = '#535b66';
  for (let y = 0; y < 256; y += 24) {
    rCtx.fillRect(0, y, 256, 10);
  }
  rCtx.fillStyle = 'rgba(245, 158, 11, 0.65)';
  rCtx.fillRect(0, 0, 12, 256);
  rCtx.fillRect(244, 0, 12, 256);
  addFineGrain(rCtx, 256, 10, 97);
  const ramp = finalizeTexture(rC, 1, 3, maxAniso);

  // 15. Planter limestone stone
  const [plC, plCtx] = makeCanvas(256);
  plCtx.fillStyle = '#c7bfb0';
  plCtx.fillRect(0, 0, 256, 256);
  plCtx.fillStyle = '#524436';
  plCtx.fillRect(0, 0, 256, 16);
  addFineGrain(plCtx, 256, 16, 101);
  const planter = finalizeTexture(plC, 2, 1, maxAniso);

  // 15b. Sunlit battle-royale grass/savanna hillside
  const [ghC, ghCtx] = makeCanvas(256);
  ghCtx.fillStyle = '#8d9b6e';
  ghCtx.fillRect(0, 0, 256, 256);
  const randGh = seededNoise(109);
  for (let i = 0; i < 90; i++) {
    ghCtx.fillStyle = randGh() > 0.5 ? 'rgba(110, 128, 82, 0.28)' : 'rgba(166, 158, 114, 0.24)';
    ghCtx.beginPath();
    ghCtx.arc(randGh() * 256, randGh() * 256, 6 + randGh() * 22, 0, Math.PI * 2);
    ghCtx.fill();
  }
  addFineGrain(ghCtx, 256, 18, 113);
  const grassHill = finalizeTexture(ghC, 3, 3, maxAniso);

  // 15c. Weathered limestone rock cliff / field boulders
  const [rkC, rkCtx] = makeCanvas(256);
  rkCtx.fillStyle = '#8b857b';
  rkCtx.fillRect(0, 0, 256, 256);
  rkCtx.strokeStyle = 'rgba(48, 44, 38, 0.35)';
  rkCtx.lineWidth = 3;
  for (let y = 32; y < 256; y += 52) {
    rkCtx.beginPath();
    rkCtx.moveTo(0, y);
    rkCtx.lineTo(86, y + 10);
    rkCtx.lineTo(174, y - 8);
    rkCtx.lineTo(256, y + 6);
    rkCtx.stroke();
  }
  addFineGrain(rkCtx, 256, 24, 127);
  const rockCliff = finalizeTexture(rkC, 2, 1, maxAniso);

  // 15d. Weathered urban asphalt highway
  const [rdC, rdCtx] = makeCanvas(256);
  rdCtx.fillStyle = '#3d434c';
  rdCtx.fillRect(0, 0, 256, 256);
  rdCtx.fillStyle = 'rgba(255,255,255,0.22)';
  rdCtx.fillRect(8, 0, 6, 256);
  rdCtx.fillRect(242, 0, 6, 256);
  rdCtx.fillStyle = '#e5a93c';
  rdCtx.fillRect(124, 18, 8, 84);
  rdCtx.fillRect(124, 148, 8, 84);
  addFineGrain(rdCtx, 256, 16, 131);
  const road = finalizeTexture(rdC, 1, 2, maxAniso);

  // 15e. Quick-build reinforced tactical wood/composite plank panel
  const [bpC, bpCtx] = makeCanvas(256);
  bpCtx.fillStyle = '#b48a58';
  bpCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    bpCtx.fillStyle = y % 64 === 0 ? '#a87f4f' : '#bc9361';
    bpCtx.fillRect(0, y, 256, 30);
    bpCtx.fillStyle = '#5e4326';
    bpCtx.fillRect(0, y + 30, 256, 2);
  }
  // Steel corner frame & diagonal cross strut
  bpCtx.strokeStyle = '#475569';
  bpCtx.lineWidth = 14;
  bpCtx.strokeRect(7, 7, 242, 242);
  bpCtx.lineWidth = 10;
  bpCtx.beginPath();
  bpCtx.moveTo(16, 240);
  bpCtx.lineTo(240, 16);
  bpCtx.stroke();
  addFineGrain(bpCtx, 256, 14, 137);
  const buildPanel = finalizeTexture(bpC, 1, 1, maxAniso);

  // 16. Soft radial contact shadow decal
  const [shC, shCtx] = makeCanvas(128);
  const grad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(10, 14, 20, 0.56)');
  grad.addColorStop(0.6, 'rgba(10, 14, 20, 0.24)');
  grad.addColorStop(1, 'rgba(10, 14, 20, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shC);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  const all = [
    ground,
    outerSand,
    concrete,
    concreteDark,
    plasterWarm,
    plasterSand,
    slate,
    steel,
    containerRust,
    containerBlue,
    containerOlive,
    crateWood,
    crateTactical,
    barrier,
    deck,
    ramp,
    planter,
    grassHill,
    rockCliff,
    road,
    buildPanel,
    contactShadow,
  ];

  return {
    ground,
    outerSand,
    concrete,
    concreteDark,
    plasterWarm,
    plasterSand,
    slate,
    steel,
    containerRust,
    containerBlue,
    containerOlive,
    crateWood,
    crateTactical,
    barrier,
    deck,
    ramp,
    planter,
    grassHill,
    rockCliff,
    road,
    buildPanel,
    contactShadow,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}

// --- Cached procedural textures for character body parts ---
const partTexCache = new Map<string, THREE.CanvasTexture>();

function mixHex(hexA: string, hexB: string, t: number): string {
  const c1 = new THREE.Color(hexA);
  const c2 = new THREE.Color(hexB);
  c1.lerp(c2, t);
  return `#${c1.getHexString()}`;
}

export function getPartPatternTexture(
  pattern: TexturePattern,
  color: string,
  accentColor: string,
): THREE.CanvasTexture | null {
  if (pattern === 'solid') return null;
  const key = `${pattern}|${color}|${accentColor}`;
  const cached = partTexCache.get(key);
  if (cached) return cached;

  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);

  const darkTone = mixHex(color, '#0f172a', 0.42);
  const lightTone = mixHex(color, '#f8fafc', 0.26);
  const rand = seededNoise(pattern.charCodeAt(0) * 97 + color.charCodeAt(1) * 13);

  if (pattern === 'urbanCamo' || pattern === 'woodlandCamo') {
    const palette =
      pattern === 'urbanCamo'
        ? [darkTone, lightTone, accentColor]
        : [darkTone, mixHex(color, '#22331d', 0.5), accentColor];
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = palette[i % palette.length];
      ctx.beginPath();
      const cx = rand() * size;
      const cy = rand() * size;
      const pts = 5 + Math.floor(rand() * 3);
      for (let p = 0; p < pts; p++) {
        const ang = (p / pts) * Math.PI * 2;
        const rad = 12 + rand() * 20;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (p === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  } else if (pattern === 'digital') {
    const cell = 16;
    const palette = [color, darkTone, lightTone, accentColor];
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const r = rand();
        const pick = r < 0.42 ? 0 : r < 0.7 ? 1 : r < 0.88 ? 2 : 3;
        ctx.fillStyle = palette[pick];
        ctx.fillRect(x, y, cell, cell);
      }
    }
  } else if (pattern === 'hexTech') {
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2;
    const r = 16;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    for (let row = -1; row < size / dy + 2; row++) {
      for (let col = -1; col < size / dx + 2; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
        ctx.beginPath();
        for (let s = 0; s < 6; s++) {
          const a = (Math.PI / 3) * s;
          const px = cx + Math.cos(a) * (r - 1.5);
          const py = cy + Math.sin(a) * (r - 1.5);
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = (row + col) % 3 === 0 ? darkTone : color;
        ctx.fill();
        ctx.stroke();
      }
    }
  } else if (pattern === 'stripes') {
    ctx.fillStyle = accentColor;
    for (let i = -size; i < size * 2; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 12, 0);
      ctx.lineTo(i - size + 12, size);
      ctx.lineTo(i - size, size);
      ctx.closePath();
      ctx.fill();
    }
  } else if (pattern === 'carbon') {
    const step = 8;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const alt = ((x + y) / step) % 2 === 0;
        ctx.fillStyle = alt ? darkTone : lightTone;
        ctx.fillRect(x, y, step, step * 0.5);
        ctx.fillStyle = alt ? color : darkTone;
        ctx.fillRect(x, y + step * 0.5, step, step * 0.5);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  // Cap cache size gently to prevent unbounded memory across color-picker drags
  if (partTexCache.size > 160) {
    const oldestKey = partTexCache.keys().next().value;
    if (oldestKey) {
      partTexCache.get(oldestKey)?.dispose();
      partTexCache.delete(oldestKey);
    }
  }
  partTexCache.set(key, tex);
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(8, 12, 18, 0.55)');
  grad.addColorStop(0.55, 'rgba(8, 12, 18, 0.24)');
  grad.addColorStop(1, 'rgba(8, 12, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
