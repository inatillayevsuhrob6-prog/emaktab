import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  DashboardSection,
  EmaktabAccount,
  ExecutionRunState,
  SessionSnapshot,
} from '../types/nexus.ts';
import type { Translations } from '../lib/i18n.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

interface AiAssistantViewProps {
  t: Translations;
  accounts: EmaktabAccount[];
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  sessions: Record<string, SessionSnapshot>;
  hasGroqKey: boolean;
  hasBuiltInAi: boolean;
  selectedModel: string;
  onPlanCommand: (accountId: string, prompt: string) => Promise<void>;
  onNavigate: (section: DashboardSection) => void;
  onOpenLiveBrowser: (accountId: string) => void;
  latestRun: ExecutionRunState | null;
  onConfirmRun: (run: ExecutionRunState) => Promise<void>;
  onPauseRun: (runId: string) => Promise<void>;
  onResumeRun: (runId: string) => Promise<void>;
  onStopRun: (runId: string) => Promise<void>;
}

export function AiAssistantView({
  t,
  accounts,
  selectedAccountId,
  onSelectAccount,
  sessions,
  hasGroqKey,
  hasBuiltInAi,
  selectedModel,
  onPlanCommand,
  onNavigate,
  onOpenLiveBrowser,
  latestRun,
  onConfirmRun,
  onPauseRun,
  onResumeRun,
  onStopRun,
}: AiAssistantViewProps) {
  const [prompt, setPrompt] = useState('');
  const [planning, setPlanning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const aiReady = hasBuiltInAi || hasGroqKey;
  const activeEngineLabel = hasGroqKey ? `Groq · ${selectedModel}` : 'Built-in AI';
  const selectedAccount = accounts.find((a) => a.id === selectedAccountId) || accounts[0] || null;
  const session = selectedAccount ? sessions[selectedAccount.id] : undefined;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || !prompt.trim()) return;
    setError(null);
    setPlanning(true);
    try {
      await onPlanCommand(selectedAccount.id, prompt.trim());
      setPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.statuses.error);
    } finally {
      setPlanning(false);
    }
  };

  const handleQuickRun = async (cmd: string) => {
    setPrompt(cmd);
    if (!selectedAccount || !aiReady || planning) return;
    setError(null);
    setPlanning(true);
    try {
      await onPlanCommand(selectedAccount.id, cmd);
      setPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.statuses.error);
    } finally {
      setPlanning(false);
    }
  };

  const completedCount = latestRun?.steps.filter((s) => s.status === 'completed').length || 0;
  const totalSteps = latestRun?.steps.length || 0;
  const runSession = latestRun ? sessions[latestRun.accountId] : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            {t.ai.assistantTitle}
          </h1>
          <p className="text-sm text-slate-400 mt-1">{t.ai.assistantSubtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('execution_center')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/30 text-xs font-medium text-violet-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5 text-violet-400" />
          <span>{t.nav.executionCenter}</span>
        </button>
      </div>

      {!aiReady && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{t.ai.noGroqKeyNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('api_settings')}
            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.ai.goToApiSettings}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Command Composer */}
        <div className="lg:col-span-6 p-6 rounded-2xl bg-[#0D121D] border border-white/[0.07] space-y-5">
          {/* Account selector & sanitized context */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-300">
              {t.ai.selectTargetAccount}
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <select
                value={selectedAccount?.id || ''}
                onChange={(e) => onSelectAccount(e.target.value)}
                className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl bg-[#070A11] border border-white/[0.09] text-sm text-white focus:border-violet-500 focus:outline-none"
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

              {selectedAccount && (
                <div className="flex items-center gap-2.5 shrink-0">
                  <StatusIndicator
                    status={session?.status || 'disconnected'}
                    label={
                      t.statuses[(session?.status || 'disconnected') as keyof typeof t.statuses]
                    }
                  />
                  <button
                    type="button"
                    onClick={() => onOpenLiveBrowser(selectedAccount.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#070A11] hover:bg-white/[0.06] border border-white/[0.08] text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Globe className="w-3 h-3 text-blue-400" />
                    <span>{t.accounts.viewLive}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Sanitized Context Notice */}
          <div className="p-3.5 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-300 space-y-1">
              <div className="font-medium text-violet-200">
                {t.ai.sanitizedContextTitle} · <span className="font-mono">{activeEngineLabel}</span>
              </div>
              <p className="text-slate-400 leading-relaxed">{t.ai.sanitizedContextNote}</p>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start justify-between gap-3 text-xs text-rose-300">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-rose-400 hover:text-rose-200 text-[11px] shrink-0 cursor-pointer"
              >
                {t.common.close}
              </button>
            </div>
          )}

          {/* Prompt Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t.ai.promptPlaceholder}
              className="w-full p-4 rounded-xl bg-[#070A11] border border-white/[0.09] focus:border-violet-500 focus:outline-none text-sm text-white placeholder:text-slate-500 resize-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="submit"
                disabled={planning || !selectedAccount || !prompt.trim() || !aiReady}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {planning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Bot className="w-4 h-4" />
                )}
                <span>{planning ? t.ai.planningBusy : t.ai.generatePlanBtn}</span>
              </button>
            </div>
          </form>

          {/* Example Quick Commands */}
          <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
            <div className="text-xs font-medium text-slate-400">Quick Commands</div>
            <div className="flex flex-wrap gap-2">
              {t.ai.quickCommands.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={planning}
                  onClick={() => void handleQuickRun(cmd)}
                  className="px-3 py-1.5 rounded-lg bg-[#070A11] hover:bg-white/[0.06] border border-white/[0.08] hover:border-violet-500/40 disabled:opacity-50 text-xs text-slate-300 hover:text-white transition-colors text-left cursor-pointer"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Live Plan Preview, Controls & Completion Report */}
        <div className="lg:col-span-6 p-6 rounded-2xl bg-[#0D121D] border border-white/[0.07] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-white">{t.ai.taskPlan}</h2>
              {latestRun && (
                <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5 font-mono tabular-nums">
                  <span className="truncate">{latestRun.accountLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {completedCount}/{totalSteps}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{(latestRun.durationMs / 1000).toFixed(1)}s</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {latestRun && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenLiveBrowser(latestRun.accountId)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#070A11] hover:bg-white/[0.06] border border-white/[0.08] text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <Globe className="w-3 h-3 text-blue-400" />
                    <span>{t.accounts.viewLive}</span>
                  </button>
                  <StatusIndicator
                    status={latestRun.status}
                    label={t.statuses[latestRun.status as keyof typeof t.statuses] || latestRun.status}
                  />
                </>
              )}
              {latestRun && (latestRun.status === 'running' || latestRun.status === 'paused') && (
                <>
                  {latestRun.status === 'paused' ? (
                    <button
                      type="button"
                      onClick={() => void onResumeRun(latestRun.id)}
                      aria-label={t.liveBrowser.resume}
                      className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onPauseRun(latestRun.id)}
                      aria-label={t.liveBrowser.pause}
                      className="p-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 cursor-pointer"
                    >
                      <Pause className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void onStopRun(latestRun.id)}
                    aria-label={t.liveBrowser.stop}
                    className="p-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          <AnimatePresence mode="wait">
            {planning ? (
              <motion.div
                key="planning-loader"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="py-12 text-center space-y-3"
              >
                <Loader2 className="w-7 h-7 text-violet-400 animate-spin mx-auto" />
                <div className="text-sm font-medium text-slate-200">{t.ai.planningBusy}</div>
                <p className="text-xs text-slate-400 font-mono">{activeEngineLabel}</p>
              </motion.div>
            ) : !latestRun ? (
              <motion.div
                key="no-runs"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="py-10 text-center space-y-2"
              >
                <Bot className="w-8 h-8 text-slate-600 mx-auto" />
                <div className="text-sm font-medium text-slate-300">{t.ai.noRunsTitle}</div>
                <p className="text-xs text-slate-500">{t.ai.noRunsDesc}</p>
              </motion.div>
            ) : (
              <motion.div
                key={latestRun.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className="space-y-4"
              >
                {latestRun.summary && (
                  <div className="text-xs text-slate-300 leading-relaxed">{latestRun.summary}</div>
                )}

                {latestRun.status === 'awaiting_confirmation' && (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3">
                    <div className="text-xs font-semibold text-amber-300">
                      {t.ai.confirmationTitle}
                    </div>
                    <p className="text-xs text-amber-200/90 leading-relaxed">
                      {t.ai.confirmationDesc}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={confirming}
                        onClick={async () => {
                          setError(null);
                          setConfirming(true);
                          try {
                            await onConfirmRun(latestRun);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : t.statuses.error);
                          } finally {
                            setConfirming(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-xs font-medium text-white cursor-pointer"
                      >
                        {confirming && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{t.ai.approveExecute}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onStopRun(latestRun.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-slate-300 cursor-pointer"
                      >
                        {t.ai.rejectCancel}
                      </button>
                    </div>
                  </div>
                )}

                {runSession?.status === 'requires_action' && (
                  <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
                    <span className="text-xs text-amber-200">{t.liveBrowser.captchaBanner}</span>
                    <button
                      type="button"
                      onClick={() => onOpenLiveBrowser(latestRun.accountId)}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {t.accounts.viewLive}
                    </button>
                  </div>
                )}

                <div className="divide-y divide-white/[0.06]">
                  {latestRun.steps.map((step, idx) => (
                    <div key={step.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="mt-0.5 shrink-0">
                          {step.status === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          ) : step.status === 'failed' ? (
                            <XCircle className="w-3.5 h-3.5 text-rose-400" />
                          ) : step.status === 'running' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-slate-500" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-medium text-slate-200">
                            {idx + 1}. {step.title}
                          </div>
                          {step.rationale && !step.output && !step.error && (
                            <div className="text-[11px] text-slate-400">{step.rationale}</div>
                          )}
                          {step.output && (
                            <div className="text-[11px] text-emerald-400">{step.output}</div>
                          )}
                          {step.error && (
                            <div className="text-[11px] text-rose-400">{step.error}</div>
                          )}
                        </div>
                      </div>
                      <StatusIndicator
                        status={step.status}
                        label={
                          t.statuses[step.status as keyof typeof t.statuses] || step.status
                        }
                      />
                    </div>
                  ))}
                </div>

                {latestRun.report && (
                  <div className="p-4 rounded-xl bg-[#070A11] border border-violet-500/25 text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                    <div className="font-semibold text-violet-300 mb-1.5">
                      {t.ai.completionReport}
                    </div>
                    {latestRun.report}
                  </div>
                )}

                {latestRun.logs.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#070A11] border border-white/[0.07] space-y-1.5 font-mono text-[11px]">
                    <div className="text-slate-400 font-sans text-[11px] font-medium">
                      {t.ai.realtimeLogs}
                    </div>
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {latestRun.logs.slice(-6).map((log) => (
                        <div key={log.id} className="leading-snug">
                          <span className="text-slate-500 tabular-nums mr-1.5">
                            [{new Date(log.timestamp).toLocaleTimeString()}]
                          </span>
                          <span
                            className={
                              log.level === 'error'
                                ? 'text-rose-400'
                                : log.level === 'warning'
                                  ? 'text-amber-400'
                                  : log.level === 'success'
                                    ? 'text-emerald-400'
                                    : 'text-slate-300'
                            }
                          >
                            {log.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

interface ExecutionCenterWindowProps {
  t: Translations;
  runs: ExecutionRunState[];
  selectedRunId: string;
  onSelectRun: (runId: string) => void;
  sessions: Record<string, SessionSnapshot>;
  onConfirmRun: (run: ExecutionRunState) => Promise<void>;
  onPauseRun: (runId: string) => Promise<void>;
  onResumeRun: (runId: string) => Promise<void>;
  onStopRun: (runId: string) => Promise<void>;
  compact?: boolean;
}

export function ExecutionCenterWindow({
  t,
  runs,
  selectedRunId,
  onSelectRun,
  sessions,
  onConfirmRun,
  onPauseRun,
  onResumeRun,
  onStopRun,
  compact = false,
}: ExecutionCenterWindowProps) {
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const activeRun = runs.find((r) => r.id === selectedRunId) || runs[0] || null;
  const sessionStatus = activeRun
    ? sessions[activeRun.accountId]?.status || 'disconnected'
    : 'disconnected';

  const completedCount = activeRun?.steps.filter((s) => s.status === 'completed').length || 0;
  const pendingCount =
    activeRun?.steps.filter((s) => s.status === 'pending' || s.status === 'running').length || 0;
  const failedCount = activeRun?.steps.filter((s) => s.status === 'failed').length || 0;
  const runningStep = activeRun?.steps.find((s) => s.status === 'running');

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-2xl bg-[#0D121D] border border-white/[0.07]">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-violet-400 shrink-0" />
            <h2 className="font-display text-base font-bold tracking-wide text-white">
              {t.ai.executionTitle}
            </h2>
            {activeRun && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <StatusIndicator
                  status={activeRun.status}
                  label={
                    t.statuses[activeRun.status as keyof typeof t.statuses] || activeRun.status
                  }
                />
              </>
            )}
          </div>
          {!compact && <p className="text-xs text-slate-400">{t.ai.executionSubtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {runs.length > 0 && (
            <select
              value={activeRun?.id || ''}
              onChange={(e) => onSelectRun(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[#070A11] border border-white/[0.09] text-xs text-slate-100 max-w-[230px]"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.accountLabel}: {r.prompt.slice(0, 32)}
                </option>
              ))}
            </select>
          )}

          {activeRun && (activeRun.status === 'running' || activeRun.status === 'paused') && (
            <>
              {activeRun.status === 'paused' ? (
                <button
                  type="button"
                  onClick={() => void onResumeRun(activeRun.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t.liveBrowser.resume}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onPauseRun(activeRun.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-medium cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>{t.liveBrowser.pause}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void onStopRun(activeRun.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>{t.liveBrowser.stop}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {!activeRun ? (
        <div className="p-12 rounded-2xl bg-[#0D121D] border border-white/[0.07] text-center space-y-2">
          <Bot className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="font-display text-base font-semibold text-white">
            {t.ai.noRunsTitle}
          </div>
          <p className="text-xs text-slate-400">{t.ai.noRunsDesc}</p>
        </div>
      ) : (
        <>
          {/* Execution Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#0D121D] border border-white/[0.07]">
              <div className="text-[11px] text-slate-400">{t.ai.completedSteps}</div>
              <div className="font-display text-2xl font-semibold text-emerald-400 tabular-nums mt-1">
                {completedCount}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#0D121D] border border-white/[0.07]">
              <div className="text-[11px] text-slate-400">{t.ai.pendingSteps}</div>
              <div className="font-display text-2xl font-semibold text-blue-400 tabular-nums mt-1">
                {pendingCount}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#0D121D] border border-white/[0.07]">
              <div className="text-[11px] text-slate-400">{t.ai.failedSteps}</div>
              <div className="font-display text-2xl font-semibold text-rose-400 tabular-nums mt-1">
                {failedCount}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#0D121D] border border-white/[0.07]">
              <div className="text-[11px] text-slate-400">{t.ai.duration}</div>
              <div className="font-display text-2xl font-semibold text-slate-100 tabular-nums mt-1">
                {(activeRun.durationMs / 1000).toFixed(1)}s
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#0D121D] border border-white/[0.07] col-span-2 sm:col-span-1">
              <div className="text-[11px] text-slate-400 mb-1.5">{t.ai.browserConnection}</div>
              <StatusIndicator
                status={sessionStatus}
                label={t.statuses[sessionStatus as keyof typeof t.statuses] || sessionStatus}
              />
            </div>
          </div>

          {/* Confirmation Banner */}
          {activeRun.status === 'awaiting_confirmation' && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-amber-300">
                    {t.ai.confirmationTitle}
                  </div>
                  <p className="text-xs text-amber-200/90">{t.ai.confirmationDesc}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={async () => {
                      setConfirmError(null);
                      setConfirming(true);
                      try {
                        await onConfirmRun(activeRun);
                      } catch (err) {
                        setConfirmError(err instanceof Error ? err.message : t.statuses.error);
                      } finally {
                        setConfirming(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-xs font-medium text-white cursor-pointer"
                  >
                    {confirming && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{t.ai.approveExecute}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onStopRun(activeRun.id)}
                    className="px-4 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-slate-300 cursor-pointer"
                  >
                    {t.ai.rejectCancel}
                  </button>
                </div>
              </div>
              {confirmError && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {confirmError}
                </div>
              )}
            </div>
          )}

          {/* Current Task + Steps + Real-Time Logs */}
          <div className={`grid grid-cols-1 ${compact ? '' : 'xl:grid-cols-12'} gap-4`}>
            <div
              className={`${
                compact ? '' : 'xl:col-span-7'
              } p-5 rounded-2xl bg-[#0D121D] border border-white/[0.07] space-y-4`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-white">{t.ai.taskPlan}</h3>
                <span className="font-mono text-[11px] text-slate-400">
                  {activeRun.accountLabel} · {activeRun.model}
                </span>
              </div>

              {runningStep && (
                <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center gap-2.5 text-xs text-blue-200">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
                  <span>
                    {t.ai.currentTask}: {runningStep.title}
                  </span>
                </div>
              )}

              <div className="divide-y divide-white/[0.06]">
                {activeRun.steps.map((step, idx) => (
                  <div key={step.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="mt-0.5 shrink-0">
                        {step.status === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : step.status === 'failed' ? (
                          <XCircle className="w-4 h-4 text-rose-400" />
                        ) : step.status === 'running' ? (
                          <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                        ) : (
                          <Clock className="w-4 h-4 text-slate-500" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-medium text-slate-100">
                          {idx + 1}. {step.title}
                        </div>
                        <div className="text-[11px] text-slate-400">{step.rationale}</div>
                        {step.output && (
                          <div className="text-[11px] text-emerald-400">{step.output}</div>
                        )}
                        {step.error && (
                          <div className="text-[11px] text-rose-400">{step.error}</div>
                        )}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                      {step.action}
                    </span>
                  </div>
                ))}
              </div>

              {activeRun.report && (
                <div className="p-4 rounded-xl bg-[#070A11] border border-white/[0.07] space-y-1.5">
                  <div className="text-xs font-semibold text-violet-300">
                    {t.ai.completionReport}
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {activeRun.report}
                  </p>
                </div>
              )}
            </div>

            {/* Real-Time Logs */}
            <div
              className={`${
                compact ? '' : 'xl:col-span-5'
              } p-5 rounded-2xl bg-[#0D121D] border border-white/[0.07] flex flex-col max-h-[520px]`}
            >
              <h3 className="font-display text-sm font-semibold text-white mb-3">
                {t.ai.realtimeLogs}
              </h3>
              <div className="flex-1 overflow-y-auto space-y-2 font-mono text-[11px] pr-1">
                {activeRun.logs.map((log) => {
                  const color =
                    log.level === 'error'
                      ? 'text-rose-400'
                      : log.level === 'warning'
                        ? 'text-amber-400'
                        : log.level === 'success'
                          ? 'text-emerald-400'
                          : 'text-slate-300';
                  return (
                    <div key={log.id} className="leading-relaxed">
                      <span className="text-slate-500 tabular-nums mr-2">
                        [{new Date(log.timestamp).toLocaleTimeString()}]
                      </span>
                      <span className={color}>{log.message}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
