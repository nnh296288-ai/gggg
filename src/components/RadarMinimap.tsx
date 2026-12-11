import { useEffect, useRef } from 'react';
import type { PlaneHudState, RadarBuildDot, RadarDot } from '../game/fpsEngine';
import {
  ARENA_HALF_SIZE,
  MAP_BOXES,
  MAP_RAMPS,
  MAP_ROADS,
  MAP_ZONES,
} from '../shared/mapData';
import type { TeamId } from '../shared/types';

interface RadarMinimapProps {
  localX: number;
  localZ: number;
  localYaw: number;
  localTeam?: TeamId;
  enemies: RadarDot[];
  builds: RadarBuildDot[];
  plane?: PlaneHudState | null;
}

interface DropZoneMapProps {
  size?: number;
  localX: number;
  localZ: number;
  localYaw: number;
  localTeam?: TeamId;
  inPlane: boolean;
  plane: PlaneHudState | null;
  enemies: RadarDot[];
}

const VIEW_SIZE = 166;
const WORLD_RES = 768;
const SPAN = ARENA_HALF_SIZE * 2;
const VIEW_WORLD_RADIUS = 76;

let cachedAtlas: HTMLCanvasElement | null = null;

function toAtlas(worldVal: number): number {
  return ((worldVal + ARENA_HALF_SIZE) / SPAN) * WORLD_RES;
}

function scaleAtlas(worldLen: number): number {
  return (worldLen / SPAN) * WORLD_RES;
}

function getIslandAtlas(): HTMLCanvasElement {
  if (cachedAtlas) return cachedAtlas;
  const off = document.createElement('canvas');
  off.width = WORLD_RES;
  off.height = WORLD_RES;
  const ctx = off.getContext('2d')!;

  ctx.fillStyle = '#141a22';
  ctx.fillRect(0, 0, WORLD_RES, WORLD_RES);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
  ctx.lineWidth = 1;
  const step = WORLD_RES / 8;
  for (let i = 1; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, WORLD_RES);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(WORLD_RES, i * step);
    ctx.stroke();
  }

  ctx.fillStyle = '#2d3540';
  for (const rd of MAP_ROADS) {
    ctx.fillRect(toAtlas(rd.x - rd.w * 0.5), toAtlas(rd.z - rd.d * 0.5), scaleAtlas(rd.w), scaleAtlas(rd.d));
  }

  ctx.fillStyle = 'rgba(116, 134, 92, 0.44)';
  for (const b of MAP_BOXES) {
    if (b.radarKind !== 'hill') continue;
    ctx.fillRect(toAtlas(b.x - b.w * 0.5), toAtlas(b.z - b.d * 0.5), scaleAtlas(b.w), scaleAtlas(b.d));
  }

  for (const b of MAP_BOXES) {
    if (b.radarKind !== 'deck') continue;
    ctx.fillStyle = b.y > 4.5 ? 'rgba(148, 163, 184, 0.52)' : 'rgba(100, 116, 139, 0.36)';
    ctx.fillRect(toAtlas(b.x - b.w * 0.5), toAtlas(b.z - b.d * 0.5), scaleAtlas(b.w), scaleAtlas(b.d));
  }

  ctx.fillStyle = 'rgba(245, 158, 11, 0.34)';
  for (const r of MAP_RAMPS) {
    ctx.fillRect(toAtlas(r.x - r.w * 0.5), toAtlas(r.z - r.d * 0.5), scaleAtlas(r.w), scaleAtlas(r.d));
  }

  for (const b of MAP_BOXES) {
    if (!b.radarKind || b.radarKind === 'deck' || b.radarKind === 'hill' || b.radarKind === 'none') continue;
    if (b.radarKind === 'container') ctx.fillStyle = 'rgba(196, 128, 92, 0.72)';
    else if (b.radarKind === 'wall') ctx.fillStyle = 'rgba(226, 232, 240, 0.65)';
    else ctx.fillStyle = 'rgba(148, 163, 184, 0.48)';
    ctx.fillRect(
      toAtlas(b.x - b.w * 0.5),
      toAtlas(b.z - b.d * 0.5),
      Math.max(2, scaleAtlas(b.w)),
      Math.max(2, scaleAtlas(b.d)),
    );
  }

  ctx.font = '700 12px "Cairo", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.58)';
  for (const z of MAP_ZONES) {
    ctx.fillText(z.name, toAtlas(z.x), toAtlas(z.z) + 4);
  }

  cachedAtlas = off;
  return off;
}

function drawPlaneMarker(ctx: CanvasRenderingContext2D, x: number, y: number, yaw: number, scale = 1): void {
  const heading = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(2, -2);
  ctx.lineTo(-1, -10);
  ctx.lineTo(-3.5, -10);
  ctx.lineTo(-2.2, -2);
  ctx.lineTo(-7, -1.6);
  ctx.lineTo(-9, -4.5);
  ctx.lineTo(-10.5, -4.5);
  ctx.lineTo(-9.2, 0);
  ctx.lineTo(-10.5, 4.5);
  ctx.lineTo(-9, 4.5);
  ctx.lineTo(-7, 1.6);
  ctx.lineTo(-2.2, 2);
  ctx.lineTo(-3.5, 10);
  ctx.lineTo(-1, 10);
  ctx.lineTo(2, 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Rolling player-centered high-DPI tactical radar over the cached 480m x 480m island atlas.
 */
export function RadarMinimap({
  localX,
  localZ,
  localYaw,
  localTeam = 0,
  enemies,
  builds,
  plane,
}: RadarMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const atlas = getIslandAtlas();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== VIEW_SIZE * dpr) {
      canvas.width = VIEW_SIZE * dpr;
      canvas.height = VIEW_SIZE * dpr;
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0c1016';
    ctx.fillRect(0, 0, VIEW_SIZE, VIEW_SIZE);

    const pxPerMeter = VIEW_SIZE / (VIEW_WORLD_RADIUS * 2);
    const atlasCrop = scaleAtlas(VIEW_WORLD_RADIUS * 2);
    const sx = toAtlas(localX) - atlasCrop * 0.5;
    const sy = toAtlas(localZ) - atlasCrop * 0.5;
    ctx.drawImage(atlas, sx, sy, atlasCrop, atlasCrop, 0, 0, VIEW_SIZE, VIEW_SIZE);

    const half = VIEW_SIZE * 0.5;

    if (plane) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(half + (plane.startX - localX) * pxPerMeter, half + (plane.startZ - localZ) * pxPerMeter);
      ctx.lineTo(half + (plane.endX - localX) * pxPerMeter, half + (plane.endZ - localZ) * pxPerMeter);
      ctx.stroke();
      ctx.restore();
      drawPlaneMarker(
        ctx,
        half + (plane.x - localX) * pxPerMeter,
        half + (plane.z - localZ) * pxPerMeter,
        plane.yaw,
        0.72,
      );
    }

    ctx.fillStyle = '#38bdf8';
    for (let i = 0; i < builds.length; i++) {
      const b = builds[i];
      const bx = half + (b.x - localX) * pxPerMeter;
      const bz = half + (b.z - localZ) * pxPerMeter;
      const w = b.kind === 'ramp' ? 4 : b.rot % 2 === 0 ? 4.5 : 1.8;
      const h = b.kind === 'ramp' ? 4 : b.rot % 2 === 0 ? 1.8 : 4.5;
      ctx.fillRect(bx - w * 0.5, bz - h * 0.5, w, h);
    }

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.dropPhase === 'plane') continue;
      let rx = (e.x - localX) * pxPerMeter;
      let rz = (e.z - localZ) * pxPerMeter;
      const lim = half - 5;
      const outside = Math.abs(rx) > lim || Math.abs(rz) > lim;
      if (outside) {
        const sc = lim / Math.max(Math.abs(rx), Math.abs(rz));
        rx *= sc;
        rz *= sc;
      }
      const isTeammate = localTeam !== 0 && e.team === localTeam;
      ctx.fillStyle = isTeammate ? '#38bdf8' : e.isBot ? '#fb923c' : '#ef4444';
      ctx.globalAlpha = outside ? 0.55 : 1;
      ctx.beginPath();
      ctx.arc(half + rx, half + rz, outside ? 2.2 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const heading = Math.atan2(-Math.cos(localYaw), -Math.sin(localYaw));
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(heading);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.2)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 28, -0.52, 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-3.8, -3.6);
    ctx.lineTo(-2.1, 0);
    ctx.lineTo(-3.8, 3.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.font = '700 10px "Cairo", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.textAlign = 'center';
    ctx.fillText('ش', half, 12);
  }, [localX, localZ, localYaw, localTeam, enemies, builds, plane]);

  return (
    <div className="border border-white/15 bg-[#0c1016]/90 w-[168px] h-[168px] overflow-hidden">
      <canvas ref={canvasRef} className="w-[166px] h-[166px] block" aria-label="الرادار المصغر" />
    </div>
  );
}

/**
 * Full 480m x 480m island overview map used during the transport plane flyover
 * (showing live drop corridor, plane position, and landed/gliding combatants) and via the M key.
 */
export function DropZoneMap({
  size = 248,
  localX,
  localZ,
  localYaw,
  localTeam = 0,
  inPlane,
  plane,
  enemies,
}: DropZoneMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const atlas = getIslandAtlas();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(atlas, 0, 0, WORLD_RES, WORLD_RES, 0, 0, size, size);

    const toPx = (w: number) => ((w + ARENA_HALF_SIZE) / SPAN) * size;

    if (plane) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(toPx(plane.startX), toPx(plane.startZ));
      ctx.lineTo(toPx(plane.endX), toPx(plane.endZ));
      ctx.stroke();
      ctx.restore();

      // Drop-zone reach ring around the aircraft while aboard
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(toPx(plane.x), toPx(plane.z), (96 / SPAN) * size, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.dropPhase === 'plane') continue;
      const isTeammate = localTeam !== 0 && e.team === localTeam;
      ctx.fillStyle = isTeammate ? '#38bdf8' : e.dropPhase === 'parachuting' ? '#fde047' : '#ef4444';
      ctx.beginPath();
      ctx.arc(toPx(e.x), toPx(e.z), e.dropPhase === 'parachuting' ? 2.6 : 2.9, 0, Math.PI * 2);
      ctx.fill();
    }

    if (plane) {
      drawPlaneMarker(ctx, toPx(plane.x), toPx(plane.z), plane.yaw, size >= 300 ? 1.15 : 0.92);
    }

    if (!inPlane) {
      const heading = Math.atan2(-Math.cos(localYaw), -Math.sin(localYaw));
      ctx.save();
      ctx.translate(toPx(localX), toPx(localZ));
      ctx.rotate(heading);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(6.5, 0);
      ctx.lineTo(-4.2, -4);
      ctx.lineTo(-2.2, 0);
      ctx.lineTo(-4.2, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }, [size, localX, localZ, localYaw, localTeam, inPlane, plane, enemies]);

  return (
    <div className="border border-white/20 bg-[#0c1016]/94 p-1.5 space-y-1">
      <div className="flex items-center justify-between px-1 text-[11px] text-slate-300">
        <span className="font-semibold text-white">Drop Zone Map</span>
        <span className="font-mono text-amber-400">480m × 480m</span>
      </div>
      <canvas
        ref={canvasRef}
        style={{ width: `${size}px`, height: `${size}px` }}
        className="block border border-white/10"
        aria-label="خريطة الجزيرة ونقاط الإنزال"
      />
    </div>
  );
}
