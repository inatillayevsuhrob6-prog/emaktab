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
  const workersText = t.automationSettings.parallelWorkersLabel
    .replace('{n}', String(safeSpeed))
    .replace('{count}', String(safeSpeed));

  if (variant === 'compact') {
    return (
      <div
        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white border border-slate-200 shadow-2xs shrink-0"
        title={`${t.automationSettings.speedTitle}: ${activeLabel} (${workersText})`}
      >
        <Zap
          className={`w-3.5 h-3.5 shrink-0 ${
            safeSpeed >= 4 ? 'text-emerald-600' : 'text-blue-600'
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
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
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
    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Gauge
              className={`w-4 h-4 shrink-0 ${
                safeSpeed >= 4 ? 'text-emerald-600' : 'text-blue-600'
              }`}
            />
            <span className="text-xs font-semibold text-slate-900">
              {t.automationSettings.speedTitle}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold tabular-nums border ${
                safeSpeed >= 4
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-blue-50 border-blue-200 text-blue-700'
              }`}
            >
              {activeLabel} · {workersText}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            {t.automationSettings.speedDesc}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200 shrink-0">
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
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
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
              className={`h-1.5 rounded-full transition-all duration-200 ${
                filled
                  ? safeSpeed >= 4
                    ? 'bg-emerald-500'
                    : 'bg-blue-600'
                  : 'bg-slate-200'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
