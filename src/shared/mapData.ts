import { BUILD_PIECE_SPECS, type BuiltStructure, type LootItem, type MatchMode } from './types.ts';
import { getWeaponDef, pickWeightedWeaponId } from './weapons.ts';

export type SurfaceMaterial =
  | 'concrete'
  | 'concreteDark'
  | 'plasterWarm'
  | 'plasterSand'
  | 'slate'
  | 'steel'
  | 'containerRust'
  | 'containerBlue'
  | 'containerOlive'
  | 'crateWood'
  | 'crateTactical'
  | 'barrier'
  | 'deck'
  | 'planter'
  | 'grassHill'
  | 'rockCliff'
  | 'road';

export interface MapBox {
  id: string;
  idx: number;
  /** Center X */
  x: number;
  /** Bottom Y (ground flush = 0) */
  y: number;
  /** Center Z */
  z: number;
  /** Full width (X) */
  w: number;
  /** Full height (Y) */
  h: number;
  /** Full depth (Z) */
  d: number;
  mat: SurfaceMaterial;
  radarKind?: 'wall' | 'deck' | 'cover' | 'container' | 'hill' | 'none';
}

export interface MapRamp {
  id: string;
  idx: number;
  x: number;
  z: number;
  w: number;
  d: number;
  yStart: number;
  yEnd: number;
  /** Direction along which elevation rises from yStart to yEnd */
  axis: 'x+' | 'x-' | 'z+' | 'z-';
  mat?: SurfaceMaterial;
}

export interface RoadSegment {
  x: number;
  z: number;
  w: number;
  d: number;
  axis: 'x' | 'z';
}

export interface TreeProp {
  x: number;
  y: number;
  z: number;
  scale: number;
  kind: 'cypress' | 'olive';
}

export interface MapZone {
  name: string;
  x: number;
  z: number;
  radius: number;
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface Waypoint {
  id: number;
  x: number;
  y: number;
  z: number;
  cover?: boolean;
  neighbors: number[];
}

export const ARENA_HALF_SIZE = 240; // Massive 480m x 480m battle-royale island
export const CHUNK_SIZE = 60; // 8x8 = 64 spatial streaming chunks
export const CHUNKS_PER_AXIS = (ARENA_HALF_SIZE * 2) / CHUNK_SIZE; // 8
export const TOTAL_CHUNKS = CHUNKS_PER_AXIS * CHUNKS_PER_AXIS; // 64
export const CHUNK_LOAD_RADIUS = 2; // Active 5x5 sector ring (~300m span around camera)

export const MAP_ZONES: MapZone[] = [
  { name: 'مدينة فانغارد', x: 0, z: 0, radius: 60 },
  { name: 'تلة برج الساعة', x: 0, z: -145, radius: 56 },
  { name: 'أرصفة الميناء', x: 0, z: 145, radius: 58 },
  { name: 'فلل التلال', x: -145, z: 0, radius: 58 },
  { name: 'حظائر المطار', x: 145, z: 0, radius: 58 },
  { name: 'مرتفعات الصنوبر', x: -142, z: -142, radius: 54 },
  { name: 'محطة الطاقة الشمسية', x: 142, z: -142, radius: 54 },
  { name: 'قرية الواحة', x: -142, z: 142, radius: 54 },
  { name: 'مصفاة الفولاذ', x: 142, z: 142, radius: 54 },
];

export function getZoneNameAt(x: number, z: number): string {
  let closest = 'المنطقة المفتوحة';
  let bestDistSq = Infinity;
  for (let i = 0; i < MAP_ZONES.length; i++) {
    const zInfo = MAP_ZONES[i];
    const dx = x - zInfo.x;
    const dz = z - zInfo.z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= zInfo.radius * zInfo.radius && dSq < bestDistSq) {
      bestDistSq = dSq;
      closest = zInfo.name;
    }
  }
  return closest;
}

export const MAP_ROADS: RoadSegment[] = [
  // Primary North-South arterial highway (connects Clocktower Ridge <-> Vanguard Town <-> Harbor Docks)
  { x: 0, z: -135, w: 12, d: 174, axis: 'z' },
  { x: 0, z: 135, w: 12, d: 174, axis: 'z' },
  // Primary East-West arterial highway (connects Hillside Villas <-> Vanguard Town <-> Airfield Hangars)
  { x: -135, z: 0, w: 174, d: 12, axis: 'x' },
  { x: 135, z: 0, w: 174, d: 12, axis: 'x' },
  // Central Plaza Ring Road around Vanguard Town
  { x: 0, z: -50, w: 112, d: 10, axis: 'x' },
  { x: 0, z: 50, w: 112, d: 10, axis: 'x' },
  { x: -50, z: 0, w: 10, d: 90, axis: 'z' },
  { x: 50, z: 0, w: 10, d: 90, axis: 'z' },
  // Outer Perimeter Ring Highway linking all 8 outer landmarks
  { x: 0, z: -194, w: 380, d: 10, axis: 'x' },
  { x: 0, z: 194, w: 380, d: 10, axis: 'x' },
  { x: -194, z: 0, w: 10, d: 378, axis: 'z' },
  { x: 194, z: 0, w: 10, d: 378, axis: 'z' },
];

export const MAP_BOXES: MapBox[] = [];
export const MAP_RAMPS: MapRamp[] = [];
export const MAP_TREES: TreeProp[] = [];

function addBox(
  id: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  mat: SurfaceMaterial,
  radarKind: MapBox['radarKind'] = 'wall',
) {
  MAP_BOXES.push({ id, idx: MAP_BOXES.length, x, y, z, w, h, d, mat, radarKind });
}

function addRamp(
  id: string,
  x: number,
  z: number,
  w: number,
  d: number,
  yStart: number,
  yEnd: number,
  axis: MapRamp['axis'],
  mat: SurfaceMaterial = 'concrete',
) {
  MAP_RAMPS.push({ id, idx: MAP_RAMPS.length, x, z, w, d, yStart, yEnd, axis, mat });
}

function addTree(x: number, y: number, z: number, scale: number, kind: 'cypress' | 'olive') {
  MAP_TREES.push({ x, y, z, scale, kind });
}

/** Helper to stamp a two-story enterable tactical building with rooftop parapet & exterior ramp */
function addTwoStoryBuilding(
  prefix: string,
  cx: number,
  baseY: number,
  cz: number,
  w: number,
  d: number,
  wallMat: SurfaceMaterial,
  rampSide: 'n' | 's' | 'e' | 'w',
) {
  const floorH = 3.8;
  const deckT = 0.45;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const doorGap = 3.8;

  // Second floor roof terrace
  addBox(`${prefix}-deck`, cx, baseY + floorH - deckT, cz, w, deckT, d, 'deck', 'deck');

  // Four ground walls with centered walk-through doors (E/W trimmed inside N/S thickness to prevent corner z-fighting)
  const wallT = 0.8;
  const segW = Math.max(1.8, (w - doorGap) * 0.5);
  const segD = Math.max(1.0, (d - doorGap) * 0.5 - wallT);
  addBox(`${prefix}-gn1`, cx - hw + segW * 0.5, baseY, cz - hd + wallT * 0.5, segW, floorH - deckT, wallT, wallMat, 'wall');
  addBox(`${prefix}-gn2`, cx + hw - segW * 0.5, baseY, cz - hd + wallT * 0.5, segW, floorH - deckT, wallT, wallMat, 'wall');
  addBox(`${prefix}-gs1`, cx - hw + segW * 0.5, baseY, cz + hd - wallT * 0.5, segW, floorH - deckT, wallT, wallMat, 'wall');
  addBox(`${prefix}-gs2`, cx + hw - segW * 0.5, baseY, cz + hd - wallT * 0.5, segW, floorH - deckT, wallT, wallMat, 'wall');
  addBox(`${prefix}-gw1`, cx - hw + wallT * 0.5, baseY, cz - hd + wallT + segD * 0.5, wallT, floorH - deckT, segD, wallMat, 'wall');
  addBox(`${prefix}-gw2`, cx - hw + wallT * 0.5, baseY, cz + hd - wallT - segD * 0.5, wallT, floorH - deckT, segD, wallMat, 'wall');
  addBox(`${prefix}-ge1`, cx + hw - wallT * 0.5, baseY, cz - hd + wallT + segD * 0.5, wallT, floorH - deckT, segD, wallMat, 'wall');
  addBox(`${prefix}-ge2`, cx + hw - wallT * 0.5, baseY, cz + hd - wallT - segD * 0.5, wallT, floorH - deckT, segD, wallMat, 'wall');

  // Interior cover crate
  addBox(`${prefix}-inc`, cx, baseY, cz, 1.8, 1.2, 1.4, 'crateWood', 'cover');

  // Roof parapets (leave ramp entrance open)
  const parY = baseY + floorH;
  if (rampSide !== 'n') addBox(`${prefix}-pn`, cx, parY, cz - hd + 0.25, w - 0.6, 1.05, 0.5, 'concrete', 'cover');
  if (rampSide !== 's') addBox(`${prefix}-ps`, cx, parY, cz + hd - 0.25, w - 0.6, 1.05, 0.5, 'concrete', 'cover');
  if (rampSide !== 'w') addBox(`${prefix}-pw`, cx - hw + 0.25, parY, cz, 0.5, 1.05, d - 0.6, 'concrete', 'cover');
  if (rampSide !== 'e') addBox(`${prefix}-pe`, cx + hw - 0.25, parY, cz, 0.5, 1.05, d - 0.6, 'concrete', 'cover');
  addBox(`${prefix}-rc`, cx - hw * 0.35, parY, cz - hd * 0.25, 1.7, 1.35, 1.7, 'crateTactical', 'cover');

  // Walkable exterior ramp leading cleanly to terrace
  const rLen = 9.2;
  const rW = 3.4;
  if (rampSide === 'n') addRamp(`${prefix}-rmp`, cx, cz - hd - rLen * 0.5, rW, rLen, baseY, parY, 'z+');
  else if (rampSide === 's') addRamp(`${prefix}-rmp`, cx, cz + hd + rLen * 0.5, rW, rLen, baseY, parY, 'z-');
  else if (rampSide === 'w') addRamp(`${prefix}-rmp`, cx - hw - rLen * 0.5, cz, rLen, rW, baseY, parY, 'x+');
  else addRamp(`${prefix}-rmp`, cx + hw + rLen * 0.5, cz, rLen, rW, baseY, parY, 'x-');
}

/** Helper to stamp a broad elevated battle-royale hill plateau with smooth 2-to-4 side ramps */
function addHillPlateau(
  prefix: string,
  cx: number,
  baseY: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  ramps: ('n' | 's' | 'e' | 'w')[],
) {
  addBox(`${prefix}-hill`, cx, baseY, cz, w, h, d, 'grassHill', 'hill');
  const rLen = Math.max(8, h * 3.1);
  const rW = Math.min(10, Math.min(w, d) * 0.36);
  const topY = baseY + h;
  for (const side of ramps) {
    if (side === 'n') addRamp(`${prefix}-rn`, cx, cz - d * 0.5 - rLen * 0.5, rW, rLen, baseY, topY, 'z+', 'grassHill');
    if (side === 's') addRamp(`${prefix}-rs`, cx, cz + d * 0.5 + rLen * 0.5, rW, rLen, baseY, topY, 'z-', 'grassHill');
    if (side === 'w') addRamp(`${prefix}-rw`, cx - w * 0.5 - rLen * 0.5, cz, rLen, rW, baseY, topY, 'x+', 'grassHill');
    if (side === 'e') addRamp(`${prefix}-re`, cx + w * 0.5 + rLen * 0.5, cz, rLen, rW, baseY, topY, 'x-', 'grassHill');
  }
}

/** Build the complete deterministic 480m x 480m Vanguard Island */
function populateWorld() {
  // =========================================================================
  // 1. CENTRAL ZONE: VANGUARD TOWN (preserves our classic dense urban arena!)
  // =========================================================================
  addBox('mid-plinth', 0, 0, 0, 14, 0.45, 14, 'deck', 'deck');
  addBox('mid-monolith', 0, 0.45, 0, 3.4, 3.8, 3.4, 'plasterWarm', 'wall');
  addBox('mid-bar-n', 0, 0.45, -5.8, 4.6, 1.15, 0.7, 'barrier', 'cover');
  addBox('mid-bar-s', 0, 0.45, 5.8, 4.6, 1.15, 0.7, 'barrier', 'cover');
  addBox('mid-bar-w', -5.8, 0.45, 0, 0.7, 1.15, 4.6, 'barrier', 'cover');
  addBox('mid-bar-e', 5.8, 0.45, 0, 0.7, 1.15, 4.6, 'barrier', 'cover');

  for (const [sx, sz, k] of [[-1, -1, 'crateTactical'], [1, -1, 'crateWood'], [-1, 1, 'crateWood'], [1, 1, 'crateTactical']] as const) {
    addBox(`mid-cw-${sx}${sz}`, sx * 12.5, 0, sz * 11.5, 4.2, 1.5, 0.85, 'concreteDark', 'cover');
    addBox(`mid-cc-${sx}${sz}`, sx * 14.2, 0, sz * 9.8, 1.6, 1.4, 1.6, k, 'cover');
  }

  // North Overlook Hall (2-level)
  addBox('n-deck', 0, 3.55, -27, 26, 0.45, 12, 'deck', 'deck');
  addBox('n-gf-fl', -8.5, 0, -21.5, 7.5, 3.55, 1.0, 'plasterWarm', 'wall');
  addBox('n-gf-fr', 8.5, 0, -21.5, 7.5, 3.55, 1.0, 'plasterWarm', 'wall');
  addBox('n-gf-bl', -9.5, 0, -32.5, 6.5, 3.55, 1.0, 'plasterWarm', 'wall');
  addBox('n-gf-br', 9.5, 0, -32.5, 6.5, 3.55, 1.0, 'plasterWarm', 'wall');
  addBox('n-gf-pil-l', -3.8, 0, -27, 1.2, 3.55, 1.2, 'concreteDark', 'wall');
  addBox('n-gf-pil-r', 3.8, 0, -27, 1.2, 3.55, 1.2, 'concreteDark', 'wall');
  addBox('n-gf-crate', 0, 0, -27, 2.2, 1.25, 1.4, 'crateTactical', 'cover');
  addBox('n-up-par-l', -8.6, 4.0, -21.3, 8.2, 1.1, 0.55, 'concrete', 'cover');
  addBox('n-up-par-c', 0, 4.0, -21.3, 4.4, 1.1, 0.55, 'concrete', 'cover');
  addBox('n-up-par-r', 8.6, 4.0, -21.3, 8.2, 1.1, 0.55, 'concrete', 'cover');
  addBox('n-up-back', 0, 4.0, -32.7, 14, 2.2, 0.65, 'slate', 'wall');
  addBox('n-up-col-l', -6.2, 4.0, -22.2, 0.75, 3.2, 0.75, 'slate', 'none');
  addBox('n-up-col-r', 6.2, 4.0, -22.2, 0.75, 3.2, 0.75, 'slate', 'none');
  addBox('n-up-canopy', 0, 7.2, -27.4, 14.5, 0.4, 11.4, 'concreteDark', 'none');
  addRamp('ramp-n-w', -17.8, -27, 9.6, 4.2, 0, 4.0, 'x+');
  addRamp('ramp-n-e', 17.8, -27, 9.6, 4.2, 0, 4.0, 'x-');

  // South Bastion Depot (2-level + sniper overwatch at y = 7.2)
  addBox('s-deck', 0, 3.55, 27, 26, 0.45, 12, 'deck', 'deck');
  addBox('s-gf-fl', -8.5, 0, 21.5, 7.5, 3.55, 1.0, 'plasterSand', 'wall');
  addBox('s-gf-fr', 8.5, 0, 21.5, 7.5, 3.55, 1.0, 'plasterSand', 'wall');
  addBox('s-gf-bl', -9.5, 0, 32.5, 6.5, 3.55, 1.0, 'plasterSand', 'wall');
  addBox('s-gf-br', 9.5, 0, 32.5, 6.5, 3.55, 1.0, 'plasterSand', 'wall');
  addBox('s-gf-pil-l', -3.8, 0, 27, 1.2, 3.55, 1.2, 'concreteDark', 'wall');
  addBox('s-gf-pil-r', 3.8, 0, 27, 1.2, 3.55, 1.2, 'concreteDark', 'wall');
  addBox('s-up-par-l', -8.6, 4.0, 21.3, 8.2, 1.1, 0.55, 'concrete', 'cover');
  addBox('s-up-par-c', 0, 4.0, 21.3, 4.4, 1.1, 0.55, 'concrete', 'cover');
  addBox('s-up-par-r', 8.6, 4.0, 21.3, 8.2, 1.1, 0.55, 'concrete', 'cover');
  addBox('s-twr-deck', 7.5, 6.8, 30.0, 8.6, 0.4, 6.2, 'steel', 'deck');
  addBox('s-twr-leg1', 3.6, 4.0, 27.3, 0.55, 2.8, 0.55, 'steel', 'none');
  addBox('s-twr-leg2', 11.4, 4.0, 27.3, 0.55, 2.8, 0.55, 'steel', 'none');
  addBox('s-twr-leg3', 3.6, 4.0, 32.7, 0.55, 2.8, 0.55, 'steel', 'none');
  addBox('s-twr-leg4', 11.4, 4.0, 32.7, 0.55, 2.8, 0.55, 'steel', 'none');
  addBox('s-twr-par-f', 7.5, 7.2, 27.15, 8.4, 1.08, 0.4, 'slate', 'cover');
  addRamp('ramp-s-w', -17.8, 27, 9.6, 4.2, 0, 4.0, 'x+');
  addRamp('ramp-s-e', 17.8, 27, 9.6, 4.2, 0, 4.0, 'x-');
  addRamp('ramp-s-twr', -1.4, 30.0, 9.2, 3.0, 4.0, 7.2, 'x+');

  // West Town Catwalk & Shipping Containers
  addBox('w-catwalk', -29.5, 3.35, 0, 6.8, 18 * 0 + 0.45, 18, 'steel', 'deck');
  addBox('w-cat-par', -26.35, 3.8, 0, 0.45, 1.05, 16.4, 'slate', 'cover');
  addBox('w-cont-1', -29.5, 0, -5.2, 3.4, 3.35, 7.4, 'containerRust', 'container');
  addBox('w-cont-2', -29.5, 0, 5.2, 3.4, 3.35, 7.4, 'containerBlue', 'container');
  addBox('w-cont-5', -20.5, 0, -1.5, 3.0, 2.9, 6.8, 'containerOlive', 'container');
  addRamp('ramp-w-n', -29.5, -13.8, 4.0, 9.6, 0, 3.8, 'z+');
  addRamp('ramp-w-s', -29.5, 13.8, 4.0, 9.6, 0, 3.8, 'z-');

  // East Town Gallery Arcade
  addBox('e-deck', 29.5, 3.55, 0, 10.5, 0.45, 22, 'deck', 'deck');
  addBox('e-wall-back', 34.2, 0, 0, 1.1, 4.0, 21.5, 'plasterWarm', 'wall');
  for (const cz of [-9.8, -3.2, 3.2, 9.8]) {
    addBox(`e-col-${cz}`, 24.8, 0, cz, 1.2, 3.55, 1.2, 'concrete', 'wall');
  }
  addBox('e-up-par-n', 24.5, 4.0, -7.0, 0.5, 1.1, 7.4, 'concrete', 'cover');
  addBox('e-up-par-s', 24.5, 4.0, 7.0, 0.5, 1.1, 7.4, 'concrete', 'cover');
  addBox('e-up-wall-c', 24.5, 4.0, 0, 0.65, 2.3, 3.6, 'slate', 'wall');
  addRamp('ramp-e-n', 29.5, -15.8, 4.4, 9.6, 0, 4.0, 'z+');
  addRamp('ramp-e-s', 29.5, 15.8, 4.4, 9.6, 0, 4.0, 'z-');

  // Corner planters around Central Plaza (with olive trees)
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    addBox(`c-pln-${sx}${sz}`, sx * 24, 0, sz * 38, 4.2, 0.9, 4.2, 'planter', 'cover');
    addTree(sx * 24, 0.9, sz * 38, 1.15, 'olive');
    addBox(`c-bar-${sx}${sz}`, sx * 37, 0, sz * 34, 6.0, 1.6, 1.1, 'barrier', 'cover');
  }

  // =========================================================================
  // 2. NORTH ZONE: CLOCKTOWER RIDGE (elevated landmark hill + tall tower)
  // =========================================================================
  addHillPlateau('ct-base', 0, 0, -145, 76, 3.2, 64, ['s', 'e', 'w', 'n']);
  // Iconic landmark clocktower (visible rising above horizon haze from mid!)
  addBox('ct-twr-core', 0, 3.2, -145, 10, 22, 10, 'plasterWarm', 'wall');
  addBox('ct-twr-band', 0, 20.5, -145, 10.6, 2.4, 10.6, 'slate', 'none');
  addBox('ct-twr-cap', 0, 25.2, -145, 11.4, 1.2, 11.4, 'concreteDark', 'none');
  addBox('ct-twr-spire', 0, 26.4, -145, 1.2, 6.5, 1.2, 'steel', 'none');
  // Two flanking lookout villas on the ridge
  addTwoStoryBuilding('ct-w', -24, 3.2, -138, 14, 12, 'plasterSand', 's');
  addTwoStoryBuilding('ct-e', 24, 3.2, -138, 14, 12, 'plasterSand', 's');
  addBox('ct-bar-1', 0, 3.2, -124, 10, 1.35, 0.9, 'barrier', 'cover');
  addBox('ct-c-1', -12, 3.2, -158, 3.4, 3.0, 8.2, 'containerBlue', 'container');
  addBox('ct-c-2', 12, 3.2, -158, 3.4, 3.0, 8.2, 'containerRust', 'container');
  addTree(-32, 3.2, -162, 1.4, 'cypress');
  addTree(32, 3.2, -162, 1.45, 'cypress');
  addTree(-15, 3.2, -122, 1.2, 'olive');
  addTree(15, 3.2, -122, 1.25, 'olive');

  // =========================================================================
  // 3. SOUTH ZONE: HARBOR CARGO DOCKS (shipping maze + overhead crane decks)
  // =========================================================================
  addBox('hb-pad', 0, 0, 145, 86, 0.35, 68, 'deck', 'deck');
  const contColors: SurfaceMaterial[] = ['containerRust', 'containerBlue', 'containerOlive'];
  let ci = 0;
  for (const rowX of [-30, -16, 16, 30]) {
    for (const rowZ of [126, 145, 164]) {
      const mat = contColors[ci++ % contColors.length];
      addBox(`hb-c-${ci}`, rowX, 0.35, rowZ, 3.6, 3.1, 10.5, mat, 'container');
      if (ci % 4 === 0) {
        addBox(`hb-c2-${ci}`, rowX, 3.45, rowZ, 3.5, 3.0, 10.2, contColors[(ci + 1) % 3], 'container');
      }
    }
  }
  // Elevated central crane bridge overlooking the docks
  addBox('hb-bridge', 0, 4.1, 145, 42, 0.45, 5.2, 'steel', 'deck');
  addBox('hb-b-par1', 0, 4.55, 142.65, 38, 1.05, 0.4, 'slate', 'cover');
  addBox('hb-b-par2', 0, 4.55, 147.35, 38, 1.05, 0.4, 'slate', 'cover');
  addRamp('hb-b-rw', -26.5, 145, 11, 4.4, 0.35, 4.55, 'x+', 'steel');
  addRamp('hb-b-re', 26.5, 145, 11, 4.4, 0.35, 4.55, 'x-', 'steel');
  addTwoStoryBuilding('hb-hq', 0, 0.35, 168, 18, 12, 'slate', 'n');
  addBox('hb-bar-n', -9, 0.35, 116, 6.2, 1.3, 0.85, 'barrier', 'cover');
  addBox('hb-bar-n2', 9, 0.35, 116, 6.2, 1.3, 0.85, 'barrier', 'cover');

  // =========================================================================
  // 4. WEST ZONE: HILLSIDE VILLAS (sunlit Mediterranean residential town)
  // =========================================================================
  addTwoStoryBuilding('hv-1', -132, 0, -24, 15, 13, 'plasterWarm', 'e');
  addTwoStoryBuilding('hv-2', -160, 0, -22, 14, 14, 'plasterSand', 's');
  addTwoStoryBuilding('hv-3', -132, 0, 24, 15, 13, 'plasterSand', 'e');
  addTwoStoryBuilding('hv-4', -160, 0, 22, 14, 14, 'plasterWarm', 'n');
  addBox('hv-fountain', -146, 0, 0, 6.4, 1.2, 6.4, 'planter', 'cover');
  addTree(-146, 1.2, 0, 1.45, 'olive');
  for (const [bx, bz] of [[-120, 0], [-146, -40], [-146, 40], [-174, 0]]) {
    addBox(`hv-w-${bx}-${bz}`, bx, 0, bz, 5.2, 1.5, 0.9, 'concrete', 'cover');
  }
  for (const [tx, tz] of [[-116, -28], [-116, 28], [-176, -34], [-176, 34], [-146, -15], [-146, 15]]) {
    addTree(tx, 0, tz, 1.25, 'cypress');
  }

  // =========================================================================
  // 5. EAST ZONE: AIRFIELD HANGARS (wide steel bays + radar watchtower)
  // =========================================================================
  addBox('af-apron', 145, 0, 0, 82, 0.25, 86, 'deck', 'deck');
  for (const hz of [-24, 24]) {
    const tag = hz < 0 ? 'n' : 's';
    addBox(`af-h-${tag}-w1`, 145, 0.25, hz - 10, 32, 6.8, 1.1, 'steel', 'wall');
    addBox(`af-h-${tag}-w2`, 145, 0.25, hz + 10, 32, 6.8, 1.1, 'steel', 'wall');
    addBox(`af-h-${tag}-roof`, 145, 7.05, hz, 33, 0.55, 21.5, 'slate', 'none');
    addBox(`af-h-${tag}-c1`, 139, 0.25, hz - 3, 2.6, 1.8, 2.6, 'crateTactical', 'cover');
    addBox(`af-h-${tag}-c2`, 151, 0.25, hz + 3, 2.8, 1.9, 2.2, 'crateWood', 'cover');
  }
  // Control tower between hangars (2 tiers with ramps)
  addBox('af-atc-d1', 168, 3.8, 0, 12, 0.45, 12, 'concreteDark', 'deck');
  addBox('af-atc-core', 170, 0.25, 0, 6.5, 3.8, 6.5, 'concrete', 'wall');
  addBox('af-atc-d2', 168, 7.4, 0, 10, 0.45, 10, 'steel', 'deck');
  addBox('af-atc-par', 163.25, 7.85, 0, 0.45, 1.1, 9.6, 'slate', 'cover');
  addRamp('af-atc-r1', 168, -11, 3.6, 10, 0.25, 4.25, 'z+', 'steel');
  addRamp('af-atc-r2', 168, 11, 3.6, 10, 4.25, 7.85, 'z-', 'steel');
  addBox('af-run-c1', 124, 0.25, -8, 3.4, 3.0, 7.8, 'containerOlive', 'container');
  addBox('af-run-c2', 124, 0.25, 8, 3.4, 3.0, 7.8, 'containerRust', 'container');

  // =========================================================================
  // 6. FOUR CORNER OUTPOSTS & ROLLING STEPPED HILLS
  // =========================================================================
  // NW: Pine Ridge double-tiered hill + stone watch bunker
  addHillPlateau('nw-h1', -142, 0, -142, 62, 3.0, 62, ['s', 'e']);
  addHillPlateau('nw-h2', -148, 3.0, -148, 30, 3.0, 30, ['s', 'e']);
  addBox('nw-bunk-l', -154, 6.0, -152, 8, 2.4, 1.1, 'concreteDark', 'wall');
  addBox('nw-bunk-r', -144, 6.0, -156, 1.1, 2.4, 8, 'concreteDark', 'wall');
  addBox('nw-crate', -148, 6.0, -148, 2.2, 1.5, 2.2, 'crateTactical', 'cover');
  for (const [tx, tz, y] of [
    [-124, -124, 3], [-164, -126, 3], [-126, -164, 3], [-112, -162, 0], [-168, -112, 0],
    [-104, -104, 0], [-118, -96, 0], [-96, -118, 0],
  ]) {
    addTree(tx, y, tz, 1.35 + ((Math.abs(tx) % 3) * 0.14), 'cypress');
  }

  // NE: Solar Relay Compound
  addTwoStoryBuilding('ne-ops', 142, 0, -142, 16, 14, 'concrete', 'w');
  for (const sx of [118, 128, 156, 166]) {
    addBox(`ne-pan-${sx}-1`, sx, 0, -122, 5.4, 1.65, 2.2, 'slate', 'cover');
    addBox(`ne-pan-${sx}-2`, sx, 0, -162, 5.4, 1.65, 2.2, 'slate', 'cover');
  }
  addTree(112, 0, -142, 1.2, 'olive');
  addTree(172, 0, -142, 1.25, 'olive');

  // SW: Oasis Village
  addTwoStoryBuilding('sw-v1', -132, 0, 134, 13, 12, 'plasterSand', 's');
  addTwoStoryBuilding('sw-v2', -154, 0, 152, 13, 12, 'plasterWarm', 'e');
  addBox('sw-hut', -154, 0, 132, 8.5, 3.0, 8.5, 'plasterSand', 'wall');
  addBox('sw-bar', -136, 0, 154, 6.8, 1.4, 1.0, 'barrier', 'cover');
  for (const [tx, tz] of [[-142, 142], [-118, 152], [-168, 142], [-140, 118]]) {
    addTree(tx, 0, tz, 1.38, 'olive');
  }

  // SE: Steel Refinery
  addBox('se-deck', 142, 3.6, 142, 28, 0.45, 28, 'steel', 'deck');
  addBox('se-par-n', 142, 4.05, 128.3, 22, 1.05, 0.45, 'slate', 'cover');
  addBox('se-par-w', 128.3, 4.05, 142, 0.45, 1.05, 22, 'slate', 'cover');
  addRamp('se-rn', 142, 123, 4.2, 10, 0, 4.05, 'z+', 'steel');
  addRamp('se-rw', 123, 142, 10, 4.2, 0, 4.05, 'x+', 'steel');
  addBox('se-silo1', 150, 0, 150, 6.2, 12, 6.2, 'concreteDark', 'wall');
  addBox('se-silo2', 134, 0, 150, 6.2, 9.5, 6.2, 'concreteDark', 'wall');
  addBox('se-cont', 138, 0, 135, 3.6, 3.2, 9.4, 'containerRust', 'container');

  // =========================================================================
  // 7. MID-FIELD ROLLING HILLS, ROADSIDE CHECKPOINTS & NATURAL TREES
  // =========================================================================
  addHillPlateau('mid-h-nw', -82, 0, -82, 28, 2.5, 24, ['e', 's']);
  addHillPlateau('mid-h-ne', 82, 0, -82, 28, 2.5, 24, ['w', 's']);
  addHillPlateau('mid-h-sw', -82, 0, 82, 28, 2.5, 24, ['e', 'n']);
  addHillPlateau('mid-h-se', 82, 0, 82, 28, 2.5, 24, ['w', 'n']);

  // Roadside tactical cover checkpoints between Central Town & Outer POIs
  for (const dist of [78, 104]) {
    addBox(`cp-n-${dist}`, -8.5, 0, -dist, 4.2, 1.35, 0.9, 'barrier', 'cover');
    addBox(`cp-nc-${dist}`, 8.8, 0, -dist + 6, 2.2, 1.5, 2.2, 'crateTactical', 'cover');
    addBox(`cp-s-${dist}`, 8.5, 0, dist, 4.2, 1.35, 0.9, 'barrier', 'cover');
    addBox(`cp-sc-${dist}`, -8.8, 0, dist - 6, 2.2, 1.5, 2.2, 'crateWood', 'cover');
    addBox(`cp-w-${dist}`, -dist, 0, 8.5, 0.9, 1.35, 4.2, 'barrier', 'cover');
    addBox(`cp-wc-${dist}`, -dist + 6, 0, -8.8, 2.2, 1.5, 2.2, 'crateWood', 'cover');
    addBox(`cp-e-${dist}`, dist, 0, -8.5, 0.9, 1.35, 4.2, 'barrier', 'cover');
    addBox(`cp-ec-${dist}`, dist - 6, 0, 8.8, 2.2, 1.5, 2.2, 'crateTactical', 'cover');
  }

  // Deterministic scattered hills boulders & Mediterranean tree groves across open fields
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 110; i++) {
    const tx = (rand() - 0.5) * 430;
    const tz = (rand() - 0.5) * 430;
    // Keep clear of primary highways and dense plaza cores
    if (Math.abs(tx) < 12 || Math.abs(tz) < 12) continue;
    if (Math.abs(Math.abs(tx) - 50) < 9 && Math.abs(tz) < 58) continue;
    if (Math.abs(Math.abs(tz) - 50) < 9 && Math.abs(tx) < 58) continue;
    if (Math.abs(Math.abs(tx) - 194) < 10 || Math.abs(Math.abs(tz) - 194) < 10) continue;
    if (Math.hypot(tx, tz) < 46) continue;
    if (Math.hypot(tx, tz + 145) < 44) continue;
    if (Math.hypot(tx, tz - 145) < 48) continue;
    if (Math.hypot(tx + 145, tz) < 44) continue;
    if (Math.hypot(tx - 145, tz) < 48) continue;
    if (Math.abs(Math.abs(tx) - 82) < 19 && Math.abs(Math.abs(tz) - 82) < 17) continue;
    if (Math.abs(Math.abs(tx) - 142) < 35 && Math.abs(Math.abs(tz) - 142) < 35) continue;

    if (i % 5 === 0) {
      const rw = 2.8 + rand() * 3.8;
      const rh = 1.6 + rand() * 2.4;
      addBox(`rock-${i}`, tx, 0, tz, rw, rh, rw * (0.75 + rand() * 0.45), 'rockCliff', 'cover');
    } else {
      addTree(tx, 0, tz, 1.0 + rand() * 0.65, rand() > 0.42 ? 'cypress' : 'olive');
    }
  }
}

populateWorld();

// =========================================================================
// SPATIAL CHUNK INDEXING (O(1) lookup for physics, raycasting & rendering)
// =========================================================================
export interface ChunkData {
  cx: number;
  cz: number;
  key: string;
  boxes: MapBox[];
  ramps: MapRamp[];
  trees: TreeProp[];
  roads: RoadSegment[];
}

export function worldToChunkCoord(val: number): number {
  const raw = Math.floor((val + ARENA_HALF_SIZE) / CHUNK_SIZE);
  return Math.max(0, Math.min(CHUNKS_PER_AXIS - 1, raw));
}

export function chunkIndex(cx: number, cz: number): number {
  return cz * CHUNKS_PER_AXIS + cx;
}

export const WORLD_CHUNKS: ChunkData[] = [];
/** Render ownership grid: each object is rendered strictly by its center chunk so nothing draws twice */
export const RENDER_CHUNKS: ChunkData[] = [];

for (let cz = 0; cz < CHUNKS_PER_AXIS; cz++) {
  for (let cx = 0; cx < CHUNKS_PER_AXIS; cx++) {
    const key = `${cx},${cz}`;
    WORLD_CHUNKS.push({ cx, cz, key, boxes: [], ramps: [], trees: [], roads: [] });
    RENDER_CHUNKS.push({ cx, cz, key, boxes: [], ramps: [], trees: [], roads: [] });
  }
}

for (const b of MAP_BOXES) {
  const minCx = worldToChunkCoord(b.x - b.w * 0.5 - 1.2);
  const maxCx = worldToChunkCoord(b.x + b.w * 0.5 + 1.2);
  const minCz = worldToChunkCoord(b.z - b.d * 0.5 - 1.2);
  const maxCz = worldToChunkCoord(b.z + b.d * 0.5 + 1.2);
  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      WORLD_CHUNKS[chunkIndex(cx, cz)].boxes.push(b);
    }
  }
  RENDER_CHUNKS[chunkIndex(worldToChunkCoord(b.x), worldToChunkCoord(b.z))].boxes.push(b);
}

for (const r of MAP_RAMPS) {
  const minCx = worldToChunkCoord(r.x - r.w * 0.5 - 1.2);
  const maxCx = worldToChunkCoord(r.x + r.w * 0.5 + 1.2);
  const minCz = worldToChunkCoord(r.z - r.d * 0.5 - 1.2);
  const maxCz = worldToChunkCoord(r.z + r.d * 0.5 + 1.2);
  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      WORLD_CHUNKS[chunkIndex(cx, cz)].ramps.push(r);
    }
  }
  RENDER_CHUNKS[chunkIndex(worldToChunkCoord(r.x), worldToChunkCoord(r.z))].ramps.push(r);
}

for (const t of MAP_TREES) {
  const tr = 0.28 * t.scale + 0.8;
  const minCx = worldToChunkCoord(t.x - tr);
  const maxCx = worldToChunkCoord(t.x + tr);
  const minCz = worldToChunkCoord(t.z - tr);
  const maxCz = worldToChunkCoord(t.z + tr);
  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      WORLD_CHUNKS[chunkIndex(cx, cz)].trees.push(t);
    }
  }
  RENDER_CHUNKS[chunkIndex(worldToChunkCoord(t.x), worldToChunkCoord(t.z))].trees.push(t);
}

for (const rd of MAP_ROADS) {
  // Slice long road strips into per-chunk slabs so distant road pixels unload cleanly with their chunk
  const minX = rd.x - rd.w * 0.5;
  const maxX = rd.x + rd.w * 0.5;
  const minZ = rd.z - rd.d * 0.5;
  const maxZ = rd.z + rd.d * 0.5;
  const minCx = worldToChunkCoord(minX);
  const maxCx = worldToChunkCoord(maxX);
  const minCz = worldToChunkCoord(minZ);
  const maxCz = worldToChunkCoord(maxZ);
  for (let cz = minCz; cz <= maxCz; cz++) {
    const cMinZ = -ARENA_HALF_SIZE + cz * CHUNK_SIZE;
    const cMaxZ = cMinZ + CHUNK_SIZE;
    const sz0 = Math.max(minZ, cMinZ);
    const sz1 = Math.min(maxZ, cMaxZ);
    if (sz1 - sz0 <= 0.1) continue;
    for (let cx = minCx; cx <= maxCx; cx++) {
      const cMinX = -ARENA_HALF_SIZE + cx * CHUNK_SIZE;
      const cMaxX = cMinX + CHUNK_SIZE;
      const sx0 = Math.max(minX, cMinX);
      const sx1 = Math.min(maxX, cMaxX);
      if (sx1 - sx0 <= 0.1) continue;
      RENDER_CHUNKS[chunkIndex(cx, cz)].roads.push({
        x: (sx0 + sx1) * 0.5,
        z: (sz0 + sz1) * 0.5,
        w: sx1 - sx0,
        d: sz1 - sz0,
        axis: rd.axis,
      });
    }
  }
}

/** 24 spawn points anchored across Vanguard Town & mid-island arteries for snappy initial combat */
export const SPAWN_POINTS: SpawnPoint[] = [
  // Vanguard Town (central action ring)
  { x: -36, y: 0, z: -38, yaw: -Math.PI * 0.75 },
  { x: 0, y: 0, z: -42, yaw: Math.PI },
  { x: 36, y: 0, z: -38, yaw: Math.PI * 0.75 },
  { x: -36, y: 0, z: 38, yaw: -Math.PI * 0.25 },
  { x: 0, y: 0, z: 42, yaw: 0 },
  { x: 36, y: 0, z: 38, yaw: Math.PI * 0.25 },
  { x: -41, y: 0, z: 0, yaw: -Math.PI * 0.5 },
  { x: 41, y: 0, z: 0, yaw: Math.PI * 0.5 },
  { x: -9.5, y: 4.0, z: -24.5, yaw: Math.PI },
  { x: -9.5, y: 4.0, z: 24.5, yaw: 0 },
  { x: 27.5, y: 4.0, z: 8, yaw: Math.PI * 0.5 },
  { x: -29.5, y: 3.8, z: 0, yaw: -Math.PI * 0.5 },
  // Outer road approaches & major battle-royale landmarks
  { x: 0, y: 0, z: -72, yaw: Math.PI },
  { x: 0, y: 0, z: 72, yaw: 0 },
  { x: -72, y: 0, z: 0, yaw: -Math.PI * 0.5 },
  { x: 72, y: 0, z: 0, yaw: Math.PI * 0.5 },
  { x: -16, y: 3.2, z: -126, yaw: Math.PI },
  { x: 18, y: 3.2, z: -126, yaw: Math.PI },
  { x: 0, y: 0.35, z: 120, yaw: 0 },
  { x: -120, y: 0, z: -10, yaw: -Math.PI * 0.5 },
  { x: 118, y: 0.25, z: 0, yaw: Math.PI * 0.5 },
  { x: -82, y: 2.5, z: -82, yaw: -Math.PI * 0.75 },
  { x: 82, y: 2.5, z: -82, yaw: Math.PI * 0.75 },
  { x: 82, y: 2.5, z: 82, yaw: Math.PI * 0.25 },
];

/** Connected waypoint graph linking Vanguard Town, arterial highways, and outer landmarks */
export const WAYPOINTS: Waypoint[] = [
  // Central Plaza & town ring (0..11)
  { id: 0, x: 0, y: 0.45, z: -9, neighbors: [1, 3, 4] },
  { id: 1, x: 9.5, y: 0, z: 0, neighbors: [0, 2, 7] },
  { id: 2, x: 0, y: 0.45, z: 9, neighbors: [1, 3, 5] },
  { id: 3, x: -9.5, y: 0, z: 0, neighbors: [0, 2, 6] },
  { id: 4, x: 0, y: 0, z: -18, cover: true, neighbors: [0, 8, 9, 12] },
  { id: 5, x: 0, y: 0, z: 18, cover: true, neighbors: [2, 10, 11, 13] },
  { id: 6, x: -17.5, y: 0, z: 0, cover: true, neighbors: [3, 8, 10, 14] },
  { id: 7, x: 19.5, y: 0, z: 0, cover: true, neighbors: [1, 9, 11, 15] },
  { id: 8, x: -24, y: 0, z: -27, neighbors: [4, 6, 12, 14] },
  { id: 9, x: 24, y: 0, z: -27, neighbors: [4, 7, 12, 15] },
  { id: 10, x: -24, y: 0, z: 27, neighbors: [5, 6, 13, 14] },
  { id: 11, x: 24, y: 0, z: 27, neighbors: [5, 7, 13, 15] },

  // Arterial crossroads (12..15)
  { id: 12, x: 0, y: 0, z: -50, neighbors: [4, 8, 9, 16, 20, 21] },
  { id: 13, x: 0, y: 0, z: 50, neighbors: [5, 10, 11, 17, 22, 23] },
  { id: 14, x: -50, y: 0, z: 0, neighbors: [6, 8, 10, 18, 20, 22] },
  { id: 15, x: 50, y: 0, z: 0, neighbors: [7, 9, 11, 19, 21, 23] },

  // Outer POIs (16..23)
  { id: 16, x: 0, y: 0, z: -102, cover: true, neighbors: [12, 24, 20, 21] },
  { id: 17, x: 0, y: 0, z: 102, cover: true, neighbors: [13, 25, 22, 23] },
  { id: 18, x: -106, y: 0, z: 0, cover: true, neighbors: [14, 26, 20, 22] },
  { id: 19, x: 106, y: 0, z: 0, cover: true, neighbors: [15, 27, 21, 23] },
  { id: 20, x: -62, y: 0, z: -62, cover: true, neighbors: [12, 14, 16, 18] },
  { id: 21, x: 62, y: 0, z: -62, cover: true, neighbors: [12, 15, 16, 19] },
  { id: 22, x: -62, y: 0, z: 62, cover: true, neighbors: [13, 14, 17, 18] },
  { id: 23, x: 62, y: 0, z: 62, cover: true, neighbors: [13, 15, 17, 19] },

  // Deep landmark centers (24..27)
  { id: 24, x: 0, y: 3.2, z: -126, cover: true, neighbors: [16] },
  { id: 25, x: 0, y: 0.35, z: 132, cover: true, neighbors: [17] },
  { id: 26, x: -136, y: 0, z: 0, cover: true, neighbors: [18] },
  { id: 27, x: 136, y: 0.25, z: 0, cover: true, neighbors: [19] },
];

export function sampleRampHeight(x: number, z: number, ramp: Pick<MapRamp, 'x' | 'z' | 'w' | 'd' | 'yStart' | 'yEnd' | 'axis'>, pad = 0.25): number | null {
  const halfW = ramp.w * 0.5 + pad;
  const halfD = ramp.d * 0.5 + pad;
  if (x < ramp.x - halfW || x > ramp.x + halfW || z < ramp.z - halfD || z > ramp.z + halfD) {
    return null;
  }
  let t = 0;
  switch (ramp.axis) {
    case 'x+':
      t = (x - (ramp.x - ramp.w * 0.5)) / ramp.w;
      break;
    case 'x-':
      t = (ramp.x + ramp.w * 0.5 - x) / ramp.w;
      break;
    case 'z+':
      t = (z - (ramp.z - ramp.d * 0.5)) / ramp.d;
      break;
    case 'z-':
      t = (ramp.z + ramp.d * 0.5 - z) / ramp.d;
      break;
  }
  t = Math.max(0, Math.min(1, t));
  return ramp.yStart + (ramp.yEnd - ramp.yStart) * t;
}

export function buildRotToRampAxis(rot: 0 | 1 | 2 | 3): MapRamp['axis'] {
  if (rot === 0) return 'z-';
  if (rot === 1) return 'x+';
  if (rot === 2) return 'z+';
  return 'x-';
}

export function getBuildFootprint(b: BuiltStructure): { w: number; h: number; d: number } {
  const spec = BUILD_PIECE_SPECS[b.kind];
  if (b.rot === 1 || b.rot === 3) {
    return { w: spec.depth, h: spec.height, d: spec.width };
  }
  return { w: spec.width, h: spec.height, d: spec.depth };
}

export interface MoveResult {
  x: number;
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
  hitWall: boolean;
}

const STEP_HEIGHT = 0.62;
const PLAYER_RADIUS = 0.44;
const MAX_COLLISION_SUBSTEP = 0.16;
const MAX_COLLISION_STEPS = 16;
const COLLISION_EPS = 0.0005;

/**
 * Resolves vertical ramp/deck support and solid horizontal axis-separated
 * cylinder-vs-AABB collisions with automatic sub-stepping so fast sprinting,
 * sliding ("C"), or lag spikes cannot tunnel through thin walls, obstacles,
 * ramp backsides, tree trunks, or player-built structures.
 */
export function resolveEntityPhysics(
  x: number,
  y: number,
  z: number,
  vy: number,
  entityHeight: number,
  dt: number,
  gravity = 24,
  dynamicBuilds?: readonly BuiltStructure[],
  prevX?: number,
  prevZ?: number,
): MoveResult {
  const clampLimit = ARENA_HALF_SIZE - PLAYER_RADIUS - 0.5;
  const targetX = Math.max(-clampLimit, Math.min(clampLimit, x));
  const targetZ = Math.max(-clampLimit, Math.min(clampLimit, z));
  let nx = prevX !== undefined ? Math.max(-clampLimit, Math.min(clampLimit, prevX)) : targetX;
  let nz = prevZ !== undefined ? Math.max(-clampLimit, Math.min(clampLimit, prevZ)) : targetZ;
  let ny = y;
  let nvy = vy - gravity * dt;
  let hitWall = targetX !== x || targetZ !== z;
  const effectiveHeight = Math.max(entityHeight, 0.92);

  const sampleHighestRamp = (px: number, pz: number, curY: number, chunk: ChunkData): number => {
    let best = 0;
    for (let i = 0; i < chunk.ramps.length; i++) {
      const rh = sampleRampHeight(px, pz, chunk.ramps[i], 0.24);
      if (rh !== null && rh <= curY + STEP_HEIGHT + 0.42 && rh > best) {
        best = rh;
      }
    }
    if (dynamicBuilds) {
      const spec = BUILD_PIECE_SPECS.ramp;
      for (let i = 0; i < dynamicBuilds.length; i++) {
        const b = dynamicBuilds[i];
        if (b.kind !== 'ramp') continue;
        const rh = sampleRampHeight(
          px,
          pz,
          {
            x: b.x,
            z: b.z,
            w: spec.width,
            d: spec.depth,
            yStart: b.y,
            yEnd: b.y + spec.height,
            axis: buildRotToRampAxis(b.rot),
          },
          0.24,
        );
        if (rh !== null && rh <= curY + STEP_HEIGHT + 0.55 && rh > best) {
          best = rh;
        }
      }
    }
    return best;
  };

  const resolveBoxAxisX = (
    bx: number,
    by: number,
    bz: number,
    bw: number,
    bh: number,
    bd: number,
    footY: number,
    moveDirX: number,
  ) => {
    const top = by + bh;
    if (top <= footY || by >= ny + effectiveHeight - 0.08) return;
    const minZ = bz - bd * 0.5 - PLAYER_RADIUS + 0.02;
    const maxZ = bz + bd * 0.5 + PLAYER_RADIUS - 0.02;
    if (nz <= minZ || nz >= maxZ) return;
    const minX = bx - bw * 0.5 - PLAYER_RADIUS;
    const maxX = bx + bw * 0.5 + PLAYER_RADIUS;
    if (nx > minX && nx < maxX) {
      hitWall = true;
      if (moveDirX > 0) {
        nx = minX - COLLISION_EPS;
      } else if (moveDirX < 0) {
        nx = maxX + COLLISION_EPS;
      } else {
        nx = nx - minX < maxX - nx ? minX - COLLISION_EPS : maxX + COLLISION_EPS;
      }
    }
  };

  const resolveBoxAxisZ = (
    bx: number,
    by: number,
    bz: number,
    bw: number,
    bh: number,
    bd: number,
    footY: number,
    moveDirZ: number,
  ) => {
    const top = by + bh;
    if (top <= footY || by >= ny + effectiveHeight - 0.08) return;
    const minX = bx - bw * 0.5 - PLAYER_RADIUS + 0.02;
    const maxX = bx + bw * 0.5 + PLAYER_RADIUS - 0.02;
    if (nx <= minX || nx >= maxX) return;
    const minZ = bz - bd * 0.5 - PLAYER_RADIUS;
    const maxZ = bz + bd * 0.5 + PLAYER_RADIUS;
    if (nz > minZ && nz < maxZ) {
      hitWall = true;
      if (moveDirZ > 0) {
        nz = minZ - COLLISION_EPS;
      } else if (moveDirZ < 0) {
        nz = maxZ + COLLISION_EPS;
      } else {
        nz = nz - minZ < maxZ - nz ? minZ - COLLISION_EPS : maxZ + COLLISION_EPS;
      }
    }
  };

  const resolveRampSideX = (
    rx: number,
    rz: number,
    rw: number,
    rd: number,
    yStart: number,
    yEnd: number,
    axis: MapRamp['axis'],
    footY: number,
    moveDirX: number,
  ) => {
    const minZ = rz - rd * 0.5 - PLAYER_RADIUS + 0.06;
    const maxZ = rz + rd * 0.5 + PLAYER_RADIUS - 0.06;
    if (nz <= minZ || nz >= maxZ) return;
    const minX = rx - rw * 0.5 - PLAYER_RADIUS;
    const maxX = rx + rw * 0.5 + PLAYER_RADIUS;
    if (nx <= minX || nx >= maxX) return;
    const probeX = Math.max(rx - rw * 0.5, Math.min(rx + rw * 0.5, nx));
    const probeZ = Math.max(rz - rd * 0.5, Math.min(rz + rd * 0.5, nz));
    const surfY = sampleRampHeight(probeX, probeZ, { x: rx, z: rz, w: rw, d: rd, yStart, yEnd, axis }, 0.01);
    if (surfY === null || surfY <= footY + 0.16 || yStart >= ny + effectiveHeight - 0.08) return;
    hitWall = true;
    if (moveDirX > 0) nx = minX - COLLISION_EPS;
    else if (moveDirX < 0) nx = maxX + COLLISION_EPS;
    else nx = nx - minX < maxX - nx ? minX - COLLISION_EPS : maxX + COLLISION_EPS;
  };

  const resolveRampSideZ = (
    rx: number,
    rz: number,
    rw: number,
    rd: number,
    yStart: number,
    yEnd: number,
    axis: MapRamp['axis'],
    footY: number,
    moveDirZ: number,
  ) => {
    const minX = rx - rw * 0.5 - PLAYER_RADIUS + 0.06;
    const maxX = rx + rw * 0.5 + PLAYER_RADIUS - 0.06;
    if (nx <= minX || nx >= maxX) return;
    const minZ = rz - rd * 0.5 - PLAYER_RADIUS;
    const maxZ = rz + rd * 0.5 + PLAYER_RADIUS;
    if (nz <= minZ || nz >= maxZ) return;
    const probeX = Math.max(rx - rw * 0.5, Math.min(rx + rw * 0.5, nx));
    const probeZ = Math.max(rz - rd * 0.5, Math.min(rz + rd * 0.5, nz));
    const surfY = sampleRampHeight(probeX, probeZ, { x: rx, z: rz, w: rw, d: rd, yStart, yEnd, axis }, 0.01);
    if (surfY === null || surfY <= footY + 0.16 || yStart >= ny + effectiveHeight - 0.08) return;
    hitWall = true;
    if (moveDirZ > 0) nz = minZ - COLLISION_EPS;
    else if (moveDirZ < 0) nz = maxZ + COLLISION_EPS;
    else nz = nz - minZ < maxZ - nz ? minZ - COLLISION_EPS : maxZ + COLLISION_EPS;
  };

  const pushCircleOutAabb = (bx: number, by: number, bz: number, bw: number, bh: number, bd: number, footY: number) => {
    const top = by + bh;
    if (top <= footY || by >= ny + effectiveHeight - 0.08) return;
    const minX = bx - bw * 0.5;
    const maxX = bx + bw * 0.5;
    const minZ = bz - bd * 0.5;
    const maxZ = bz + bd * 0.5;
    const closestX = Math.max(minX, Math.min(nx, maxX));
    const closestZ = Math.max(minZ, Math.min(nz, maxZ));
    const dx = nx - closestX;
    const dz = nz - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
      hitWall = true;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = PLAYER_RADIUS - dist + COLLISION_EPS;
        nx += (dx / dist) * push;
        nz += (dz / dist) * push;
      } else {
        const penL = Math.abs(nx - minX);
        const penR = Math.abs(maxX - nx);
        const penF = Math.abs(nz - minZ);
        const penB = Math.abs(maxZ - nz);
        const m = Math.min(penL, penR, penF, penB);
        if (m === penL) nx = minX - PLAYER_RADIUS - COLLISION_EPS;
        else if (m === penR) nx = maxX + PLAYER_RADIUS + COLLISION_EPS;
        else if (m === penF) nz = minZ - PLAYER_RADIUS - COLLISION_EPS;
        else nz = maxZ + PLAYER_RADIUS + COLLISION_EPS;
      }
    }
  };

  const totalDx = targetX - nx;
  const totalDz = targetZ - nz;
  const totalDist = Math.hypot(totalDx, totalDz);
  const steps = Math.max(1, Math.min(MAX_COLLISION_STEPS, Math.ceil(totalDist / MAX_COLLISION_SUBSTEP)));
  const stepX = totalDx / steps;
  const stepZ = totalDz / steps;
  const rampSpec = BUILD_PIECE_SPECS.ramp;

  for (let s = 0; s < steps; s++) {
    const chunk = WORLD_CHUNKS[chunkIndex(worldToChunkCoord(nx), worldToChunkCoord(nz))];
    const rampSupport = sampleHighestRamp(nx, nz, ny, chunk);
    const footCheckY = Math.max(ny, rampSupport) + STEP_HEIGHT;

    // 1. Axis-separated X sweep
    if (Math.abs(stepX) > 1e-7) {
      nx += stepX;
      const cxChunk = WORLD_CHUNKS[chunkIndex(worldToChunkCoord(nx), worldToChunkCoord(nz))];
      const stepFootX = Math.max(footCheckY, sampleHighestRamp(nx, nz, ny, cxChunk) + STEP_HEIGHT);
      for (let i = 0; i < cxChunk.boxes.length; i++) {
        const b = cxChunk.boxes[i];
        resolveBoxAxisX(b.x, b.y, b.z, b.w, b.h, b.d, stepFootX, stepX);
      }
      for (let i = 0; i < cxChunk.ramps.length; i++) {
        const r = cxChunk.ramps[i];
        resolveRampSideX(r.x, r.z, r.w, r.d, r.yStart, r.yEnd, r.axis, stepFootX, stepX);
      }
      if (dynamicBuilds) {
        for (let i = 0; i < dynamicBuilds.length; i++) {
          const b = dynamicBuilds[i];
          if (b.kind === 'ramp') {
            resolveRampSideX(b.x, b.z, rampSpec.width, rampSpec.depth, b.y, b.y + rampSpec.height, buildRotToRampAxis(b.rot), stepFootX, stepX);
          } else {
            const fp = getBuildFootprint(b);
            resolveBoxAxisX(b.x, b.y, b.z, fp.w, fp.h, fp.d, stepFootX, stepX);
          }
        }
      }
    }

    // 2. Axis-separated Z sweep (allows smooth wall sliding)
    if (Math.abs(stepZ) > 1e-7) {
      nz += stepZ;
      const czChunk = WORLD_CHUNKS[chunkIndex(worldToChunkCoord(nx), worldToChunkCoord(nz))];
      const stepFootZ = Math.max(footCheckY, sampleHighestRamp(nx, nz, ny, czChunk) + STEP_HEIGHT);
      for (let i = 0; i < czChunk.boxes.length; i++) {
        const b = czChunk.boxes[i];
        resolveBoxAxisZ(b.x, b.y, b.z, b.w, b.h, b.d, stepFootZ, stepZ);
      }
      for (let i = 0; i < czChunk.ramps.length; i++) {
        const r = czChunk.ramps[i];
        resolveRampSideZ(r.x, r.z, r.w, r.d, r.yStart, r.yEnd, r.axis, stepFootZ, stepZ);
      }
      if (dynamicBuilds) {
        for (let i = 0; i < dynamicBuilds.length; i++) {
          const b = dynamicBuilds[i];
          if (b.kind === 'ramp') {
            resolveRampSideZ(b.x, b.z, rampSpec.width, rampSpec.depth, b.y, b.y + rampSpec.height, buildRotToRampAxis(b.rot), stepFootZ, stepZ);
          } else {
            const fp = getBuildFootprint(b);
            resolveBoxAxisZ(b.x, b.y, b.z, fp.w, fp.h, fp.d, stepFootZ, stepZ);
          }
        }
      }
    }

    // 3. Corner bevel circle-vs-AABB & solid tree trunk push-out
    const curChunk = WORLD_CHUNKS[chunkIndex(worldToChunkCoord(nx), worldToChunkCoord(nz))];
    const cornerFootY = Math.max(ny, sampleHighestRamp(nx, nz, ny, curChunk)) + STEP_HEIGHT;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < curChunk.boxes.length; i++) {
        const b = curChunk.boxes[i];
        pushCircleOutAabb(b.x, b.y, b.z, b.w, b.h, b.d, cornerFootY);
      }
      if (dynamicBuilds) {
        for (let i = 0; i < dynamicBuilds.length; i++) {
          const b = dynamicBuilds[i];
          if (b.kind === 'ramp') continue;
          const fp = getBuildFootprint(b);
          pushCircleOutAabb(b.x, b.y, b.z, fp.w, fp.h, fp.d, cornerFootY);
        }
      }
    }

    for (let i = 0; i < curChunk.trees.length; i++) {
      const t = curChunk.trees[i];
      const trunkTop = t.y + 3.4 * t.scale;
      if (ny >= trunkTop || ny + effectiveHeight <= t.y) continue;
      const minDist = PLAYER_RADIUS + 0.26 * t.scale;
      const tdx = nx - t.x;
      const tdz = nz - t.z;
      const dSq = tdx * tdx + tdz * tdz;
      if (dSq < minDist * minDist) {
        hitWall = true;
        if (dSq > 1e-8) {
          const dist = Math.sqrt(dSq);
          const push = minDist - dist + COLLISION_EPS;
          nx += (tdx / dist) * push;
          nz += (tdz / dist) * push;
        } else {
          nx += minDist;
        }
      }
    }

    // Clamp inside island boundary each substep
    if (nx < -clampLimit) {
      nx = -clampLimit;
      hitWall = true;
    } else if (nx > clampLimit) {
      nx = clampLimit;
      hitWall = true;
    }
    if (nz < -clampLimit) {
      nz = -clampLimit;
      hitWall = true;
    } else if (nz > clampLimit) {
      nz = clampLimit;
      hitWall = true;
    }
  }

  // Re-evaluate floor and ceiling support at final resolved (nx, nz)
  const chunkAfter = WORLD_CHUNKS[chunkIndex(worldToChunkCoord(nx), worldToChunkCoord(nz))];
  let supportY = sampleHighestRamp(nx, nz, ny, chunkAfter);
  let ceilingY = Infinity;

  for (let i = 0; i < chunkAfter.boxes.length; i++) {
    const b = chunkAfter.boxes[i];
    if (Math.abs(nx - b.x) <= b.w * 0.5 + PLAYER_RADIUS * 0.72 && Math.abs(nz - b.z) <= b.d * 0.5 + PLAYER_RADIUS * 0.72) {
      const top = b.y + b.h;
      if (top <= ny + STEP_HEIGHT && top > supportY) {
        supportY = top;
      } else if (b.y >= ny + effectiveHeight * 0.62 && b.y < ceilingY) {
        ceilingY = b.y;
      }
    }
  }

  if (dynamicBuilds) {
    for (let i = 0; i < dynamicBuilds.length; i++) {
      const b = dynamicBuilds[i];
      if (b.kind === 'ramp') continue;
      const fp = getBuildFootprint(b);
      if (Math.abs(nx - b.x) <= fp.w * 0.5 + PLAYER_RADIUS * 0.7 && Math.abs(nz - b.z) <= fp.d * 0.5 + PLAYER_RADIUS * 0.7) {
        const top = b.y + fp.h;
        if (top <= ny + STEP_HEIGHT && top > supportY) {
          supportY = top;
        } else if (b.y >= ny + effectiveHeight * 0.62 && b.y < ceilingY) {
          ceilingY = b.y;
        }
      }
    }
  }

  ny += nvy * dt;
  let grounded = false;
  if (ny <= supportY) {
    ny = supportY;
    nvy = 0;
    grounded = true;
  } else if (nvy <= 0 && ny - supportY <= 0.22 && supportY > 0.01) {
    ny = supportY;
    nvy = 0;
    grounded = true;
  }

  if (ny + effectiveHeight > ceilingY) {
    ny = ceilingY - effectiveHeight;
    if (nvy > 0) nvy = 0;
  }

  return { x: nx, y: ny, z: nz, vy: nvy, grounded, hitWall };
}

function rayAabbDist(
  ox: number,
  oy: number,
  oz: number,
  invX: number,
  invY: number,
  invZ: number,
  cx: number,
  by: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  maxDist: number,
): number | null {
  const tx1 = (cx - w * 0.5 - ox) * invX;
  const tx2 = (cx + w * 0.5 - ox) * invX;
  let tmin = Math.min(tx1, tx2);
  let tmax = Math.max(tx1, tx2);

  const ty1 = (by - oy) * invY;
  const ty2 = (by + h - oy) * invY;
  tmin = Math.max(tmin, Math.min(ty1, ty2));
  tmax = Math.min(tmax, Math.max(ty1, ty2));

  const tz1 = (cz - d * 0.5 - oz) * invZ;
  const tz2 = (cz + d * 0.5 - oz) * invZ;
  tmin = Math.max(tmin, Math.min(tz1, tz2));
  tmax = Math.min(tmax, Math.max(tz1, tz2));

  if (tmax >= Math.max(0.01, tmin) && tmin < maxDist) {
    return tmin > 0.01 ? tmin : tmax;
  }
  return null;
}

const visitedBoxStamp = new Int32Array(MAP_BOXES.length + 1);
let rayStamp = 1;

/**
 * Spatial-grid accelerated raycast across static chunked geometry and optional
 * player-built structures. Returns closest hit distance & hit buildId if applicable.
 */
export function raycastMapDistance(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist = 165,
  dynamicBuilds?: readonly BuiltStructure[],
): { dist: number; hit: boolean; buildId: string | null } {
  let closest = maxDist;
  let hit = false;
  let buildId: string | null = null;

  if (dy < -1e-5) {
    const tGround = -oy / dy;
    if (tGround > 0.01 && tGround < closest) {
      closest = tGround;
      hit = true;
    }
  }

  const invX = Math.abs(dx) > 1e-7 ? 1 / dx : Infinity;
  const invY = Math.abs(dy) > 1e-7 ? 1 / dy : Infinity;
  const invZ = Math.abs(dz) > 1e-7 ? 1 / dz : Infinity;

  // Step through overlapped chunk cells along ray bounding window
  const ex = ox + dx * closest;
  const ez = oz + dz * closest;
  const minCx = worldToChunkCoord(Math.min(ox, ex));
  const maxCx = worldToChunkCoord(Math.max(ox, ex));
  const minCz = worldToChunkCoord(Math.min(oz, ez));
  const maxCz = worldToChunkCoord(Math.max(oz, ez));

  rayStamp = (rayStamp + 1) | 0;
  if (rayStamp <= 0) {
    visitedBoxStamp.fill(0);
    rayStamp = 1;
  }

  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      const boxes = WORLD_CHUNKS[chunkIndex(cx, cz)].boxes;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (visitedBoxStamp[b.idx] === rayStamp) continue;
        visitedBoxStamp[b.idx] = rayStamp;
        const t = rayAabbDist(ox, oy, oz, invX, invY, invZ, b.x, b.y, b.z, b.w, b.h, b.d, closest);
        if (t !== null && t < closest) {
          closest = t;
          hit = true;
        }
      }
    }
  }

  if (dynamicBuilds) {
    for (let i = 0; i < dynamicBuilds.length; i++) {
      const b = dynamicBuilds[i];
      const fp = getBuildFootprint(b);
      const t = rayAabbDist(ox, oy, oz, invX, invY, invZ, b.x, b.y, b.z, fp.w, fp.h, fp.d, closest);
      if (t !== null && t < closest) {
        closest = t;
        hit = true;
        buildId = b.id;
      }
    }
  }

  return { dist: closest, hit, buildId };
}

export function pickBestSpawn(avoidPositions: { x: number; z: number }[], preferCentral = true): SpawnPoint {
  const pool = preferCentral ? SPAWN_POINTS.slice(0, 16) : SPAWN_POINTS;
  if (avoidPositions.length === 0) {
    return pool[Math.floor(Math.random() * pool.length)];
  }
  let best = pool[0];
  let bestScore = -1;
  for (let i = 0; i < pool.length; i++) {
    const sp = pool[i];
    let nearestSq = Infinity;
    for (let j = 0; j < avoidPositions.length; j++) {
      const dx = sp.x - avoidPositions[j].x;
      const dz = sp.z - avoidPositions[j].z;
      const dSq = dx * dx + dz * dz;
      if (dSq < nearestSq) nearestSq = dSq;
    }
    const jitter = nearestSq * (0.82 + Math.random() * 0.36);
    if (jitter > bestScore) {
      bestScore = jitter;
      best = sp;
    }
  }
  return best;
}

/** Picks opposite-side spawns in Vanguard Town for crisp 1v1 / Squad Duel openers */
export function pickTeamSpawn(team: 1 | 2, avoidPositions: { x: number; z: number }[]): SpawnPoint {
  const candidates = team === 1
    ? [SPAWN_POINTS[0], SPAWN_POINTS[1], SPAWN_POINTS[2], SPAWN_POINTS[8], SPAWN_POINTS[12]]
    : [SPAWN_POINTS[3], SPAWN_POINTS[4], SPAWN_POINTS[5], SPAWN_POINTS[9], SPAWN_POINTS[13]];
  if (avoidPositions.length === 0) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  let best = candidates[0];
  let bestScore = -1;
  for (let i = 0; i < candidates.length; i++) {
    const sp = candidates[i];
    let nearestSq = Infinity;
    for (let j = 0; j < avoidPositions.length; j++) {
      const dx = sp.x - avoidPositions[j].x;
      const dz = sp.z - avoidPositions[j].z;
      const dSq = dx * dx + dz * dz;
      if (dSq < nearestSq) nearestSq = dSq;
    }
    const score = nearestSq * (0.85 + Math.random() * 0.3);
    if (score > bestScore) {
      bestScore = score;
      best = sp;
    }
  }
  return best;
}

/**
 * Finds a walkable surface elevation for spawning ground loot.
 * Returns null if the (x, z) spot is blocked inside a tall wall or obstacle.
 */
function sampleSafeLootY(x: number, z: number): number | null {
  const limit = ARENA_HALF_SIZE - 10;
  if (Math.abs(x) > limit || Math.abs(z) > limit) return null;
  const chunk = WORLD_CHUNKS[chunkIndex(worldToChunkCoord(x), worldToChunkCoord(z))];
  let topY = 0;
  for (let i = 0; i < chunk.boxes.length; i++) {
    const b = chunk.boxes[i];
    if (Math.abs(x - b.x) <= b.w * 0.5 + 0.55 && Math.abs(z - b.z) <= b.d * 0.5 + 0.55) {
      if (b.radarKind === 'hill' || b.radarKind === 'deck') {
        const candidate = b.y + b.h;
        if (candidate <= 8.5 && candidate > topY) {
          topY = candidate;
        }
      } else {
        // Avoid burying pickups inside crates, rocks, containers, or thick walls
        return null;
      }
    }
  }
  return Number(topY.toFixed(2));
}

/**
 * Generates scattered weapons (from all 20 firearms), ammo crates, and medkits
 * anchored around every named POI, spawn courtyard, and waypoint across the 480m island.
 */
export function generateMapLoot(matchMode: MatchMode, seedInput = Date.now()): LootItem[] {
  let seed = (seedInput ^ 0x9e3779b9) >>> 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const items: LootItem[] = [];
  let seq = 1;
  const isBr = matchMode === 'battle_royale';

  const tryAdd = (x: number, z: number, kind: LootItem['kind']): boolean => {
    const y = sampleSafeLootY(x, z);
    if (y === null) return false;
    // Keep reasonable spacing between adjacent pickups
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const dx = it.x - x;
      const dz = it.z - z;
      if (dx * dx + dz * dz < 6.2) return false;
    }
    if (kind === 'weapon') {
      const weaponId = pickWeightedWeaponId(rand);
      const def = getWeaponDef(weaponId);
      items.push({
        id: `loot-${seq++}`,
        kind: 'weapon',
        weaponId,
        ammoAmount: def.pickupAmmo,
        x: Number(x.toFixed(2)),
        y,
        z: Number(z.toFixed(2)),
        taken: false,
      });
    } else if (kind === 'medkit') {
      items.push({
        id: `loot-${seq++}`,
        kind: 'medkit',
        x: Number(x.toFixed(2)),
        y,
        z: Number(z.toFixed(2)),
        taken: false,
      });
    } else {
      items.push({
        id: `loot-${seq++}`,
        kind: 'ammo',
        ammoAmount: 45,
        x: Number(x.toFixed(2)),
        y,
        z: Number(z.toFixed(2)),
        taken: false,
      });
    }
    return true;
  };

  // 1. High-density loot rings across all 9 named battle-royale landmarks
  const perZoneTarget = isBr ? 13 : 3;
  for (let zi = 0; zi < MAP_ZONES.length; zi++) {
    const zone = MAP_ZONES[zi];
    let placed = 0;
    for (let attempt = 0; attempt < perZoneTarget * 7 && placed < perZoneTarget; attempt++) {
      const ang = rand() * Math.PI * 2;
      const dist = (0.12 + rand() * 0.82) * Math.min(44, zone.radius);
      const rx = zone.x + Math.cos(ang) * dist;
      const rz = zone.z + Math.sin(ang) * dist;
      const roll = rand();
      const kind: LootItem['kind'] = isBr
        ? roll < 0.56
          ? 'weapon'
          : roll < 0.8
            ? 'medkit'
            : 'ammo'
        : roll < 0.55
          ? 'medkit'
          : 'weapon';
      if (tryAdd(rx, rz, kind)) placed++;
    }
  }

  // 2. Guaranteed convenient drops near primary town courtyards & waypoints
  const wpStep = isBr ? 1 : 3;
  for (let i = 0; i < WAYPOINTS.length; i += wpStep) {
    const wp = WAYPOINTS[i];
    const ox = (rand() - 0.5) * 6;
    const oz = (rand() - 0.5) * 6;
    const kind: LootItem['kind'] = i % 3 === 0 ? 'medkit' : i % 2 === 0 ? 'weapon' : 'ammo';
    tryAdd(wp.x + ox, wp.z + oz, kind);
  }

  return items;
}
