import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Edit2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  KeyRound,
  Loader2,
  Monitor,
  Play,
  Plus,
  PowerOff,
  Search,
  Smartphone,
  Trash2,
} from 'lucide-react';
import type {
  BatchLoginJob,
  EmaktabAccount,
  SchedulerSettings,
  SessionSnapshot,
} from '../types/nexus.ts';
import type { Translations } from '../lib/i18n.ts';
import { StatusIndicator } from './StatusIndicator.tsx';
import { SpeedSelector } from './SpeedSelector.tsx';

interface AccountsViewProps {
  t: Translations;
  accounts: EmaktabAccount[];
  sessions: Record<string, SessionSnapshot>;
  schedulerSettings: SchedulerSettings;
  batchJob: BatchLoginJob | null;
  speedMultiplier: number;
  onChangeSpeed: (speed: number) => void;
  onSaveAccount: (input: {
    id?: string;
    label: string;
    username: string;
    password: string;
    rememberAccount: boolean;
  }) => Promise<void>;
  onBulkSaveAccounts: (
    items: Array<{
      label: string;
      username: string;
      password: string;
      rememberAccount: boolean;
    }>,
  ) => Promise<void>;
  onSaveScheduler: (next: SchedulerSettings) => Promise<void>;
  onDeleteAccount: (account: EmaktabAccount) => Promise<void>;
  onConnectAccount: (
    account: EmaktabAccount,
    ephemeralPassword?: string,
    saveToVault?: boolean,
  ) => Promise<void>;
  onDisconnectAccount: (account: EmaktabAccount) => Promise<void>;
  onConnectAll: () => Promise<void>;
  onOpenLiveBrowser: (accountId: string) => void;
  connectingAll: boolean;
}

function hasSavedPassword(acc: EmaktabAccount): boolean {
  return Boolean(
    acc.rememberAccount && acc.encryptedPassword && acc.encryptedPassword !== 'ephemeral',
  );
}

function parseBulkLines(raw: string): Array<{ label: string; username: string; password: string }> {
  const results: Array<{ label: string; username: string; password: string }> = [];
  const lines = raw.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    let parts: string[] = [];
    if (trimmed.includes('\t')) {
      parts = trimmed.split('\t').map((p) => p.trim());
    } else if (trimmed.includes('|')) {
      parts = trimmed.split('|').map((p) => p.trim());
    } else if (trimmed.includes(';')) {
      parts = trimmed.split(';').map((p) => p.trim());
    } else if (trimmed.includes(',')) {
      parts = trimmed.split(',').map((p) => p.trim());
    } else {
      parts = trimmed.split(/\s+/).map((p) => p.trim());
    }

    const cleaned = parts.filter((p) => p.length > 0);
    if (cleaned.length >= 3) {
      const password = cleaned[cleaned.length - 1];
      const username = cleaned[cleaned.length - 2];
      const label = cleaned.slice(0, cleaned.length - 2).join(' ');
      if (username && password) {
        results.push({ label: label || username, username, password });
      }
    } else if (cleaned.length === 2) {
      const [username, password] = cleaned;
      if (username && password) {
        results.push({ label: username, username, password });
      }
    }
  }

  return results;
}

const TIMEZONE_OPTIONS = [
  'Asia/Tashkent',
  'Asia/Samarkand',
  'Asia/Almaty',
  'Europe/Moscow',
  'UTC',
];

export function AccountsView({
  t,
  accounts,
  sessions,
  schedulerSettings,
  batchJob,
  speedMultiplier,
  onChangeSpeed,
  onSaveAccount,
  onBulkSaveAccounts,
  onSaveScheduler,
  onDeleteAccount,
  onConnectAccount,
  onDisconnectAccount,
  onConnectAll,
  onOpenLiveBrowser,
  connectingAll,
}: AccountsViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmaktabAccount | null>(null);
  const [label, setLabel] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberAccount, setRememberAccount] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const [schedDraft, setSchedDraft] = useState<SchedulerSettings>(schedulerSettings);
  const [savingSched, setSavingSched] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<EmaktabAccount | null>(null);
  const [ephemeralTarget, setEphemeralTarget] = useState<EmaktabAccount | null>(null);
  const [ephemeralPassword, setEphemeralPassword] = useState('');
  const [ephemeralShow, setEphemeralShow] = useState(false);
  const [ephemeralSaveToVault, setEphemeralSaveToVault] = useState(true);
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);

  useEffect(() => {
    setSchedDraft(schedulerSettings);
  }, [schedulerSettings]);

  const parsedBulk = useMemo(() => parseBulkLines(bulkText), [bulkText]);
  const unrememberedAccounts = useMemo(
    () => accounts.filter((acc) => !hasSavedPassword(acc)),
    [accounts],
  );

  const filtered = accounts.filter((acc) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return acc.label.toLowerCase().includes(q) || acc.username.toLowerCase().includes(q);
  });

  const batchRunning = batchJob?.status === 'running' || batchJob?.status === 'paused';

  const openAdd = () => {
    setEditing(null);
    setLabel('');
    setUsername('');
    setPassword('');
    setRememberAccount(true);
    setShowPassword(false);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (acc: EmaktabAccount) => {
    setEditing(acc);
    setLabel(acc.label);
    setUsername(acc.username);
    setPassword('');
    setRememberAccount(acc.rememberAccount);
    setShowPassword(false);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!label.trim() || !username.trim()) {
      setFormError(t.accounts.labelUsernameRequired);
      return;
    }
    if (rememberAccount && !password && (!editing || !hasSavedPassword(editing))) {
      setFormError(t.accounts.passwordRequiredForRemembered);
      return;
    }
    setSaving(true);
    try {
      await onSaveAccount({
        id: editing?.id,
        label: label.trim(),
        username: username.trim(),
        password,
        rememberAccount,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t.statuses.error);
    } finally {
      setSaving(false);
    }
  };

  const handleBulkSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBulkError(null);
    if (parsedBulk.length === 0) {
      setBulkError(t.accounts.bulkEnterValidLine);
      return;
    }
    setBulkSaving(true);
    try {
      await onBulkSaveAccounts(
        parsedBulk.map((item) => ({
          ...item,
          rememberAccount: true,
        })),
      );
      setBulkText('');
      setBulkOpen(false);
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : t.statuses.error);
    } finally {
      setBulkSaving(false);
    }
  };

  const handleSchedulerSave = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSched(true);
    try {
      await onSaveScheduler(schedDraft);
    } finally {
      setSavingSched(false);
    }
  };

  const openPasswordPrompt = (acc: EmaktabAccount) => {
    setEphemeralTarget(acc);
    setEphemeralPassword('');
    setEphemeralShow(false);
    setEphemeralSaveToVault(true);
  };

  const handleConnectClick = async (acc: EmaktabAccount) => {
    if (!hasSavedPassword(acc)) {
      openPasswordPrompt(acc);
      return;
    }
    setBusyAccountId(acc.id);
    try {
      await onConnectAccount(acc);
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleEphemeralSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ephemeralTarget || !ephemeralPassword) return;
    const target = ephemeralTarget;
    const pwd = ephemeralPassword;
    const saveChoice = ephemeralSaveToVault;
    setEphemeralTarget(null);
    setEphemeralPassword('');
    setBusyAccountId(target.id);
    try {
      await onConnectAccount(target, pwd, saveChoice);
    } finally {
      setBusyAccountId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Primary Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            {t.accounts.title}
          </h1>
          <p className="text-sm text-slate-400 mt-1">{t.accounts.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <SpeedSelector
            t={t}
            speedMultiplier={speedMultiplier}
            onChangeSpeed={onChangeSpeed}
            disabled={connectingAll || batchRunning}
          />
          <button
            type="button"
            disabled={connectingAll || batchRunning || accounts.length === 0}
            onClick={() => void onConnectAll()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 border border-emerald-500/35 text-xs font-semibold text-emerald-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-[inset_0_1px_0_rgba(16,185,129,0.2)]"
          >
            {connectingAll || batchRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
            ) : (
              <Play className="w-3.5 h-3.5 text-emerald-400" />
            )}
            <span>{t.accounts.connectAll}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setBulkError(null);
              setBulkOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nexus-btn-ghost text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-violet-400" />
            <span>{t.accounts.bulkImportBtn}</span>
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nexus-btn-primary text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t.accounts.addAccount}</span>
          </button>
        </div>
      </div>

      {/* Daily Auto-Login Scheduler Card */}
      <form
        onSubmit={(e) => void handleSchedulerSave(e)}
        className="p-5 rounded-2xl nexus-panel space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0 mt-0.5">
              <CalendarClock className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-base font-semibold text-white">
                  {t.scheduler.title}
                </h2>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <StatusIndicator
                  status={schedDraft.enabled ? 'connected' : 'disconnected'}
                  label={schedDraft.enabled ? t.scheduler.armedBadge : t.scheduler.disarmedBadge}
                />
              </div>
              <p className="text-xs text-slate-400 mt-1">{t.scheduler.subtitle}</p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#070A11] border border-white/[0.08] cursor-pointer shrink-0 hover:border-white/[0.15] transition-colors">
            <input
              type="checkbox"
              checked={schedDraft.enabled}
              onChange={(e) => setSchedDraft((s) => ({ ...s, enabled: e.target.checked }))}
              className="rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-xs font-medium text-slate-200 whitespace-nowrap">
              {t.scheduler.enableLabel}
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.scheduler.dailyTimeLabel}
            </label>
            <input
              type="time"
              value={schedDraft.dailyTime}
              onChange={(e) => setSchedDraft((s) => ({ ...s, dailyTime: e.target.value }))}
              className="w-full px-3.5 py-2 rounded-xl bg-[#070A11] border border-white/[0.09] focus:border-blue-500 focus:outline-none font-mono text-sm text-white"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.scheduler.timezoneLabel}
            </label>
            <select
              value={schedDraft.timezone}
              onChange={(e) => setSchedDraft((s) => ({ ...s, timezone: e.target.value }))}
              className="w-full px-3.5 py-2 rounded-xl bg-[#070A11] border border-white/[0.09] focus:border-blue-500 focus:outline-none text-sm text-white"
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-6 space-y-2.5 pt-0.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={schedDraft.visitFeedAfterLogin}
                onChange={(e) =>
                  setSchedDraft((s) => ({ ...s, visitFeedAfterLogin: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs text-slate-200 leading-relaxed">
                {t.scheduler.visitFeedLabel}
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={schedDraft.keepContextsOpen}
                onChange={(e) =>
                  setSchedDraft((s) => ({ ...s, keepContextsOpen: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500"
              />
              <div className="text-xs">
                <div className="text-slate-200">{t.scheduler.keepOpenLabel}</div>
                <div className="text-slate-500 mt-0.5 leading-relaxed">
                  {t.scheduler.keepOpenHint}
                </div>
              </div>
            </label>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
          <div className="text-xs text-slate-400">
            <span className="text-slate-500">{t.scheduler.lastRunLabel}:</span>{' '}
            <span className="font-mono text-slate-300 tabular-nums">
              {schedulerSettings.lastRunDate
                ? `${schedulerSettings.lastRunDate} · ${schedulerSettings.lastRunSummary}`
                : t.common.never}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={connectingAll || batchRunning || accounts.length === 0}
              onClick={() => void onConnectAll()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl nexus-btn-ghost disabled:opacity-50 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 text-emerald-400" />
              <span>{t.scheduler.runAllNowBtn}</span>
            </button>
            <button
              type="submit"
              disabled={savingSched}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl nexus-btn-primary disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              {savingSched ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{t.scheduler.saveScheduleBtn}</span>
            </button>
          </div>
        </div>
      </form>

      {unrememberedAccounts.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              {t.accounts.unrememberedBanner} ({unrememberedAccounts.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => openPasswordPrompt(unrememberedAccounts[0])}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{t.accounts.savePasswordAction}</span>
          </button>
        </div>
      )}

      {/* Search & Count */}
      <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.common.searchPlaceholder}
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#0C111C] border border-white/[0.08] focus:border-blue-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
          />
        </div>
        <div className="text-xs font-mono text-slate-400 tabular-nums">
          {filtered.length} / {accounts.length}
        </div>
      </div>

      {/* Account Table */}
      {filtered.length === 0 ? (
        <div className="p-12 rounded-2xl nexus-panel text-center space-y-4">
          <div className="font-display text-lg font-semibold text-white">
            {t.accounts.emptyTitle}
          </div>
          <p className="text-sm text-slate-400 max-w-md mx-auto">{t.accounts.emptyDesc}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setBulkError(null);
                setBulkOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl nexus-btn-ghost text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-violet-400" />
              <span>{t.accounts.bulkImportBtn}</span>
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl nexus-btn-primary text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.accounts.addAccount}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl nexus-panel overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.07] bg-white/[0.015] text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4 font-semibold">{t.accounts.labelField}</th>
                <th className="py-3 px-4 font-semibold">{t.accounts.usernameField}</th>
                <th className="py-3 px-4 font-semibold">{t.accounts.status}</th>
                <th className="py-3 px-4 font-semibold">{t.accounts.lastLogin}</th>
                <th className="py-3 px-4 font-semibold text-right">{t.accounts.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {filtered.map((acc) => {
                const live = sessions[acc.id];
                const status = live?.status || acc.lastStatus || 'disconnected';
                const isActive =
                  status === 'connected' ||
                  status === 'connecting' ||
                  status === 'requires_action' ||
                  status === 'paused';
                const isBusy = busyAccountId === acc.id;

                return (
                  <tr key={acc.id} className="hover:bg-white/[0.025] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-white">{acc.label}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                        <span
                          className={
                            hasSavedPassword(acc) ? 'text-emerald-400/90' : 'text-amber-400/90'
                          }
                        >
                          {hasSavedPassword(acc)
                            ? t.accounts.vaultBadge
                            : t.accounts.sessionOnlyBadge}
                        </span>
                        {(live?.currentUrl || acc.lastUrl) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[200px] font-mono text-[11px]">
                              {live?.currentUrl || acc.lastUrl}
                            </span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-300">{acc.username}</td>
                    <td className="py-3 px-4">
                      <StatusIndicator
                        status={status}
                        label={t.statuses[status as keyof typeof t.statuses] || status}
                      />
                      {live?.lastError && (
                        <div className="text-[11px] text-rose-400 mt-1 max-w-[220px] truncate">
                          {live.lastError}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-400">
                      {(() => {
                        const nexusAt = live?.lastLoginAt || acc.lastLoginAt;
                        const portalAt = live?.portalLastActivityAt || acc.portalLastActivityAt || '';
                        const portalDevice = live?.portalLastDevice || acc.portalLastDevice || '';
                        const portalType =
                          (live?.portalDeviceType && live.portalDeviceType !== 'unknown'
                            ? live.portalDeviceType
                            : acc.portalDeviceType) || '';

                        return (
                          <div className="space-y-1">
                            {portalAt || portalDevice ? (
                              <div className="flex items-center gap-1.5 text-slate-200 font-medium">
                                {portalType === 'mobile' ? (
                                  <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : portalType === 'desktop' ? (
                                  <Monitor className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                ) : null}
                                <span className="truncate max-w-[200px]">
                                  {portalType === 'mobile'
                                    ? t.accounts.deviceMobile
                                    : portalType === 'desktop'
                                      ? t.accounts.deviceDesktop
                                      : t.accounts.portalVisitLabel}
                                  {portalAt ? ` · ${portalAt}` : ''}
                                </span>
                              </div>
                            ) : null}
                            {portalDevice && (
                              <div className="text-[11px] font-mono text-emerald-300/90 truncate max-w-[210px]">
                                {portalDevice}
                              </div>
                            )}
                            <div className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                              <span className="text-slate-500">{t.accounts.nexusLoginLabel}: </span>
                              {nexusAt ? new Date(nexusAt).toLocaleString() : t.common.never}
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-2">
                        {isActive ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenLiveBrowser(acc.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Globe className="w-3.5 h-3.5" />
                              <span>{t.accounts.viewLive}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDisconnectAccount(acc)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <PowerOff className="w-3.5 h-3.5" />
                              <span>{t.common.disconnect}</span>
                            </button>
                          </>
                        ) : (
                          <>
                            {!hasSavedPassword(acc) && (
                              <button
                                type="button"
                                onClick={() => openPasswordPrompt(acc)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                                <span>{t.accounts.savePasswordAction}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleConnectClick(acc)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                              <span>{t.common.connect}</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(acc)}
                          aria-label={t.common.edit}
                          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(acc)}
                          aria-label={t.common.delete}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Bulk Import Modal (30+ accounts) */}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-[#0D121D] border border-white/[0.1] p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                {t.accounts.bulkImportTitle}
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {t.accounts.bulkImportDesc}
              </p>
            </div>

            {bulkError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                {bulkError}
              </div>
            )}

            <form onSubmit={(e) => void handleBulkSubmit(e)} className="space-y-4">
              <textarea
                rows={9}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={t.accounts.bulkImportPlaceholder}
                className="w-full px-3.5 py-3 rounded-xl bg-[#070A11] border border-white/[0.09] focus:border-blue-500 focus:outline-none font-mono text-xs text-slate-100 placeholder:text-slate-600"
              />

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">{t.accounts.bulkParsedLabel}:</span>
                <span className="font-mono font-semibold text-blue-400 tabular-nums">
                  {parsedBulk.length}
                </span>
              </div>

              {parsedBulk.length > 0 && (
                <div className="rounded-xl bg-[#070A11] border border-white/[0.07] divide-y divide-white/[0.05] max-h-44 overflow-y-auto">
                  {parsedBulk.slice(0, 12).map((item, idx) => {
                    const maskedPass =
                      item.password.length > 3 ? `••••${item.password.slice(-2)}` : '••••';
                    return (
                      <div
                        key={`${item.username}-${idx}`}
                        className="px-3.5 py-2 flex items-center justify-between gap-4 text-xs"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="font-mono text-slate-500 tabular-nums shrink-0">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span className="text-slate-100 font-medium truncate">{item.label}</span>
                          {item.label !== item.username && (
                            <span className="text-slate-400 font-mono truncate">
                              · {item.username}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-emerald-400 shrink-0 tabular-nums">
                          {maskedPass}
                        </span>
                      </div>
                    );
                  })}
                  {parsedBulk.length > 12 && (
                    <div className="px-3 py-2 text-[11px] text-slate-500 text-center">
                      +{parsedBulk.length - 12}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-slate-300 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={bulkSaving || parsedBulk.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
                >
                  {bulkSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {t.accounts.bulkImportSubmit} ({parsedBulk.length})
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Account Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0D121D] border border-white/[0.1] p-6 space-y-5 shadow-2xl">
            <h2 className="font-display text-lg font-semibold text-white">
              {editing ? t.accounts.editAccount : t.accounts.addAccount}
            </h2>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                {formError}
              </div>
            )}

            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.accounts.labelField}
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={t.accounts.labelPlaceholder}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070A11] border border-white/[0.09] focus:border-blue-500 focus:outline-none text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.accounts.usernameField}
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t.accounts.usernamePlaceholder}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070A11] border border-white/[0.09] focus:border-blue-500 focus:outline-none text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.accounts.passwordField}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={editing ? t.accounts.passwordKeepHint : t.accounts.passwordPlaceholder}
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#070A11] border border-white/[0.09] focus:border-blue-500 focus:outline-none text-sm text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t.accounts.hidePassword : t.accounts.showPassword}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-start gap-3 p-3 rounded-xl bg-[#070A11] border border-white/[0.07] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberAccount}
                  onChange={(e) => setRememberAccount(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500"
                />
                <div className="text-xs">
                  <div className="font-medium text-slate-200">{t.accounts.rememberAccount}</div>
                  <div className="text-slate-500 mt-0.5">{t.accounts.rememberHint}</div>
                </div>
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-slate-300 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{t.accounts.saveAccount}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0D121D] border border-white/[0.1] p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-lg font-semibold text-white">
              {t.accounts.deleteConfirmTitle}
            </h2>
            <p className="text-sm text-slate-400">
              {t.accounts.deleteConfirmDesc}{' '}
              <span className="font-medium text-slate-200">({deleteTarget.label})</span>
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-slate-300 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  void onDeleteAccount(target);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white cursor-pointer"
              >
                {t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ephemeral Password Prompt Modal */}
      {ephemeralTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0D121D] border border-white/[0.1] p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-lg font-semibold text-white">
              {t.accounts.ephemeralTitle}
            </h2>
            <p className="text-xs text-slate-400">{t.accounts.ephemeralDesc}</p>
            <form onSubmit={(e) => void handleEphemeralSubmit(e)} className="space-y-4">
              <div className="relative">
                <input
                  type={ephemeralShow ? 'text' : 'password'}
                  value={ephemeralPassword}
                  onChange={(e) => setEphemeralPassword(e.target.value)}
                  placeholder={t.accounts.passwordPlaceholder}
                  autoFocus
                  required
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#070A11] border border-white/[0.09] focus:border-blue-500 focus:outline-none text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() => setEphemeralShow((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                >
                  {ephemeralShow ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#070A11] border border-white/[0.07] cursor-pointer">
                <input
                  type="checkbox"
                  checked={ephemeralSaveToVault}
                  onChange={(e) => setEphemeralSaveToVault(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs text-slate-200 leading-relaxed">
                  {t.accounts.saveToVaultOnConnect}
                </span>
              </label>
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEphemeralTarget(null)}
                  className="px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-slate-300 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white cursor-pointer"
                >
                  {t.accounts.startSession}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
