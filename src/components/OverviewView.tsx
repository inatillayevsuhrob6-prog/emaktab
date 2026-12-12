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

interface OverviewViewProps {
  t: Translations;
  accounts: EmaktabAccount[];
  sessions: Record<string, SessionSnapshot>;
  runs: ExecutionRunState[];
  activities: ActivityLog[];
  schedulerSettings: SchedulerSettings;
  batchJob: BatchLoginJob | null;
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
      accent: 'text-slate-100',
      iconColor: 'text-slate-400',
      icon: Users,
    },
    {
      label: t.overview.connectedAccounts,
      value: connectedCount,
      accent: 'text-emerald-400',
      iconColor: 'text-emerald-400/80',
      icon: CheckCircle2,
    },
    {
      label: t.overview.disconnectedAccounts,
      value: disconnectedCount,
      accent: 'text-slate-300',
      iconColor: 'text-slate-500',
      icon: WifiOff,
    },
    {
      label: t.overview.activeOperations,
      value: activeOps,
      accent: 'text-blue-400',
      iconColor: 'text-blue-400/80',
      icon: Activity,
    },
    {
      label: t.overview.completedOperations,
      value: completedOps,
      accent: 'text-violet-400',
      iconColor: 'text-violet-400/80',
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
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            {t.overview.title}
          </h1>
          <p className="text-sm text-slate-400 mt-1">{t.overview.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={connectingAll || batchJob?.status === 'running' || accounts.length === 0}
            onClick={() => void onConnectAll()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{t.overview.quickConnectAll}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('live_browser')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0D121D] hover:bg-white/[0.06] border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-blue-400" />
            <span>{t.overview.openLiveWindow}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ai_assistant')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0D121D] hover:bg-white/[0.06] border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              className="p-4 rounded-2xl bg-[#0D121D] border border-white/[0.07] hover:border-white/[0.12] transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2 text-slate-400">
                <span className="text-xs font-medium truncate">{item.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${item.iconColor}`} />
              </div>
              <div className={`font-display text-3xl font-semibold tabular-nums ${item.accent}`}>
                {item.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Daily Auto-Login & Live Batch Summary Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 p-5 rounded-2xl bg-[#0D121D] border border-white/[0.07] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <CalendarClock className="w-4 h-4 text-blue-400 shrink-0" />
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

        <div className="lg:col-span-6 p-5 rounded-2xl bg-[#0D121D] border border-white/[0.07] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-sm font-semibold text-white truncate">
              {t.scheduler.batchTitle}
            </h2>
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
              <div className="h-1.5 w-full rounded-full bg-[#070A11] overflow-hidden border border-white/[0.06]">
                <div
                  style={{ width: `${batchPct}%` }}
                  className="h-full bg-gradient-to-r from-blue-500 to-emerald-400 transition-all duration-300"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
                <span className="text-slate-300">
                  {batchJob.completed}/{batchJob.total} ({batchPct}%) · {t.scheduler.succeededLabel}:{' '}
                  {batchJob.succeeded}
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
        <div className="lg:col-span-5 p-5 rounded-2xl bg-[#0D121D] border border-white/[0.07] flex flex-col justify-between gap-5">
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
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  {t.accounts.addAccount}
                </button>
              </div>
            ) : (
              <>
                <div className="h-2.5 w-full rounded-full overflow-hidden bg-[#070A11] border border-white/[0.06] flex">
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
        <div className="lg:col-span-7 p-5 rounded-2xl bg-[#0D121D] border border-white/[0.07] flex flex-col gap-4">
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
