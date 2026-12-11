import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { ARENA_HALF_SIZE, generateMapLoot, pickBestSpawn, pickTeamSpawn } from './src/shared/mapData.ts';
import {
  BUILD_PIECE_SPECS,
  createPlaneFlightPath,
  MAX_HEALTH,
  MAX_ROOM_BUILDS,
  MAX_ROOM_PLAYERS,
  MEDKIT_HEAL_AMOUNT,
  RANKED_MAX_PLAYERS,
  RESPAWN_SECONDS,
  samplePlanePosition,
  sanitizeAvatarConfig,
  type BotSyncState,
  type BuildPieceKind,
  type BuiltStructure,
  type CompactTransform,
  type DropPhase,
  type HitZone,
  type LootItem,
  type MatchMode,
  type PlaneFlightPath,
  type PlayerSnapshot,
  type TeamId,
  type WsClientMessage,
  type WsServerMessage,
} from './src/shared/types.ts';
import { computeWeaponHitDamage, getWeaponDef, isValidWeaponId, type WeaponId } from './src/shared/weapons.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

interface ConnectedPlayer {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  state: PlayerSnapshot;
  alivePing: boolean;
  respawnTimer: ReturnType<typeof setTimeout> | null;
}

interface GameRoom {
  code: string;
  hostId: string;
  matchMode: MatchMode;
  maxPlayers: number;
  botCount: number;
  planeFlight: PlaneFlightPath | null;
  planeStartedAt: number;
  players: Map<string, ConnectedPlayer>;
  bots: BotSyncState[];
  builds: BuiltStructure[];
  loot: LootItem[];
}

const rooms = new Map<string, GameRoom>();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VALID_ZONES = new Set<HitZone>(['head', 'torso', 'arm', 'leg']);
const VALID_BUILDS = new Set<BuildPieceKind>(['wall', 'ramp', 'barrier']);
const VALID_MODES = new Set<MatchMode>(['battle_royale', 'arena', 'duel']);
const VALID_PHASES = new Set<DropPhase>(['staging', 'plane', 'parachuting', 'ground']);
let playerSeq = 1;
let buildSeq = 1;

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `VD${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return 'مقاتل';
  const trimmed = raw.replace(/[<>]/g, '').trim().slice(0, 16);
  return trimmed || 'مقاتل';
}

function clampCoord(v: unknown, limit: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(-limit, Math.min(limit, n)) : 0;
}

function getPlaneSnapshot(room: GameRoom): PlaneFlightPath | null {
  if (!room.planeFlight) return null;
  return {
    ...room.planeFlight,
    elapsed: Number(((Date.now() - room.planeStartedAt) / 1000).toFixed(2)),
  };
}

function pickBalancedTeam(room: GameRoom): TeamId {
  if (room.matchMode !== 'duel') return 0;
  let alpha = 0;
  let bravo = 0;
  room.players.forEach((p) => {
    if (p.state.team === 1) alpha++;
    else if (p.state.team === 2) bravo++;
  });
  return alpha <= bravo ? 1 : 2;
}

function positionPlayerForMatchStart(
  room: GameRoom,
  player: ConnectedPlayer,
  avoid: { x: number; z: number }[],
): void {
  if (room.matchMode === 'battle_royale') {
    const snap = getPlaneSnapshot(room);
    if (snap) {
      const pos = samplePlanePosition(snap, snap.elapsed);
      if (!pos.finished) {
        player.state.x = pos.x;
        player.state.y = pos.y - 2;
        player.state.z = pos.z;
        player.state.yaw = snap.yaw;
        player.state.dropPhase = 'plane';
      } else {
        player.state.x = (Math.random() - 0.5) * 60;
        player.state.y = 66;
        player.state.z = (Math.random() - 0.5) * 60;
        player.state.yaw = 0;
        player.state.dropPhase = 'parachuting';
      }
    }
    player.state.weaponId = 'knife';
    player.state.grounded = false;
  } else {
    const sp =
      room.matchMode === 'duel' && (player.state.team === 1 || player.state.team === 2)
        ? pickTeamSpawn(player.state.team, avoid)
        : pickBestSpawn(avoid);
    player.state.x = sp.x;
    player.state.y = sp.y;
    player.state.z = sp.z;
    player.state.yaw = sp.yaw;
    player.state.dropPhase = 'ground';
    player.state.grounded = true;
    if (player.state.weaponId === 'knife') {
      player.state.weaponId = 'm41c';
    }
  }
  player.state.pitch = 0;
  player.state.speed = 0;
  player.state.sliding = false;
  player.state.ads = false;
  player.state.reloading = false;
  player.state.hp = MAX_HEALTH;
  player.state.alive = true;
}

function send(ws: WebSocket, msg: WsServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcast(room: GameRoom, msg: WsServerMessage, excludeId?: string): void {
  const payload = JSON.stringify(msg);
  room.players.forEach((p) => {
    if (p.id !== excludeId && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(payload);
    }
  });
}

function leaveCurrentRoom(client: ConnectedPlayer): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (client.respawnTimer) {
    clearTimeout(client.respawnTimer);
    client.respawnTimer = null;
  }
  if (!room) return;
  room.players.delete(client.id);
  if (room.players.size === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === client.id) {
    const nextHost = room.players.keys().next().value;
    if (nextHost) room.hostId = nextHost;
  }
  broadcast(room, { type: 'player_left', playerId: client.id, hostId: room.hostId });
}

function applyAuthoritativeHit(
  room: GameRoom,
  sender: ConnectedPlayer,
  targetId: string,
  hitZone: HitZone,
  rawWeaponId?: WeaponId,
  shooterIdOverride?: string,
  sx?: number,
  sz?: number,
): void {
  if (!VALID_ZONES.has(hitZone)) return;
  const weaponId: WeaponId = isValidWeaponId(rawWeaponId) ? rawWeaponId : sender.state.weaponId || 'm41c';
  const weaponDef = getWeaponDef(weaponId);

  if (targetId.startsWith('bot-')) {
    if (sender.id === room.hostId && shooterIdOverride) {
      const killerPlayer = room.players.get(shooterIdOverride);
      const killerBot = shooterIdOverride.startsWith('bot-')
        ? room.bots.find((b) => b.id === shooterIdOverride)
        : undefined;
      const bot = room.bots.find((b) => b.id === targetId);
      if (killerPlayer || killerBot) {
        if (killerPlayer) {
          killerPlayer.state.kills += 1;
        }
        const scores = Array.from(room.players.values()).map((p) => ({
          id: p.id,
          kills: p.state.kills,
          deaths: p.state.deaths,
        }));
        broadcast(room, {
          type: 'player_killed',
          victimId: targetId,
          victimName: bot?.name ?? 'مقاتل',
          killerId: shooterIdOverride,
          killerName: killerPlayer ? killerPlayer.state.name : (killerBot?.name ?? 'مقاتل'),
          weaponName: weaponDef.shortName,
          headshot: hitZone === 'head',
          scores,
        });
      }
    } else if (sender.id !== room.hostId) {
      const host = room.players.get(room.hostId);
      if (host) {
        send(host.ws, {
          type: 'bot_damage_request',
          botId: targetId,
          attackerId: sender.id,
          attackerName: sender.state.name,
          hitZone,
          weaponId,
        });
      }
    }
    return;
  }

  const target = room.players.get(targetId);
  if (!target || !target.state.alive || target.state.dropPhase === 'plane' || target.state.dropPhase === 'staging') return;

  const isBotShot = typeof shooterIdOverride === 'string' && shooterIdOverride.startsWith('bot-') && sender.id === room.hostId;
  if (!isBotShot && (target.id === sender.id || !sender.state.alive)) return;

  const botAttacker = isBotShot ? room.bots.find((b) => b.id === shooterIdOverride) : null;
  const attackerTeam: TeamId = isBotShot ? (botAttacker?.team ?? 0) : sender.state.team;
  if (room.matchMode === 'duel' && attackerTeam !== 0 && attackerTeam === target.state.team) return;

  const baseDmg = computeWeaponHitDamage(weaponId, hitZone);
  const dmg = isBotShot ? Math.max(6, Math.round(baseDmg * 0.54)) : baseDmg;
  target.state.hp = Math.max(0, target.state.hp - dmg);

  const attackerId = isBotShot ? (shooterIdOverride as string) : sender.id;
  const attackerName = isBotShot ? (botAttacker?.name ?? 'Unit (AI)') : sender.state.name;
  const attackerX = isBotShot ? clampCoord(sx, ARENA_HALF_SIZE) : sender.state.x;
  const attackerZ = isBotShot ? clampCoord(sz, ARENA_HALF_SIZE) : sender.state.z;

  broadcast(room, {
    type: 'player_damaged',
    targetId: target.id,
    hp: target.state.hp,
    attackerId,
    attackerX,
    attackerZ,
    hitZone,
  });

  if (target.state.hp <= 0) {
    target.state.alive = false;
    target.state.deaths += 1;
    if (!isBotShot) {
      sender.state.kills += 1;
    } else if (botAttacker) {
      botAttacker.kills += 1;
    }

    const scores = Array.from(room.players.values()).map((p) => ({
      id: p.id,
      kills: p.state.kills,
      deaths: p.state.deaths,
    }));

    broadcast(room, {
      type: 'player_killed',
      victimId: target.id,
      victimName: target.state.name,
      killerId: attackerId,
      killerName: attackerName,
      weaponName: weaponDef.shortName,
      headshot: hitZone === 'head',
      scores,
    });

    if (room.matchMode !== 'battle_royale') {
      if (target.respawnTimer) clearTimeout(target.respawnTimer);
      target.respawnTimer = setTimeout(() => {
        target.respawnTimer = null;
        if (target.roomCode !== room.code) return;
        const avoid: { x: number; z: number }[] = [];
        room.players.forEach((other) => {
          if (other.id !== target.id && other.state.alive) {
            avoid.push({ x: other.state.x, z: other.state.z });
          }
        });
        const sp =
          room.matchMode === 'duel' && (target.state.team === 1 || target.state.team === 2)
            ? pickTeamSpawn(target.state.team, avoid)
            : pickBestSpawn(avoid);
        target.state.x = sp.x;
        target.state.y = sp.y;
        target.state.z = sp.z;
        target.state.yaw = sp.yaw;
        target.state.pitch = 0;
        target.state.dropPhase = 'ground';
        target.state.hp = MAX_HEALTH;
        target.state.alive = true;

        broadcast(room, {
          type: 'player_respawned',
          playerId: target.id,
          x: sp.x,
          y: sp.y,
          z: sp.z,
          yaw: sp.yaw,
          hp: MAX_HEALTH,
        });
      }, RESPAWN_SECONDS * 1000);
    }
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  wss.on('connection', (ws) => {
    const id = `p-${playerSeq++}-${Math.random().toString(36).slice(2, 6)}`;
    const client: ConnectedPlayer = {
      id,
      ws,
      roomCode: null,
      alivePing: true,
      respawnTimer: null,
      state: {
        id,
        name: 'Operator',
        isBot: false,
        team: 0,
        dropPhase: 'ground',
        weaponId: 'm41c',
        x: 0,
        y: 0,
        z: 38,
        yaw: 0,
        pitch: 0,
        speed: 0,
        grounded: true,
        sliding: false,
        ads: false,
        reloading: false,
        hp: MAX_HEALTH,
        alive: true,
        kills: 0,
        deaths: 0,
        avatar: sanitizeAvatarConfig(null),
      },
    };

    ws.on('pong', () => {
      client.alivePing = true;
    });

    ws.on('message', (raw) => {
      if (Buffer.byteLength(raw as Buffer) > 65536) return;
      let msg: WsClientMessage;
      try {
        msg = JSON.parse(raw.toString()) as WsClientMessage;
      } catch {
        return;
      }

      if (msg.type === 'create_room') {
        leaveCurrentRoom(client);
        const code = generateRoomCode();
        const matchMode: MatchMode = msg.matchMode && VALID_MODES.has(msg.matchMode) ? msg.matchMode : 'battle_royale';
        const modeCap = matchMode === 'battle_royale' ? RANKED_MAX_PLAYERS : MAX_ROOM_PLAYERS;
        const maxPlayers = Math.max(2, Math.min(modeCap, Math.floor(Number(msg.maxPlayers) || modeCap)));
        const maxBotCap = matchMode === 'battle_royale' ? RANKED_MAX_PLAYERS - 1 : 14;
        const botCount = Math.max(0, Math.min(Math.min(maxBotCap, maxPlayers - 1), Math.floor(Number(msg.botCount) || 0)));
        const planeFlight = matchMode === 'battle_royale' ? createPlaneFlightPath() : null;
        const loot = generateMapLoot(matchMode, Date.now());

        const room: GameRoom = {
          code,
          hostId: client.id,
          matchMode,
          maxPlayers,
          botCount,
          planeFlight,
          planeStartedAt: Date.now(),
          players: new Map(),
          bots: [],
          builds: [],
          loot,
        };

        client.roomCode = code;
        client.state.name = cleanName(msg.name);
        client.state.avatar = sanitizeAvatarConfig(msg.avatar);
        client.state.team = matchMode === 'duel' ? 1 : 0;
        client.state.weaponId = matchMode === 'battle_royale' ? 'knife' : isValidWeaponId(msg.weaponId) ? msg.weaponId : 'm41c';
        client.state.kills = 0;
        client.state.deaths = 0;
        positionPlayerForMatchStart(room, client, []);
        room.players.set(client.id, client);
        rooms.set(code, room);

        send(ws, {
          type: 'room_joined',
          roomCode: code,
          playerId: client.id,
          hostId: room.hostId,
          matchMode: room.matchMode,
          botCount: room.botCount,
          maxPlayers: room.maxPlayers,
          planeFlight: getPlaneSnapshot(room),
          players: [client.state],
          bots: [],
          builds: [],
          loot: room.loot,
        });
        return;
      }

      if (msg.type === 'join_room') {
        const code = String(msg.roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
        const room = rooms.get(code);
        if (!room) {
          send(ws, { type: 'error', message: `لم يتم العثور على الغرفة "${code}".` });
          return;
        }
        if (room.players.size >= room.maxPlayers) {
          send(ws, { type: 'error', message: `الغرفة "${code}" ممتلئة (${room.maxPlayers}/${room.maxPlayers}).` });
          return;
        }
        leaveCurrentRoom(client);
        const avoid = Array.from(room.players.values()).map((p) => ({ x: p.state.x, z: p.state.z }));
        client.roomCode = code;
        client.state.name = cleanName(msg.name);
        client.state.avatar = sanitizeAvatarConfig(msg.avatar);
        client.state.team = pickBalancedTeam(room);
        client.state.weaponId = room.matchMode === 'battle_royale' ? 'knife' : 'm41c';
        client.state.kills = 0;
        client.state.deaths = 0;
        positionPlayerForMatchStart(room, client, avoid);
        room.players.set(client.id, client);

        send(ws, {
          type: 'room_joined',
          roomCode: code,
          playerId: client.id,
          hostId: room.hostId,
          matchMode: room.matchMode,
          botCount: room.botCount,
          maxPlayers: room.maxPlayers,
          planeFlight: getPlaneSnapshot(room),
          players: Array.from(room.players.values()).map((p) => p.state),
          bots: room.bots,
          builds: room.builds,
          loot: room.loot,
        });
        broadcast(room, { type: 'player_joined', player: client.state }, client.id);
        return;
      }

      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room) return;

      if (msg.type === 'client_ping') {
        send(ws, { type: 'server_pong', t: Number(msg.t) || 0 });
        return;
      }

      if (msg.type === 'update_state') {
        client.state.x = clampCoord(msg.x, ARENA_HALF_SIZE + 40);
        client.state.y = Math.max(-1, Math.min(185, Number(msg.y) || 0));
        client.state.z = clampCoord(msg.z, ARENA_HALF_SIZE + 40);
        client.state.yaw = Number.isFinite(msg.yaw) ? msg.yaw : 0;
        client.state.pitch = Math.max(-1.55, Math.min(1.55, Number(msg.pitch) || 0));
        client.state.speed = Math.max(0, Math.min(35, Number(msg.speed) || 0));
        client.state.grounded = Boolean(msg.grounded);
        client.state.sliding = Boolean(msg.sliding);
        client.state.ads = Boolean(msg.ads);
        client.state.reloading = Boolean(msg.reloading);
        if (VALID_PHASES.has(msg.dropPhase)) client.state.dropPhase = msg.dropPhase;
        if (isValidWeaponId(msg.weaponId)) client.state.weaponId = msg.weaponId;
        return;
      }

      if (msg.type === 'loot_pickup') {
        const item = room.loot.find((l) => l.id === msg.lootId && !l.taken);
        if (!item) return;
        item.taken = true;
        broadcast(room, { type: 'loot_taken', lootId: item.id, playerId: client.id });
        return;
      }

      if (msg.type === 'player_heal') {
        if (!client.state.alive) return;
        const amt = Math.max(1, Math.min(MEDKIT_HEAL_AMOUNT, Math.round(Number(msg.amount) || 0)));
        client.state.hp = Math.min(MAX_HEALTH, client.state.hp + amt);
        broadcast(room, { type: 'player_healed', playerId: client.id, hp: client.state.hp });
        return;
      }

      if (msg.type === 'switch_team' && room.matchMode === 'duel') {
        client.state.team = client.state.team === 1 ? 2 : 1;
        broadcast(room, { type: 'player_team_changed', playerId: client.id, team: client.state.team });
        return;
      }

      if (msg.type === 'restart_match' && client.id === room.hostId) {
        room.builds = [];
        room.bots = [];
        room.planeFlight = room.matchMode === 'battle_royale' ? createPlaneFlightPath() : null;
        room.planeStartedAt = Date.now();
        room.loot = generateMapLoot(room.matchMode, Date.now());
        const avoid: { x: number; z: number }[] = [];
        room.players.forEach((p) => {
          if (p.respawnTimer) {
            clearTimeout(p.respawnTimer);
            p.respawnTimer = null;
          }
          p.state.kills = 0;
          p.state.deaths = 0;
          positionPlayerForMatchStart(room, p, avoid);
          avoid.push({ x: p.state.x, z: p.state.z });
        });
        broadcast(room, {
          type: 'match_restarted',
          matchMode: room.matchMode,
          planeFlight: getPlaneSnapshot(room),
          players: Array.from(room.players.values()).map((p) => p.state),
          loot: room.loot,
        });
        return;
      }

      if (msg.type === 'build_place') {
        if (!client.state.alive || client.state.dropPhase !== 'ground' || !VALID_BUILDS.has(msg.kind)) return;
        const spec = BUILD_PIECE_SPECS[msg.kind];
        const rot = (((Math.floor(Number(msg.rot) || 0) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
        const x = Math.round(clampCoord(msg.x, ARENA_HALF_SIZE - 2) * 10) / 10;
        const y = Math.max(0, Math.min(28, Math.round((Number(msg.y) || 0) * 10) / 10));
        const z = Math.round(clampCoord(msg.z, ARENA_HALF_SIZE - 2) * 10) / 10;
        const dup = room.builds.some(
          (b) => b.kind === msg.kind && Math.abs(b.x - x) < 0.4 && Math.abs(b.z - z) < 0.4 && Math.abs(b.y - y) < 0.4 && b.rot === rot,
        );
        if (dup) return;
        let removedId: string | undefined;
        if (room.builds.length >= MAX_ROOM_BUILDS) {
          removedId = room.builds.shift()?.id;
        }
        const build: BuiltStructure = {
          id: `b-${buildSeq++}`,
          kind: msg.kind,
          x,
          y,
          z,
          rot,
          hp: spec.maxHp,
          maxHp: spec.maxHp,
          ownerId: client.id,
        };
        room.builds.push(build);
        broadcast(room, { type: 'build_spawned', build, removedId });
        return;
      }

      if (msg.type === 'build_damage') {
        const idx = room.builds.findIndex((b) => b.id === msg.buildId);
        if (idx === -1) return;
        const dmg = Math.max(1, Math.min(110, Math.round(Number(msg.damage) || 0)));
        const target = room.builds[idx];
        target.hp = Math.max(0, target.hp - dmg);
        if (target.hp <= 0) {
          room.builds.splice(idx, 1);
          broadcast(room, { type: 'build_destroyed', buildId: target.id });
        } else {
          broadcast(room, { type: 'build_updated', buildId: target.id, hp: target.hp });
        }
        return;
      }

      if (msg.type === 'update_avatar') {
        client.state.avatar = sanitizeAvatarConfig(msg.avatar);
        broadcast(room, { type: 'avatar_updated', playerId: client.id, avatar: client.state.avatar }, client.id);
        return;
      }

      if (msg.type === 'shoot') {
        const isHostBot = msg.shooterId && msg.shooterId.startsWith('bot-') && client.id === room.hostId;
        broadcast(
          room,
          {
            type: 'shot_fired',
            shooterId: isHostBot ? msg.shooterId! : client.id,
            weaponId: isValidWeaponId(msg.weaponId) ? msg.weaponId : client.state.weaponId,
            ox: clampCoord(msg.ox, 320),
            oy: clampCoord(msg.oy, 130),
            oz: clampCoord(msg.oz, 320),
            hx: clampCoord(msg.hx, 380),
            hy: clampCoord(msg.hy, 140),
            hz: clampCoord(msg.hz, 380),
          },
          client.id,
        );
        return;
      }

      if (msg.type === 'hit') {
        applyAuthoritativeHit(room, client, msg.targetId, msg.hitZone, msg.weaponId, msg.shooterId, msg.sx, msg.sz);
        return;
      }

      if (msg.type === 'bots_sync' && client.id === room.hostId && Array.isArray(msg.bots)) {
        const maxAllowedBots = Math.max(0, room.maxPlayers - room.players.size);
        room.bots = msg.bots.slice(0, Math.min(RANKED_MAX_PLAYERS - 1, maxAllowedBots)).map((b) => ({
          id: String(b.id).slice(0, 16),
          name: cleanName(b.name),
          team: b.team === 1 || b.team === 2 ? b.team : 0,
          dropPhase: VALID_PHASES.has(b.dropPhase) ? b.dropPhase : 'ground',
          weaponId: isValidWeaponId(b.weaponId) ? b.weaponId : 'm41c',
          x: clampCoord(b.x, ARENA_HALF_SIZE + 40),
          y: Math.max(-1, Math.min(130, Number(b.y) || 0)),
          z: clampCoord(b.z, ARENA_HALF_SIZE + 40),
          yaw: Number.isFinite(b.yaw) ? b.yaw : 0,
          pitch: Math.max(-1.55, Math.min(1.55, Number(b.pitch) || 0)),
          speed: Math.max(0, Math.min(30, Number(b.speed) || 0)),
          grounded: Boolean(b.grounded),
          hp: Math.max(0, Math.min(MAX_HEALTH, Number(b.hp) || 0)),
          alive: Boolean(b.alive),
          kills: Math.max(0, Math.floor(Number(b.kills) || 0)),
          deaths: Math.max(0, Math.floor(Number(b.deaths) || 0)),
          avatar: sanitizeAvatarConfig(b.avatar),
        }));
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(client);
    });
  });

  // 20Hz authoritative room state broadcast tick
  setInterval(() => {
    rooms.forEach((room) => {
      if (room.players.size === 0) return;
      const players: CompactTransform[] = [];
      room.players.forEach((p) => {
        players.push({
          id: p.id,
          team: p.state.team,
          dropPhase: p.state.dropPhase,
          weaponId: p.state.weaponId,
          x: p.state.x,
          y: p.state.y,
          z: p.state.z,
          yaw: p.state.yaw,
          pitch: p.state.pitch,
          speed: p.state.speed,
          grounded: p.state.grounded,
          sliding: p.state.sliding,
          ads: p.state.ads,
          reloading: p.state.reloading,
        });
      });
      const payloadWithBots =
        room.bots.length > 0
          ? JSON.stringify({ type: 'state_snapshot', players, bots: room.bots } satisfies WsServerMessage)
          : null;
      const payloadHost = JSON.stringify({ type: 'state_snapshot', players } satisfies WsServerMessage);
      room.players.forEach((p) => {
        if (p.ws.readyState !== WebSocket.OPEN) return;
        p.ws.send(p.id !== room.hostId && payloadWithBots ? payloadWithBots : payloadHost);
      });
    });
  }, 50);

  // Dead-connection heartbeat every 25s
  setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    });
  }, 25000);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Vanguard District server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
