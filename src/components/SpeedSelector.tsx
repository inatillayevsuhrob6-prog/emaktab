import { Gauge, Zap } from 'lucide-react';
import type { Translations } from '../lib/i18n.ts';

interface SpeedSelectorProps {
  t: Translations;
  speedMultiplier: number;
  onChangeSpeed: (speed: number) => void;
  disabled?: boolean;
  variant?: 'compact' | 'full';
}

const SPEED_OPTIONS = [1, 2, 3, 4, 5] as const;

export function SpeedSelector({
  t,
  speedMultiplier,
  onChangeSpeed,
  disabled = false,
  variant = 'compact',
}: SpeedSelectorProps) {
  const safeSpeed = Math.max(1, Math.min(5, Math.round(speedMultiplier || 3)));
  const activeLabel = t.automationSettings.speedLevels[safeSpeed - 1] || `${safeSpeed}x`;
  const workersText = t.automationSettings.parallelWorkersLabel.replace(
    '{count}',
    String(safeSpeed),
  );

  if (variant === 'compact') {
    return (
      <div
        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-[#070A12] border border-white/[0.08] shrink-0"
        title={`${t.automationSettings.speedTitle}: ${activeLabel} (${workersText})`}
      >
        <Zap
          className={`w-3.5 h-3.5 shrink-0 ${
            safeSpeed >= 4 ? 'text-emerald-400' : 'text-blue-400'
          }`}
        />
        <div className="inline-flex items-center gap-0.5">
          {SPEED_OPTIONS.map((lvl) => {
            const active = safeSpeed === lvl;
            return (
              <button
                key={lvl}
                type="button"
                disabled={disabled}
                onClick={() => onChangeSpeed(lvl)}
                className={`px-2 py-1 rounded-lg font-mono text-[11px] font-semibold tabular-nums transition-all whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                  active
                    ? lvl >= 4
                      ? 'bg-emerald-500 text-slate-950 shadow-[0_0_14px_rgba(16,185,129,0.45)]'
                      : 'bg-blue-600 text-white shadow-[0_0_12px_rgba(37,99,235,0.45)]'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                {lvl}x
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl bg-[#070A12] border border-white/[0.08] space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Gauge
              className={`w-4 h-4 shrink-0 ${
                safeSpeed >= 4 ? 'text-emerald-400' : 'text-blue-400'
              }`}
            />
            <span className="text-xs font-semibold text-white">
              {t.automationSettings.speedTitle}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold tabular-nums border ${
                safeSpeed >= 4
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-blue-500/15 border-blue-500/35 text-blue-300'
              }`}
            >
              {activeLabel} · {workersText}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {t.automationSettings.speedDesc}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D121E] border border-white/[0.08] shrink-0">
          {SPEED_OPTIONS.map((lvl) => {
            const active = safeSpeed === lvl;
            return (
              <button
                key={lvl}
                type="button"
                disabled={disabled}
                onClick={() => onChangeSpeed(lvl)}
                className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold tabular-nums transition-all cursor-pointer disabled:opacity-50 ${
                  active
                    ? lvl >= 4
                      ? 'bg-emerald-500 text-slate-950 shadow-[0_0_16px_rgba(16,185,129,0.45)]'
                      : 'bg-blue-600 text-white shadow-[0_0_14px_rgba(37,99,235,0.45)]'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                {lvl}x
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle 5-segment speed gauge */}
      <div className="grid grid-cols-5 gap-1.5">
        {SPEED_OPTIONS.map((lvl) => {
          const filled = lvl <= safeSpeed;
          return (
            <div
              key={lvl}
              className={`h-1 rounded-full transition-all duration-200 ${
                filled
                  ? safeSpeed >= 4
                    ? 'bg-emerald-400'
                    : 'bg-blue-500'
                  : 'bg-white/[0.06]'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
