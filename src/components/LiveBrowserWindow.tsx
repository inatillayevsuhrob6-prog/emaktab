import { useRef, useState, type FormEvent, type MouseEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  CornerDownLeft,
  Globe,
  Layers,
  Loader2,
  Lock,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Zap,
} from 'lucide-react';
import type { BatchLoginJob, EmaktabAccount, SessionSnapshot } from '../types/nexus.ts';
import type { Translations } from '../lib/i18n.ts';
import { StatusIndicator } from './StatusIndicator.tsx';
import { SpeedSelector } from './SpeedSelector.tsx';

interface LiveBrowserWindowProps {
  t: Translations;
  accounts: EmaktabAccount[];
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  sessions: Record<string, SessionSnapshot>;
  batchJob: BatchLoginJob | null;
  autoFollowBatch: boolean;
  onToggleAutoFollow: (val: boolean) => void;
  onPauseBatch: () => Promise<void>;
  onResumeBatch: () => Promise<void>;
  onStopBatch: () => Promise<void>;
  onStartSession: (account: EmaktabAccount) => Promise<void>;
  onPauseSession: (accountId: string) => Promise<void>;
  onResumeSession: (accountId: string) => Promise<void>;
  onStopSession: (accountId: string) => Promise<void>;
  onReloadSession: (accountId: string) => Promise<void>;
  onBrowseGrades?: (accountId: string) => Promise<void>;
  onInspectLogin?: (accountId: string) => Promise<void>;
  onSolveCaptcha?: (accountId: string) => Promise<void>;
  autoSolveCaptcha?: boolean;
  speedMultiplier?: number;
  onChangeSpeed?: (speed: number) => void;
  onOpenAutomationSettings?: () => void;
  onInteract: (
    accountId: string,
    payload: {
      type: 'click' | 'type' | 'key' | 'navigate';
      x?: number;
      y?: number;
      text?: string;
      submitEnter?: boolean;
      key?: string;
      url?: string;
    },
  ) => Promise<void>;
  compact?: boolean;
}

export function LiveBrowserWindow({
  t,
  accounts,
  selectedAccountId,
  onSelectAccount,
  sessions,
  batchJob,
  autoFollowBatch,
  onToggleAutoFollow,
  onPauseBatch,
  onResumeBatch,
  onStopBatch,
  onStartSession,
  onPauseSession,
  onResumeSession,
  onStopSession,
  onReloadSession,
  onBrowseGrades,
  onInspectLogin,
  onSolveCaptcha,
  autoSolveCaptcha = true,
  speedMultiplier = 3,
  onChangeSpeed,
  onOpenAutomationSettings,
  onInteract,
  compact = false,
}: LiveBrowserWindowProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [textInput, setTextInput] = useState('');
  const [sendingInput, setSendingInput] = useState(false);
  const [starting, setStarting] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [inspectingLogin, setInspectingLogin] = useState(false);
  const [browsingGrades, setBrowsingGrades] = useState(false);
  const [solvingCaptcha, setSolvingCaptcha] = useState(false);
  const [clickMarker, setClickMarker] = useState<{ id: number; xPct: number; yPct: number } | null>(
    null,
  );

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId) || accounts[0] || null;
  const session = selectedAccount ? sessions[selectedAccount.id] : undefined;
  const status = session?.status || 'disconnected';
  const hasViewport = Boolean(session && (status !== 'disconnected' || session.frameDataUrl));
  const isReleasedProof = Boolean(session?.currentOperation?.includes('context released'));
  const isInteractiveContext = Boolean(session && status !== 'disconnected' && !isReleasedProof);

  const handleCanvasClick = async (e: MouseEvent<HTMLImageElement>) => {
    if (!selectedAccount || !imgRef.current || !isInteractiveContext) return;
    const rect = imgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    const xPct = Math.max(0, Math.min(100, (relX / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, (relY / rect.height) * 100));
    const markerId = Date.now();
    setClickMarker({ id: markerId, xPct, yPct });
    setTimeout(() => {
      setClickMarker((cur) => (cur?.id === markerId ? null : cur));
    }, 420);

    const scaleX = 1120 / rect.width;
    const scaleY = 680 / rect.height;
    await onInteract(selectedAccount.id, {
      type: 'click',
      x: relX * scaleX,
      y: relY * scaleY,
    });
  };

  const handleSendText = async (e: FormEvent, submitEnter = false) => {
    e.preventDefault();
    if (!selectedAccount || !textInput.trim() || !isInteractiveContext) return;
    setSendingInput(true);
    try {
      await onInteract(selectedAccount.id, {
        type: 'type',
        text: textInput,
        submitEnter,
      });
      setTextInput('');
    } finally {
      setSendingInput(false);
    }
  };

  const handleStart = async () => {
    if (!selectedAccount) return;
    setStarting(true);
    try {
      await onStartSession(selectedAccount);
    } finally {
      setStarting(false);
    }
  };

  const handleReload = async () => {
    if (!selectedAccount) return;
    setReloading(true);
    try {
      await onReloadSession(selectedAccount.id);
    } finally {
      setReloading(false);
    }
  };

  const batchPct =
    batchJob && batchJob.total > 0
      ? Math.round((batchJob.completed / batchJob.total) * 100)
      : 0;
  const batchActive = batchJob?.status === 'running' || batchJob?.status === 'paused';

  const currentUrl = session?.currentUrl || 'https://emaktab.uz/';
  const isSecureUrl = currentUrl.startsWith('https://');

  return (
    <div className="space-y-4">
      {/* Batch Queue Strip */}
      {batchJob && (
        <div className="p-4 rounded-2xl nexus-panel space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <Layers className="w-4 h-4 text-blue-400 shrink-0" />
              <h3 className="font-display text-sm font-semibold text-white">
                {t.scheduler.batchTitle}
              </h3>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <StatusIndicator
                status={batchJob.status}
                label={t.statuses[batchJob.status as keyof typeof t.statuses] || batchJob.status}
              />
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-mono text-xs text-slate-300 tabular-nums">
                {batchJob.completed}/{batchJob.total} ({batchPct}%)
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/12 border border-blue-500/30 font-mono text-[11px] font-semibold text-blue-300 tabular-nums">
                <Zap className="w-3 h-3" />
                <span>{batchJob.speedMultiplier || speedMultiplier}x</span>
              </span>
              {typeof batchJob.elapsedMs === 'number' && batchJob.elapsedMs > 0 && (
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {t.scheduler.batchDurationLabel}: {(batchJob.elapsedMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#070A11] border border-white/[0.07] text-xs text-slate-300 cursor-pointer hover:border-white/[0.14] transition-colors">
                <input
                  type="checkbox"
                  checked={autoFollowBatch}
                  onChange={(e) => onToggleAutoFollow(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500"
                />
                <span>{t.scheduler.autoFollowLabel}</span>
              </label>

              {batchActive && (
                <>
                  {batchJob.status === 'paused' ? (
                    <button
                      type="button"
                      onClick={() => void onResumeBatch()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{t.scheduler.resumeBatch}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onPauseBatch()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>{t.scheduler.pauseBatch}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void onStopBatch()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>{t.scheduler.stopBatch}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="h-1.5 w-full rounded-full bg-[#070A11] overflow-hidden border border-white/[0.06]">
              <div
                style={{ width: `${batchPct}%` }}
                className="h-full bg-gradient-to-r from-blue-500 to-emerald-400 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums">
              <span className="text-emerald-400">
                {t.scheduler.succeededLabel}: {batchJob.succeeded}
              </span>
              <span className="text-amber-400">
                {t.scheduler.actionRequiredLabel}: {batchJob.requiresAction}
              </span>
              <span className="text-rose-400">
                {t.scheduler.failedLabel}: {batchJob.failed}
              </span>
              {batchJob.activeAccountLabel && (
                <span className="text-blue-300 truncate">→ {batchJob.activeAccountLabel}</span>
              )}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-400 mb-2">{t.liveBrowser.batchStripTitle}</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2 max-h-40 overflow-y-auto pr-1">
              {batchJob.items.map((item) => {
                const isSelected = selectedAccount?.id === item.accountId;
                const dotColor =
                  item.status === 'connected'
                    ? 'bg-emerald-400'
                    : item.status === 'connecting'
                      ? 'bg-blue-400 animate-pulse'
                      : item.status === 'requires_action'
                        ? 'bg-amber-400'
                        : item.status === 'error'
                          ? 'bg-rose-400'
                          : 'bg-slate-600';

                return (
                  <button
                    key={item.accountId}
                    type="button"
                    onClick={() => onSelectAccount(item.accountId)}
                    className={`px-2.5 py-2 rounded-lg border text-left transition-all duration-150 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600/15 border-blue-500/45 text-white'
                        : 'bg-[#070A11] border-white/[0.06] hover:border-white/[0.15] text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                      <span className="text-[11px] font-medium truncate">{item.accountLabel}</span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                      {item.username}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* CAPTCHA / 2FA Action Alert */}
      {status === 'requires_action' && (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{t.liveBrowser.captchaBanner}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenAutomationSettings && (
              <button
                type="button"
                onClick={onOpenAutomationSettings}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-medium text-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{t.liveBrowser.openAutomationSettings}</span>
              </button>
            )}
            {onSolveCaptcha && selectedAccount && (
              <button
                type="button"
                disabled={solvingCaptcha}
                onClick={async () => {
                  setSolvingCaptcha(true);
                  try {
                    await onSolveCaptcha(selectedAccount.id);
                  } finally {
                    setSolvingCaptcha(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-xs font-semibold text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {solvingCaptcha ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{t.liveBrowser.solveCaptchaBtn}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Workspace Grid: Authentic Browser Chrome Frame + Activity Timeline */}
      <div className={`grid grid-cols-1 ${compact ? '' : 'xl:grid-cols-12'} gap-4 items-start`}>
        {/* Unified Browser Window Frame */}
        <div
          className={`${
            compact ? '' : 'xl:col-span-8'
          } rounded-2xl nexus-panel overflow-hidden flex flex-col ${
            isInteractiveContext ? 'border-blue-500/25' : ''
          }`}
        >
          {/* Browser Chrome Titlebar & Controls */}
          <div className="px-4 py-3 border-b border-white/[0.07] bg-[#090E18] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="hidden sm:flex items-center gap-1.5 shrink-0" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-700/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-slate-700/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-slate-700/80" />
              </div>

              <div className="flex items-center gap-2 min-w-0">
                {isInteractiveContext && (
                  <span className="inline-block w-2 h-2 rounded-full bg-blue-400 animate-pulse shrink-0" />
                )}
                <h2 className="font-display text-sm font-semibold text-white truncate">
                  {t.liveBrowser.windowTitle}
                </h2>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <StatusIndicator
                  status={status}
                  label={t.statuses[status as keyof typeof t.statuses] || status}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                value={selectedAccount?.id || ''}
                onChange={(e) => onSelectAccount(e.target.value)}
                aria-label={t.liveBrowser.selectAccount}
                className="px-3 py-1.5 rounded-lg bg-[#070A11] border border-white/[0.09] text-xs text-slate-100 focus:border-blue-500 focus:outline-none max-w-[210px]"
              >
                {accounts.length === 0 ? (
                  <option value="">{t.common.noData}</option>
                ) : (
                  accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.label} ({acc.username})
                    </option>
                  ))
                )}
              </select>

              {!isInteractiveContext ? (
                <button
                  type="button"
                  disabled={!selectedAccount || starting}
                  onClick={() => void handleStart()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {starting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>{isReleasedProof ? t.common.reconnect : t.liveBrowser.start}</span>
                </button>
              ) : (
                <>
                  {session?.paused ? (
                    <button
                      type="button"
                      onClick={() => selectedAccount && void onResumeSession(selectedAccount.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{t.liveBrowser.resume}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => selectedAccount && void onPauseSession(selectedAccount.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>{t.liveBrowser.pause}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={reloading}
                    onClick={() => void handleReload()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-50 border border-white/[0.08] text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
                    <span>{t.liveBrowser.reload}</span>
                  </button>

                  {status === 'connected' && onBrowseGrades && (
                    <button
                      type="button"
                      disabled={browsingGrades}
                      onClick={async () => {
                        if (!selectedAccount) return;
                        setBrowsingGrades(true);
                        try {
                          await onBrowseGrades(selectedAccount.id);
                        } finally {
                          setBrowsingGrades(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 border border-emerald-500/30 text-emerald-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {browsingGrades ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ArrowRight className="w-3.5 h-3.5" />
                      )}
                      <span>{t.liveBrowser.browseGradesBtn}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => selectedAccount && void onStopSession(selectedAccount.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>{t.liveBrowser.stop}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Integrated Omnibox Address, Speed Selector & Operation Strip */}
          <div className="px-4 py-2 border-b border-white/[0.06] bg-[#080C15] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 flex-1 px-3 py-1.5 rounded-lg bg-[#060910] border border-white/[0.07]">
              <Lock
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSecureUrl ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
              <span className="font-mono text-xs text-slate-200 truncate">{currentUrl}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 min-w-0 max-w-full">
              {onChangeSpeed && (
                <SpeedSelector
                  t={t}
                  speedMultiplier={speedMultiplier}
                  onChangeSpeed={onChangeSpeed}
                />
              )}
              {onOpenAutomationSettings && (
                <button
                  type="button"
                  onClick={onOpenAutomationSettings}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    autoSolveCaptcha
                      ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                      : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>
                    {autoSolveCaptcha ? t.liveBrowser.autoCaptchaOn : t.liveBrowser.autoCaptchaOff}
                  </span>
                </button>
              )}
              <span className="truncate text-slate-300 max-w-[200px]">
                {session?.currentOperation || t.statuses.disconnected}
              </span>
              {session?.frameUpdatedAt && (
                <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                  {new Date(session.frameUpdatedAt).toLocaleTimeString()}
                </span>
              )}
            </div>
          </div>

          {/* Live Chromium Canvas */}
          <div className="bg-[#05070C] relative">
            {!hasViewport ? (
              <div className="aspect-[16/10] flex flex-col items-center justify-center p-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-white/[0.03] border border-white/[0.07] flex items-center justify-center text-slate-500">
                  <Globe className="w-6 h-6" />
                </div>
                <div className="font-display text-base font-semibold text-slate-200">
                  {t.liveBrowser.noActiveSessions}
                </div>
                <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                  {t.liveBrowser.noActiveDesc}
                </p>
              </div>
            ) : session?.frameDataUrl ? (
              <div className="relative bg-black overflow-hidden">
                <img
                  ref={imgRef}
                  src={session.frameDataUrl}
                  alt={`Live browser viewport for ${session.accountLabel}`}
                  onClick={(e) => void handleCanvasClick(e)}
                  className={`w-full h-auto block select-none ${
                    isInteractiveContext ? 'cursor-crosshair' : 'cursor-default'
                  }`}
                />
                {clickMarker && (
                  <span
                    key={clickMarker.id}
                    style={{
                      left: `${clickMarker.xPct}%`,
                      top: `${clickMarker.yPct}%`,
                    }}
                    className="pointer-events-none absolute w-7 h-7 rounded-full border-2 border-blue-400 bg-blue-500/20 animate-click-ripple"
                  />
                )}
              </div>
            ) : (
              <div className="aspect-[16/10] flex flex-col items-center justify-center gap-3 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
                <span className="text-xs">{t.liveBrowser.frameWaiting}</span>
              </div>
            )}
          </div>

          {/* Interactive Keyboard / CAPTCHA Input Passthrough Bar */}
          {isInteractiveContext && (
            <form
              onSubmit={(e) => void handleSendText(e, false)}
              className="px-4 py-3 border-t border-white/[0.07] bg-[#0B101B] space-y-2"
            >
              <div className="text-[11px] text-slate-400">{t.liveBrowser.interactiveHelp}</div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={t.liveBrowser.typeInputPlaceholder}
                  className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-[#070A11] border border-white/[0.09] focus:border-blue-500 focus:outline-none text-xs text-white placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={sendingInput || !textInput}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] disabled:opacity-50 border border-white/[0.08] text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.liveBrowser.sendText}</span>
                </button>
                <button
                  type="button"
                  disabled={sendingInput || !textInput}
                  onClick={(e) => void handleSendText(e as unknown as FormEvent, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CornerDownLeft className="w-3.5 h-3.5" />
                  <span>{t.liveBrowser.sendWithEnter}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    selectedAccount &&
                    void onInteract(selectedAccount.id, { type: 'key', key: 'Backspace' })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-[#070A11] hover:bg-white/[0.06] border border-white/[0.08] text-[11px] text-slate-300 transition-colors cursor-pointer"
                >
                  Backspace
                </button>
              </div>
            </form>
          )}

          {/* Device & Last Portal Activity Footer Strip */}
          {selectedAccount && (
            <div className="px-4 py-3 border-t border-white/[0.07] bg-[#0D121D] space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs min-w-0">
                  {(() => {
                    const portalAt =
                      session?.portalLastActivityAt || selectedAccount.portalLastActivityAt || '';
                    const portalDev =
                      session?.portalLastDevice || selectedAccount.portalLastDevice || '';
                    const portalType =
                      (session?.portalDeviceType && session.portalDeviceType !== 'unknown'
                        ? session.portalDeviceType
                        : selectedAccount.portalDeviceType) || 'unknown';
                    const nexusAt = session?.lastLoginAt || selectedAccount.lastLoginAt || '';

                    return (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          {portalType === 'mobile' ? (
                            <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : portalType === 'desktop' ? (
                            <Monitor className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <span className="text-slate-400">{t.accounts.portalVisitLabel}: </span>
                            {portalAt || portalDev ? (
                              <span className="text-slate-100 font-medium">
                                {portalType === 'mobile'
                                  ? t.accounts.deviceMobile
                                  : portalType === 'desktop'
                                    ? t.accounts.deviceDesktop
                                    : ''}
                                {portalDev ? ` (${portalDev})` : ''}
                                {portalAt ? ` · ${portalAt}` : ''}
                              </span>
                            ) : (
                              <span className="text-slate-500">{t.accounts.deviceUnknown}</span>
                            )}
                          </div>
                        </div>

                        <span aria-hidden="true" className="text-slate-700 hidden sm:inline">
                          |
                        </span>

                        <div className="font-mono text-[11px] text-slate-300 tabular-nums">
                          <span className="text-slate-500 font-sans">
                            {t.accounts.nexusLoginLabel}:{' '}
                          </span>
                          {nexusAt ? new Date(nexusAt).toLocaleString() : t.common.never}
                        </div>
                      </>
                    );
                  })()}
                </div>

                {isInteractiveContext && status === 'connected' && onInspectLogin && (
                  <button
                    type="button"
                    disabled={inspectingLogin}
                    onClick={async () => {
                      if (!selectedAccount) return;
                      setInspectingLogin(true);
                      try {
                        await onInspectLogin(selectedAccount.id);
                      } finally {
                        setInspectingLogin(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-50 border border-white/[0.08] text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {inspectingLogin ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                    ) : (
                      <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>{t.accounts.inspectLoginBtn}</span>
                  </button>
                )}
              </div>

              {session?.portalRecentLogins && session.portalRecentLogins.length > 0 && (
                <div className="pt-2 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {session.portalRecentLogins.slice(0, 4).map((rec, idx) => (
                    <div
                      key={`${rec.timestamp}-${idx}`}
                      className="px-3 py-2 rounded-lg bg-[#070A11] border border-white/[0.06] flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {rec.deviceType === 'mobile' ? (
                          <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : rec.deviceType === 'desktop' ? (
                          <Monitor className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        )}
                        <span className="text-slate-200 truncate">
                          {rec.device ||
                            (rec.deviceType === 'mobile'
                              ? t.accounts.deviceMobile
                              : rec.deviceType === 'desktop'
                                ? t.accounts.deviceDesktop
                                : rec.raw)}
                        </span>
                      </div>
                      <span className="font-mono text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                        {rec.timestamp || rec.ip || ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live Activity Timeline */}
        <div
          className={`${
            compact ? '' : 'xl:col-span-4'
          } p-4 rounded-2xl nexus-panel flex flex-col max-h-[640px]`}
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
            <h3 className="font-display text-sm font-semibold text-white">
              {t.liveBrowser.timelineTitle}
            </h3>
            {session?.timeline && session.timeline.length > 0 && (
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {session.timeline.length}
              </span>
            )}
          </div>

          {!session?.timeline || session.timeline.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 py-12">
              {t.common.noData}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05] pr-1 mt-1">
              {session.timeline.map((item) => {
                const dotColor =
                  item.type === 'error'
                    ? 'bg-rose-400'
                    : item.type === 'warning'
                      ? 'bg-amber-400'
                      : item.type === 'success'
                        ? 'bg-emerald-400'
                        : item.type === 'action'
                          ? 'bg-blue-400'
                          : 'bg-slate-400';

                const textColor =
                  item.type === 'error'
                    ? 'text-rose-200'
                    : item.type === 'warning'
                      ? 'text-amber-200'
                      : item.type === 'success'
                        ? 'text-emerald-200'
                        : 'text-slate-300';

                return (
                  <div key={item.id} className="py-2.5 flex items-start gap-2.5">
                    <span className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${dotColor}`} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className={`text-xs leading-relaxed ${textColor}`}>{item.message}</p>
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                          {new Date(item.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
