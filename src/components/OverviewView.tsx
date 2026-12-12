import {
  Activity,
  Bot,
  CalendarClock,
  CheckCircle2,
  Globe,
  Monitor,
  Play,
  Smartphone,
  Users,
  WifiOff,
  Zap,
} from 'lucide-react';
import type {
  ActivityLog,
  BatchLoginJob,
  DashboardSection,
  EmaktabAccount,
  ExecutionRunState,
  SchedulerSettings,
  SessionSnapshot,
} from '../types/nexus.ts';
import type { Translations } from '../lib/i18n.ts';
import { StatusIndicator } from './StatusIndicator.tsx';
import { SpeedSelector } from './SpeedSelector.tsx';

interface OverviewViewProps {
  t: Translations;
  accounts: EmaktabAccount[];
  sessions: Record<string, SessionSnapshot>;
  runs: ExecutionRunState[];
  activities: ActivityLog[];
  schedulerSettings: SchedulerSettings;
  batchJob: BatchLoginJob | null;
  speedMultiplier: number;
  onChangeSpeed: (speed: number) => void;
  onNavigate: (section: DashboardSection) => void;
  onConnectAll: () => Promise<void>;
  connectingAll: boolean;
}

export function OverviewView({
  t,
  accounts,
  sessions,
  runs,
  activities,
  schedulerSettings,
  batchJob,
  speedMultiplier,
  onChangeSpeed,
  onNavigate,
  onConnectAll,
  connectingAll,
}: OverviewViewProps) {
  const totalAccounts = accounts.length;
  const connectedCount = accounts.filter(
    (a) => (sessions[a.id]?.status || a.lastStatus) === 'connected',
  ).length;
  const actionOrPausedCount = accounts.filter((a) => {
    const st = sessions[a.id]?.status || a.lastStatus;
    return st === 'connecting' || st === 'requires_action' || st === 'paused';
  }).length;
  const errorCount = accounts.filter(
    (a) => (sessions[a.id]?.status || a.lastStatus) === 'error',
  ).length;
  const disconnectedCount = Math.max(
    0,
    totalAccounts - connectedCount - actionOrPausedCount - errorCount,
  );

  const activeOps =
    runs.filter(
      (r) =>
        r.status === 'running' || r.status === 'planning' || r.status === 'awaiting_confirmation',
    ).length +
    Object.values(sessions).filter((s) => s.status === 'connecting').length +
    (batchJob?.status === 'running' ? 1 : 0);

  const completedOps = runs.filter((r) => r.status === 'completed').length;

  const kpis = [
    {
      label: t.overview.totalAccounts,
      value: totalAccounts,
      accent: 'text-white',
      iconColor: 'text-slate-300',
      iconBg: 'bg-white/[0.04] border-white/[0.08]',
      icon: Users,
    },
    {
      label: t.overview.connectedAccounts,
      value: connectedCount,
      accent: 'text-emerald-400',
      iconColor: 'text-emerald-400',
      iconBg: 'bg-emerald-500/12 border-emerald-500/25',
      icon: CheckCircle2,
    },
    {
      label: t.overview.disconnectedAccounts,
      value: disconnectedCount,
      accent: 'text-slate-300',
      iconColor: 'text-slate-400',
      iconBg: 'bg-white/[0.03] border-white/[0.07]',
      icon: WifiOff,
    },
    {
      label: t.overview.activeOperations,
      value: activeOps,
      accent: 'text-blue-400',
      iconColor: 'text-blue-400',
      iconBg: 'bg-blue-500/12 border-blue-500/25',
      icon: Activity,
    },
    {
      label: t.overview.completedOperations,
      value: completedOps,
      accent: 'text-violet-400',
      iconColor: 'text-violet-400',
      iconBg: 'bg-violet-500/12 border-violet-500/25',
      icon: Bot,
    },
  ];

  const denom = Math.max(totalAccounts, 1);
  const connectedPct = (connectedCount / denom) * 100;
  const activePct = (actionOrPausedCount / denom) * 100;
  const errorPct = (errorCount / denom) * 100;
  const disconnectedPct = Math.max(0, 100 - connectedPct - activePct - errorPct);

  const batchPct =
    batchJob && batchJob.total > 0 ? Math.round((batchJob.completed / batchJob.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            {t.overview.title}
          </h1>
          <p className="text-sm text-slate-400 mt-1">{t.overview.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <SpeedSelector
            t={t}
            speedMultiplier={speedMultiplier}
            onChangeSpeed={onChangeSpeed}
            disabled={connectingAll || batchJob?.status === 'running'}
          />
          <button
            type="button"
            disabled={connectingAll || batchJob?.status === 'running' || accounts.length === 0}
            onClick={() => void onConnectAll()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nexus-btn-primary disabled:opacity-50 text-xs font-semibold text-white transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{t.overview.quickConnectAll}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('live_browser')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl nexus-btn-ghost text-xs font-medium text-slate-200 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-blue-400" />
            <span>{t.overview.openLiveWindow}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ai_assistant')}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl nexus-btn-ghost text-xs font-medium text-slate-200 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Bot className="w-3.5 h-3.5 text-violet-400" />
            <span>{t.overview.openAiConsole}</span>
          </button>
        </div>
      </div>

      {/* 5-Column Real KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="p-4 rounded-2xl nexus-panel hover:border-white/[0.14] transition-colors flex flex-col justify-between gap-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400 truncate">{item.label}</span>
                <div
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${item.iconBg}`}
                >
                  <Icon className={`w-3.5 h-3.5 ${item.iconColor}`} />
                </div>
              </div>
              <div className={`font-display text-3xl font-bold tabular-nums tracking-tight ${item.accent}`}>
                {item.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Daily Auto-Login & Live Batch Summary Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 p-5 rounded-2xl nexus-panel flex flex-col justify-between gap-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-blue-500/12 border border-blue-500/25 flex items-center justify-center shrink-0">
                <CalendarClock className="w-4 h-4 text-blue-400" />
              </div>
              <h2 className="font-display text-sm font-semibold text-white truncate">
                {t.scheduler.title}
              </h2>
            </div>
            <StatusIndicator
              status={schedulerSettings.enabled ? 'connected' : 'disconnected'}
              label={
                schedulerSettings.enabled ? t.scheduler.armedBadge : t.scheduler.disarmedBadge
              }
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <div className="font-mono text-slate-200 tabular-nums">
              {schedulerSettings.dailyTime} · {schedulerSettings.timezone}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('accounts')}
              className="text-blue-400 hover:text-blue-300 font-medium cursor-pointer"
            >
              {t.nav.accounts}
            </button>
          </div>
          {schedulerSettings.lastRunDate && (
            <div className="text-[11px] font-mono text-slate-400 truncate">
              {t.scheduler.lastRunLabel}: {schedulerSettings.lastRunDate} ·{' '}
              {schedulerSettings.lastRunSummary}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 p-5 rounded-2xl nexus-panel flex flex-col justify-between gap-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4 text-emerald-400" />
              </div>
              <h2 className="font-display text-sm font-semibold text-white truncate">
                {t.scheduler.batchTitle}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] font-mono text-[10px] font-semibold text-blue-300 tabular-nums">
                {batchJob?.speedMultiplier || speedMultiplier}x
              </span>
            </div>
            {batchJob ? (
              <StatusIndicator
                status={batchJob.status}
                label={t.statuses[batchJob.status as keyof typeof t.statuses] || batchJob.status}
              />
            ) : (
              <span className="text-xs text-slate-500">{t.common.noData}</span>
            )}
          </div>

          {batchJob ? (
            <>
              <div className="h-2 w-full rounded-full bg-[#060910] overflow-hidden border border-white/[0.07]">
                <div
                  style={{ width: `${batchPct}%` }}
                  className="h-full bg-gradient-to-r from-blue-500 to-emerald-400 transition-all duration-300"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
                <span className="text-slate-300">
                  {batchJob.completed}/{batchJob.total} ({batchPct}%) · {t.scheduler.succeededLabel}:{' '}
                  {batchJob.succeeded}
                  {typeof batchJob.elapsedMs === 'number' && batchJob.elapsedMs > 0
                    ? ` · ${(batchJob.elapsedMs / 1000).toFixed(1)}s`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('live_browser')}
                  className="font-sans text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                >
                  {t.overview.openLiveWindow}
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
              <span>
                {accounts.length > 0
                  ? `${accounts.length} · ${t.accounts.connectAll}`
                  : t.accounts.emptyDesc}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('live_browser')}
                className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.overview.openLiveWindow}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Analytics + Recent Activity Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Session Distribution */}
        <div className="lg:col-span-5 p-5 rounded-2xl nexus-panel flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              {t.overview.sessionDistribution}
            </h2>

            {totalAccounts === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-sm text-slate-400">{t.overview.emptyAccountsHint}</p>
                <button
                  type="button"
                  onClick={() => onNavigate('accounts')}
                  className="px-4 py-2 rounded-xl nexus-btn-primary text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  {t.accounts.addAccount}
                </button>
              </div>
            ) : (
              <>
                <div className="h-2.5 w-full rounded-full overflow-hidden bg-[#060910] border border-white/[0.07] flex">
                  {connectedPct > 0 && (
                    <div
                      style={{ width: `${connectedPct}%` }}
                      className="h-full bg-emerald-500 transition-all duration-300"
                    />
                  )}
                  {activePct > 0 && (
                    <div
                      style={{ width: `${activePct}%` }}
                      className="h-full bg-amber-500 transition-all duration-300"
                    />
                  )}
                  {errorPct > 0 && (
                    <div
                      style={{ width: `${errorPct}%` }}
                      className="h-full bg-rose-500 transition-all duration-300"
                    />
                  )}
                  {disconnectedPct > 0 && (
                    <div
                      style={{ width: `${disconnectedPct}%` }}
                      className="h-full bg-slate-700/80 transition-all duration-300"
                    />
                  )}
                </div>

                <div className="divide-y divide-white/[0.06]">
                  {accounts.slice(0, 8).map((acc) => {
                    const live = sessions[acc.id];
                    const st = live?.status || acc.lastStatus || 'disconnected';
                    const portalAt = live?.portalLastActivityAt || acc.portalLastActivityAt || '';
                    const portalType =
                      (live?.portalDeviceType && live.portalDeviceType !== 'unknown'
                        ? live.portalDeviceType
                        : acc.portalDeviceType) || '';
                    const nexusAt = live?.lastLoginAt || acc.lastLoginAt || '';
                    return (
                      <div
                        key={acc.id}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-200 truncate flex items-center gap-1.5">
                            <span className="truncate">{acc.label}</span>
                            {portalType === 'mobile' && (
                              <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            )}
                            {portalType === 'desktop' && (
                              <Monitor className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-slate-500 truncate font-mono text-[11px]">
                            {acc.username}
                            {portalAt
                              ? ` · ${portalAt}`
                              : nexusAt
                                ? ` · ${new Date(nexusAt).toLocaleString()}`
                                : ''}
                          </div>
                        </div>
                        <StatusIndicator
                          status={st}
                          label={t.statuses[st as keyof typeof t.statuses] || st}
                        />
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Recent Activity Feed */}
        <div className="lg:col-span-7 p-5 rounded-2xl nexus-panel flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-base font-semibold text-white">
              {t.overview.recentActivity}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('activity_history')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap cursor-pointer"
            >
              {t.nav.activityHistory}
            </button>
          </div>

          {activities.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">{t.common.noData}</div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {activities.slice(0, 8).map((act) => (
                <div key={act.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-medium text-slate-200">{act.action}</span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="text-slate-400 truncate">{act.accountLabel || 'System'}</span>
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-1">{act.details}</p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                    {new Date(act.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
