import { useState } from 'react';
import { BookOpen, Bot, Flame, Monitor, Plus, Signpost, Smartphone, UserCog, X } from 'lucide-react';
import type { DeviceMode } from '../game/fpsEngine';
import { MATCH_MODE_META, MAX_ROOM_PLAYERS, RANKED_MAX_PLAYERS, RANKED_STAGING_SECONDS, type MatchMode } from '../shared/types';
import { FIREARM_LIST, type WeaponCategory, type WeaponId } from '../shared/weapons';

interface MainMenuProps {
  deviceMode: DeviceMode;
  onSwitchDevice: () => void;
  callsign: string;
  onCallsignChange: (value: string) => void;
  preferredPrimary: WeaponId;
  onPreferredPrimaryChange: (weaponId: WeaponId) => void;
  initialRoomCode: string;
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'error';
  connectionError: string | null;
  onStartRankedBr: () => void;
  onCreateRoom: (botCount: number, matchMode: MatchMode, maxPlayers: number) => void;
  onJoinRoom: (code: string) => void;
  onPlaySolo: (botCount: number, matchMode: MatchMode) => void;
  onOpenStudio: () => void;
}

type ActiveDrawer = 'none' | 'create' | 'join' | 'solo';

const MODE_LIST: MatchMode[] = ['battle_royale', 'arena', 'duel'];
const DUEL_SIZES = [2, 4, 6, 8, 20];

const CATEGORY_ORDER: { id: WeaponCategory; label: string }[] = [
  { id: 'ar', label: 'بنادق هجومية' },
  { id: 'smg', label: 'رشاشات خفيفة' },
  { id: 'shotgun', label: 'بنادق شوتغن' },
  { id: 'sniper', label: 'قناصات ودقة' },
  { id: 'lmg', label: 'رشاشات ثقيلة' },
  { id: 'pistol', label: 'مسدسات' },
];

export function WeaponSelect({
  value,
  onChange,
  label = 'السلاح الأساسي عند البداية (20 سلاحاً متاحاً)',
}: {
  value: WeaponId;
  onChange: (id: WeaponId) => void;
  label?: string;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] text-slate-300">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as WeaponId)}
        className="w-full px-2.5 py-1.5 text-xs text-white bg-[#131922] border border-white/15 focus:border-amber-500 focus:outline-none cursor-pointer"
      >
        {CATEGORY_ORDER.map((cat) => (
          <optgroup key={cat.id} label={cat.label}>
            {FIREARM_LIST.filter((w) => w.category === cat.id).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} — {Math.round(w.damage * w.pellets)} ضرر · {w.fireRateRpm} طلقة/د
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

export function MainMenu({
  deviceMode,
  onSwitchDevice,
  callsign,
  onCallsignChange,
  preferredPrimary,
  onPreferredPrimaryChange,
  initialRoomCode,
  connectionStatus,
  connectionError,
  onStartRankedBr,
  onCreateRoom,
  onJoinRoom,
  onPlaySolo,
  onOpenStudio,
}: MainMenuProps) {
  const [drawer, setDrawer] = useState<ActiveDrawer>(initialRoomCode ? 'join' : 'none');
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [roomMode, setRoomMode] = useState<MatchMode>('battle_royale');
  const [roomMaxPlayers, setRoomMaxPlayers] = useState(RANKED_MAX_PLAYERS);
  const [roomBotCount, setRoomBotCount] = useState(19);
  const [soloMode, setSoloMode] = useState<MatchMode>('battle_royale');
  const [soloBotCount, setSoloBotCount] = useState(19);
  const [showGuide, setShowGuide] = useState(false);

  const isConnecting = connectionStatus === 'connecting';
  const effectiveRoomMax =
    roomMode === 'duel' ? roomMaxPlayers : roomMode === 'battle_royale' ? RANKED_MAX_PLAYERS : MAX_ROOM_PLAYERS;
  const maxAllowedRoomBots = Math.min(roomMode === 'battle_royale' ? RANKED_MAX_PLAYERS - 1 : 14, effectiveRoomMax - 1);
  const clampedRoomBots = Math.min(roomBotCount, maxAllowedRoomBots);

  const handleRoomModeChange = (next: MatchMode) => {
    setRoomMode(next);
    if (next === 'duel') {
      setRoomMaxPlayers(2);
      setRoomBotCount(1);
    } else if (next === 'battle_royale') {
      setRoomMaxPlayers(RANKED_MAX_PLAYERS);
      setRoomBotCount(RANKED_MAX_PLAYERS - 1);
    } else {
      setRoomMaxPlayers(MAX_ROOM_PLAYERS);
      setRoomBotCount(6);
    }
  };

  const handleSoloModeChange = (next: MatchMode) => {
    setSoloMode(next);
    if (next === 'duel') setSoloBotCount(1);
    else if (soloBotCount === 1) setSoloBotCount(9);
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-20 flex flex-col justify-between bg-gradient-to-l from-[#0b0f15]/92 via-[#0b0f15]/56 to-transparent p-6 md:p-11 pointer-events-none overflow-y-auto"
    >
      {/* Top-side prominent red Ranked Battle Royale launch button */}
      <div className="flex flex-wrap items-start justify-between gap-4 pointer-events-none">
        <div className="text-xs font-semibold tracking-wider text-amber-400/95 bg-[#0c1016]/80 border border-white/10 px-3 py-1.5 pointer-events-auto">
          موسم التصنيف · حتى {RANKED_MAX_PLAYERS} مقاتلاً
        </div>

        <button
          type="button"
          onClick={onStartRankedBr}
          className="pointer-events-auto group flex items-center gap-3.5 px-5 py-3.5 bg-red-600 hover:bg-red-500 active:bg-red-700 border-2 border-red-300/80 text-white shadow-[0_10px_32px_rgba(220,38,38,0.48)] transition-colors cursor-pointer touch-manipulation"
        >
          <span className="w-10 h-10 flex items-center justify-center bg-black/25 border border-white/25 shrink-0">
            <Flame className="w-5 h-5 text-amber-300" />
          </span>
          <span className="text-right leading-tight">
            <span className="block font-display text-lg md:text-xl font-black tracking-tight">
              وضع تصنيف الباتل رويال
            </span>
            <span className="block text-[11px] font-semibold text-red-100 tabular-nums mt-0.5">
              {RANKED_MAX_PLAYERS} لاعباً · انتظار {RANKED_STAGING_SECONDS} ثانية بالطائرة · حياة واحدة
            </span>
          </span>
        </button>
      </div>

      <div className="max-w-md w-full my-auto py-4 space-y-6 pointer-events-auto">
        <div className="space-y-2">
          <h1 className="font-display text-5xl md:text-6xl font-black tracking-tight text-white leading-[1.02] text-balance">
            منطقة الطليعة
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed max-w-sm">
            حتى {RANKED_MAX_PLAYERS} لاعباً · هبوط بالمظلات، ساحة فورية، ومبارزة 1 ضد 1 · 20 سلاحاً، غنائم، وبناء سريع
          </p>
        </div>

        <label className="block space-y-1.5 max-w-sm">
          <span className="text-xs font-semibold text-slate-300">اسم المقاتل</span>
          <input
            type="text"
            maxLength={16}
            value={callsign}
            onChange={(e) => onCallsignChange(e.target.value)}
            placeholder="أدخل اسمك"
            className="w-full px-3.5 py-2.5 text-sm font-medium text-white bg-[#0c1016]/92 border border-white/15 focus:border-amber-500 focus:outline-none placeholder:text-slate-500"
          />
        </label>

        <nav className="flex flex-col gap-2.5 max-w-sm" aria-label="أوضاع اللعب">
          <button
            type="button"
            onClick={() => setDrawer((d) => (d === 'create' ? 'none' : 'create'))}
            className="flex items-center justify-between px-4 py-3 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-2.5">
              <Plus className="w-4 h-4" />
              إنشاء غرفة
            </span>
            <span className="text-xs font-semibold text-slate-900/80 tabular-nums">حد أقصى {RANKED_MAX_PLAYERS}</span>
          </button>

          {drawer === 'create' && (
            <div className="bg-[#0c1016]/95 border border-white/15 p-4 space-y-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-slate-300">نوع المباراة</span>
                <div className="grid grid-cols-3 gap-1">
                  {MODE_LIST.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleRoomModeChange(m)}
                      className={`py-1.5 px-2 text-xs cursor-pointer transition-colors border ${
                        roomMode === m
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                          : 'bg-white/6 text-slate-200 border-white/10 hover:text-white'
                      }`}
                    >
                      {MATCH_MODE_META[m].shortLabel}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">{MATCH_MODE_META[roomMode].description}</p>
              </div>

              {roomMode === 'duel' && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">حجم الغرفة</span>
                  <div className="flex items-center gap-1" dir="ltr">
                    {DUEL_SIZES.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          setRoomMaxPlayers(sz);
                          setRoomBotCount((prev) => Math.min(prev, sz - 1));
                        }}
                        className={`px-2 py-1 text-[11px] font-mono tabular-nums cursor-pointer ${
                          roomMaxPlayers === sz
                            ? 'bg-sky-400 text-slate-950 font-semibold'
                            : 'bg-white/8 text-slate-300 hover:text-white'
                        }`}
                      >
                        {sz / 2}v{sz / 2}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {roomMode !== 'battle_royale' && (
                <WeaponSelect value={preferredPrimary} onChange={onPreferredPrimaryChange} />
              )}

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">عدد البوتات بالذكاء الاصطناعي</span>
                  <span className="font-mono tabular-nums text-amber-400">{clampedRoomBots}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={maxAllowedRoomBots}
                  step={1}
                  value={clampedRoomBots}
                  onChange={(e) => setRoomBotCount(Number(e.target.value))}
                  className="w-full"
                />
              </label>

              <button
                type="button"
                disabled={isConnecting}
                onClick={() => onCreateRoom(clampedRoomBots, roomMode, effectiveRoomMax)}
                className="w-full py-2 px-4 text-xs font-bold text-slate-950 bg-white hover:bg-slate-200 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isConnecting ? 'جارٍ إنشاء الغرفة...' : `بدء ${MATCH_MODE_META[roomMode].shortLabel}`}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setDrawer((d) => (d === 'join' ? 'none' : 'join'))}
            className="flex items-center justify-between px-4 py-3 text-sm font-bold text-white bg-[#0c1016]/90 border border-white/15 hover:border-white/40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-2.5">
              <Signpost className="w-4 h-4 text-amber-400" />
              الانضمام لغرفة
            </span>
            <span className="text-xs font-normal text-slate-400">عبر الرمز</span>
          </button>

          {drawer === 'join' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onJoinRoom(roomCode);
              }}
              className="bg-[#0c1016]/95 border border-white/15 p-4 space-y-3"
            >
              <input
                type="text"
                dir="ltr"
                maxLength={8}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="أدخل رمز الغرفة (6 أحرف)"
                className="w-full px-3 py-2 text-sm font-mono tracking-widest uppercase text-center text-white bg-[#131922] border border-white/15 focus:border-amber-500 focus:outline-none placeholder:tracking-normal placeholder:font-sans placeholder:normal-case placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={isConnecting || roomCode.trim().length < 4}
                className="w-full py-2 px-4 text-xs font-bold text-slate-950 bg-white hover:bg-slate-200 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isConnecting ? 'جارٍ الاتصال...' : 'دخول الغرفة'}
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={() => setDrawer((d) => (d === 'solo' ? 'none' : 'solo'))}
            className="flex items-center justify-between px-4 py-3 text-sm font-bold text-white bg-[#0c1016]/90 border border-white/15 hover:border-white/40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-2.5">
              <Bot className="w-4 h-4 text-slate-300" />
              اللعب ضد البوتات
            </span>
            <span className="text-xs font-normal text-slate-400">مباراة فردية</span>
          </button>

          {drawer === 'solo' && (
            <div className="bg-[#0c1016]/95 border border-white/15 p-4 space-y-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-slate-300">نوع المباراة</span>
                <div className="grid grid-cols-3 gap-1">
                  {MODE_LIST.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleSoloModeChange(m)}
                      className={`py-1.5 px-2 text-xs cursor-pointer transition-colors border ${
                        soloMode === m
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                          : 'bg-white/6 text-slate-200 border-white/10 hover:text-white'
                      }`}
                    >
                      {MATCH_MODE_META[m].shortLabel}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">{MATCH_MODE_META[soloMode].description}</p>
              </div>

              {soloMode !== 'battle_royale' && (
                <WeaponSelect value={preferredPrimary} onChange={onPreferredPrimaryChange} />
              )}

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">{soloMode === 'duel' ? 'عدد المقاتلين' : 'عدد الخصوم'}</span>
                <div className="flex items-center gap-1" dir="ltr">
                  {(soloMode === 'battle_royale' ? [9, 19, 29, 39, 49] : [1, 3, 7, 11, 15]).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setSoloBotCount(n)}
                      className={`px-2 py-1 text-xs font-mono tabular-nums cursor-pointer transition-colors ${
                        soloBotCount === n
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'bg-white/8 text-slate-300 hover:text-white'
                      }`}
                    >
                      {n === 1 && soloMode === 'duel' ? '1v1' : n}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onPlaySolo(soloBotCount, soloMode)}
                className="w-full py-2 px-4 text-xs font-bold text-slate-950 bg-white hover:bg-slate-200 transition-colors cursor-pointer"
              >
                {soloMode === 'battle_royale' ? 'الصعود إلى الطائرة' : 'بدء المباراة الفردية'}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenStudio}
            className="flex items-center justify-between px-4 py-3 text-sm font-bold text-white bg-[#0c1016]/90 border border-white/15 hover:border-white/40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-2.5">
              <UserCog className="w-4 h-4 text-slate-300" />
              تخصيص الشخصية
            </span>
            <span className="text-xs font-normal text-slate-400">استوديو 3D</span>
          </button>
        </nav>

        {connectionError && (
          <p role="alert" className="text-xs font-medium text-red-300 bg-red-950/90 border border-red-500/40 px-3.5 py-2.5 max-w-sm">
            {connectionError}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300 pointer-events-auto pt-3">
        <span>
          {deviceMode === 'mobile'
            ? 'تحكم الهاتف: عصا الحركة يساراً (ادفع للأعلى للركض) · اسحب يميناً للتصويب · أزرار قتال متعددة اللمس'
            : 'WASD حركة · T قفز من الطائرة · F التقاط · H إسعاف · 1-3 أسلحة · C انزلاق · E/Q بناء · R تلقيم/تدوير · M خريطة · Tab النتائج'}
        </span>
        <div className="flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={onSwitchDevice}
            className="inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            {deviceMode === 'mobile' ? <Smartphone className="w-3.5 h-3.5" /> : <Monitor className="w-3.5 h-3.5" />}
            {deviceMode === 'mobile' ? 'هاتف · التبديل للكمبيوتر' : 'كمبيوتر · التبديل للهاتف'}
          </button>
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="inline-flex items-center gap-1.5 text-slate-200 hover:text-amber-400 transition-colors cursor-pointer underline underline-offset-4 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            دليل اللعب الجماعي
          </button>
        </div>
      </div>

      {showGuide && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 pointer-events-auto">
          <div className="w-full max-w-lg bg-[#0e131b] border border-white/15 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">إعداد خادم اللعب الجماعي</h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق الدليل"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <p>
                تعمل الغرف الجماعية مباشرة عبر خادم WebSocket المدمج (<span className="font-mono text-slate-100">/ws</span>) على المنفذ <span className="font-mono text-slate-100">3000</span>. اختر <span className="text-white font-semibold">باتل رويال</span> أو <span className="text-white font-semibold">الساحة</span> أو <span className="text-white font-semibold">مبارزة</span> وشارك الرمز المكون من 6 أحرف مع حتى {MAX_ROOM_PLAYERS} لاعباً.
              </p>

              <div className="space-y-1">
                <div className="font-semibold text-white">التشغيل محلياً أو على الشبكة</div>
                <pre dir="ltr" className="bg-[#090c11] border border-white/10 p-3 font-mono text-[11px] text-amber-300 overflow-x-auto text-left">
{`npm install
npm run dev
# http://localhost:3000`}
                </pre>
              </div>

              <div className="space-y-1">
                <div className="font-semibold text-white">استضافة الإنتاج</div>
                <pre dir="ltr" className="bg-[#090c11] border border-white/10 p-3 font-mono text-[11px] text-slate-200 overflow-x-auto text-left">
{`npm run build
NODE_ENV=production npx tsx server.ts`}
                </pre>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
