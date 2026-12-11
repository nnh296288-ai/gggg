import { Monitor, Smartphone } from 'lucide-react';
import type { DeviceMode } from '../game/fpsEngine';

interface DeviceSelectOverlayProps {
  onSelect: (mode: DeviceMode) => void;
}

export function DeviceSelectOverlay({ onSelect }: DeviceSelectOverlayProps) {
  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#090d13]/82 p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="device-select-title"
    >
      <div className="w-full max-w-xl bg-[#0c1118]/96 border border-white/15 p-7 md:p-9 space-y-6">
        <div className="space-y-2 text-center">
          <div className="text-xs font-bold tracking-widest text-amber-400">
            منطقة الطليعة · VANGUARD DISTRICT
          </div>
          <h1
            id="device-select-title"
            className="font-display text-3xl md:text-4xl font-extrabold tracking-tight text-white leading-snug text-balance"
          >
            هل تلعب على هاتف أم كمبيوتر؟
          </h1>
          <p className="text-xs md:text-sm text-slate-300">
            اختر طريقة التحكم المناسبة لجهازك. يمكنك التبديل في أي وقت من القائمة أو شاشة الإيقاف.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => onSelect('mobile')}
            className="group flex flex-col items-start gap-3 p-5 bg-[#121924] hover:bg-[#192333] border border-white/15 hover:border-amber-400 text-right transition-colors cursor-pointer touch-manipulation"
          >
            <div className="w-11 h-11 flex items-center justify-center bg-amber-500/14 border border-amber-400/40 text-amber-400 group-hover:bg-amber-500 group-hover:text-slate-950 transition-colors">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="font-display text-2xl font-extrabold text-white leading-tight">
                هاتف
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                عصا تحكم افتراضية مع ركض، وسحب باللمس للتصويب، وأزرار قتال وبناء متعددة اللمس.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelect('pc')}
            className="group flex flex-col items-start gap-3 p-5 bg-[#121924] hover:bg-[#192333] border border-white/15 hover:border-amber-400 text-right transition-colors cursor-pointer touch-manipulation"
          >
            <div className="w-11 h-11 flex items-center justify-center bg-amber-500/14 border border-amber-400/40 text-amber-400 group-hover:bg-amber-500 group-hover:text-slate-950 transition-colors">
              <Monitor className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="font-display text-2xl font-extrabold text-white leading-tight">
                كمبيوتر
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                تصويب مباشر بالماوس (Pointer Lock)، وحركة عبر WASD، واختصارات لوحة المفاتيح الكاملة.
              </p>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
