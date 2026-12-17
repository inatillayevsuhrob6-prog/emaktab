import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wifi,
  Zap,
} from 'lucide-react';
import type { AutomationSettings, GroqSettings } from '../types/nexus.ts';
import type { Translations } from '../lib/i18n.ts';
import { StatusIndicator } from './StatusIndicator.tsx';
import { SpeedSelector } from './SpeedSelector.tsx';

const AVAILABLE_MODELS = [
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile (128K)' },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (128K)' },
  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (128K)' },
  { id: 'qwen/qwen3-32b', label: 'Qwen 3 32B (128K)' },
  { id: 'gemma2-9b-it', label: 'Gemma 2 9B IT (8K)' },
];

interface ProSwitchProps {
  checked: boolean;
  disabled?: boolean;
  label: string;
  description: string;
  highlighted?: boolean;
  onToggle: () => void;
}

function ProSwitchRow({
  checked,
  disabled,
  label,
  description,
  highlighted,
  onToggle,
}: ProSwitchProps) {
  return (
    <div
      className={`p-4 rounded-xl border transition-colors flex items-start justify-between gap-4 ${
        highlighted && checked
          ? 'bg-blue-50/80 border-blue-200'
          : 'bg-slate-50 border-slate-200 hover:border-slate-300'
      }`}
    >
      <div className="space-y-1 min-w-0">
        <div className="text-xs font-semibold text-slate-900">{label}</div>
        <p className="text-[11px] text-slate-600 leading-relaxed">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
          checked
            ? 'bg-blue-600 border-blue-600 shadow-xs'
            : 'bg-slate-300 border-slate-300'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-200 ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

interface ApiSettingsViewProps {
  t: Translations;
  groqSettings: GroqSettings | null;
  automationSettings: AutomationSettings;
  hasGroqKeyInSession: boolean;
  hasBuiltInAi: boolean;
  onSaveAutomationSettings: (next: AutomationSettings) => Promise<void>;
  onSaveGroqSettings: (input: { apiKey?: string; selectedModel: string }) => Promise<void>;
  onTestGroqConnection: (input: {
    apiKey?: string;
    selectedModel: string;
  }) => Promise<{ ok: boolean; latencyMs: number; error?: string }>;
}

export function ApiSettingsView({
  t,
  groqSettings,
  automationSettings,
  hasGroqKeyInSession,
  hasBuiltInAi,
  onSaveAutomationSettings,
  onSaveGroqSettings,
  onTestGroqConnection,
}: ApiSettingsViewProps) {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [selectedModel, setSelectedModel] = useState(
    groqSettings?.selectedModel || 'llama-3.3-70b-versatile',
  );
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [savingAutomation, setSavingAutomation] = useState(false);
  const [automationSaved, setAutomationSaved] = useState(false);

  useEffect(() => {
    if (groqSettings?.selectedModel) {
      setSelectedModel(groqSettings.selectedModel);
    }
  }, [groqSettings?.selectedModel]);

  const handleUpdateAutomation = async (patch: Partial<AutomationSettings>) => {
    setSavingAutomation(true);
    setAutomationSaved(false);
    try {
      await onSaveAutomationSettings({
        ...automationSettings,
        ...patch,
      });
      setAutomationSaved(true);
      setTimeout(() => setAutomationSaved(false), 2600);
    } catch {
      // Handled via parent toast
    } finally {
      setSavingAutomation(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      await onSaveGroqSettings({
        apiKey: apiKeyInput.trim() || undefined,
        selectedModel,
      });
      setApiKeyInput('');
      setFeedback({ ok: true, message: t.apiSettings.serverStorageNote });
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t.apiSettings.statusError,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setFeedback(null);
    setTesting(true);
    try {
      const res = await onTestGroqConnection({
        apiKey: apiKeyInput.trim() || undefined,
        selectedModel,
      });
      setLatencyMs(res.latencyMs);
      setFeedback({
        ok: res.ok,
        message: res.ok
          ? `${t.apiSettings.statusConnected} (${res.latencyMs}ms)`
          : res.error || t.apiSettings.statusError,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t.apiSettings.statusError,
      });
    } finally {
      setTesting(false);
    }
  };

  const apiStatus = groqSettings?.lastTestStatus || 'untested';

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          {t.apiSettings.title}
        </h1>
        <p className="text-sm text-slate-600 mt-1">{t.apiSettings.subtitle}</p>
      </div>

      {/* Pro AI Auto-CAPTCHA & Execution Engine Panel */}
      <section className="p-6 rounded-2xl nexus-panel space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-blue-600" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                {t.automationSettings.title}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {t.automationSettings.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <StatusIndicator
              status={automationSettings.autoSolveCaptcha ? 'connected' : 'paused'}
              label={
                automationSettings.autoSolveCaptcha
                  ? t.automationSettings.activeStatus
                  : t.automationSettings.manualStatus
              }
            />
            {savingAutomation && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
            {!savingAutomation && automationSaved && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                <Check className="w-3.5 h-3.5" />
                <span>{t.automationSettings.savedToast}</span>
              </span>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <ProSwitchRow
            highlighted
            checked={automationSettings.autoSolveCaptcha}
            disabled={savingAutomation}
            label={t.automationSettings.autoSolveTitle}
            description={t.automationSettings.autoSolveDesc}
            onToggle={() =>
              void handleUpdateAutomation({
                autoSolveCaptcha: !automationSettings.autoSolveCaptcha,
              })
            }
          />

          <ProSwitchRow
            checked={automationSettings.autoRefreshCaptchaOnRetry}
            disabled={savingAutomation || !automationSettings.autoSolveCaptcha}
            label={t.automationSettings.autoRefreshTitle}
            description={t.automationSettings.autoRefreshDesc}
            onToggle={() =>
              void handleUpdateAutomation({
                autoRefreshCaptchaOnRetry: !automationSettings.autoRefreshCaptchaOnRetry,
              })
            }
          />

          <ProSwitchRow
            checked={automationSettings.autoBrowseGradesAfterLogin}
            disabled={savingAutomation}
            label={t.automationSettings.autoBrowseTitle}
            description={t.automationSettings.autoBrowseDesc}
            onToggle={() =>
              void handleUpdateAutomation({
                autoBrowseGradesAfterLogin: !automationSettings.autoBrowseGradesAfterLogin,
              })
            }
          />
        </div>

        {/* 1x–5x Turbo Speed & Parallel Workers Engine */}
        <SpeedSelector
          t={t}
          variant="full"
          speedMultiplier={automationSettings.speedMultiplier}
          disabled={savingAutomation}
          onChangeSpeed={(lvl) => void handleUpdateAutomation({ speedMultiplier: lvl })}
        />

        {/* Segmented Retry Depth Selector */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <RefreshCw className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>{t.automationSettings.maxAttemptsTitle}</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {t.automationSettings.maxAttemptsDesc}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200 shrink-0">
            {[1, 2, 3, 4, 5].map((count) => {
              const active = automationSettings.captchaMaxAttempts === count;
              return (
                <button
                  key={count}
                  type="button"
                  disabled={savingAutomation}
                  onClick={() => void handleUpdateAutomation({ captchaMaxAttempts: count })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {count}x
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {hasBuiltInAi && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-emerald-900">{t.apiSettings.builtInActiveBadge}</div>
            <p className="text-emerald-800 leading-relaxed">{t.apiSettings.builtInActiveDesc}</p>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSave(e)}
        className="p-6 rounded-2xl nexus-panel space-y-5"
      >
        <div className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
          {t.apiSettings.optionalGroqTitle}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="space-y-1">
            <div className="text-xs text-slate-500">{t.apiSettings.apiStatus}</div>
            <StatusIndicator
              status={
                apiStatus === 'connected'
                  ? 'connected'
                  : apiStatus === 'error'
                    ? 'error'
                    : 'disconnected'
              }
              label={
                apiStatus === 'connected'
                  ? t.apiSettings.statusConnected
                  : apiStatus === 'error'
                    ? t.apiSettings.statusError
                    : t.apiSettings.statusUntested
              }
            />
          </div>

          {groqSettings?.keyHint && (
            <div className="text-right">
              <div className="text-xs text-slate-500">{t.apiSettings.savedKeyHint}</div>
              <div className="font-mono text-xs text-slate-800 mt-0.5">
                {groqSettings.keyHint}{' '}
                {hasGroqKeyInSession ? '· Active' : ''}
              </div>
            </div>
          )}
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs ${
              feedback.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            {feedback.message}
            {latencyMs !== null && feedback.ok && (
              <span className="font-mono ml-2">
                ({t.apiSettings.latencyLabel}: {latencyMs}ms)
              </span>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            {t.apiSettings.groqKeyLabel}
          </label>
          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={
                groqSettings?.keyHint
                  ? `${groqSettings.keyHint} (enter new key to replace)`
                  : t.apiSettings.groqKeyPlaceholder
              }
              className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-600 focus:outline-none text-sm font-mono text-slate-900 placeholder:text-slate-400"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            {t.apiSettings.modelSelection}
          </label>
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-600 focus:outline-none text-sm text-slate-900"
          >
            {AVAILABLE_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer shadow-xs"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            <span>{t.apiSettings.saveApiKey}</span>
          </button>
          <button
            type="button"
            disabled={testing || (!apiKeyInput.trim() && !hasGroqKeyInSession)}
            onClick={() => void handleTest()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl nexus-btn-ghost disabled:opacity-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5 text-emerald-600" />}
            <span>{t.apiSettings.testConnection}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

interface SecuritySettingsViewProps {
  t: Translations;
  sessionTimeoutMinutes: number;
  automationSettings: AutomationSettings;
  onSaveAutomationSettings: (next: AutomationSettings) => Promise<void>;
  onOpenApiSettings: () => void;
  onUpdateTimeout: (minutes: number) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function SecuritySettingsView({
  t,
  sessionTimeoutMinutes,
  automationSettings,
  onSaveAutomationSettings,
  onOpenApiSettings,
  onUpdateTimeout,
  onLogout,
}: SecuritySettingsViewProps) {
  const [togglingAuto, setTogglingAuto] = useState(false);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          {t.securitySettings.title}
        </h1>
        <p className="text-sm text-slate-600 mt-1">{t.securitySettings.subtitle}</p>
      </div>

      {/* Quick Auto-CAPTCHA & Speed Engine Switch */}
      <div className="p-5 rounded-2xl nexus-panel flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="font-display text-sm font-semibold text-slate-900">
              {t.automationSettings.autoSolveTitle}
            </span>
            <StatusIndicator
              status={automationSettings.autoSolveCaptcha ? 'connected' : 'paused'}
              label={
                automationSettings.autoSolveCaptcha
                  ? t.automationSettings.activeStatus
                  : t.automationSettings.manualStatus
              }
            />
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 font-mono text-[11px] font-semibold text-blue-700 tabular-nums">
              <Zap className="w-3 h-3" />
              <span>{automationSettings.speedMultiplier}x</span>
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {t.automationSettings.autoSolveDesc}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={automationSettings.autoSolveCaptcha}
            aria-label={t.automationSettings.autoSolveTitle}
            disabled={togglingAuto}
            onClick={async () => {
              setTogglingAuto(true);
              try {
                await onSaveAutomationSettings({
                  ...automationSettings,
                  autoSolveCaptcha: !automationSettings.autoSolveCaptcha,
                });
              } catch {
                // Handled via parent toast
              } finally {
                setTogglingAuto(false);
              }
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
              automationSettings.autoSolveCaptcha
                ? 'bg-blue-600 border-blue-600'
                : 'bg-slate-300 border-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                automationSettings.autoSolveCaptcha ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={onOpenApiSettings}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg nexus-btn-ghost text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
            <span>{t.automationSettings.shortcutBtn}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Session Persistence & Account Sign Out */}
        <div className="lg:col-span-6 p-6 rounded-2xl nexus-panel space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            {t.securitySettings.sessionTimeoutTitle}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {t.securitySettings.sessionTimeoutDesc}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {[60, 120, 240, 480, 720, 1440].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => void onUpdateTimeout(mins)}
                className={`py-2 px-3 rounded-xl text-xs font-mono font-semibold transition-colors cursor-pointer ${
                  sessionTimeoutMinutes === mins
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-blue-50 hover:border-blue-200'
                }`}
              >
                {mins} {t.securitySettings.minutesUnit}
              </button>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 flex">
            <button
              type="button"
              onClick={() => void onLogout()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.auth.logoutBtn}</span>
            </button>
          </div>
        </div>

        {/* Right: Active Safeguards */}
        <div className="lg:col-span-6 p-6 rounded-2xl nexus-panel space-y-3">
          <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>{t.securitySettings.isolationTitle}</span>
          </div>
          <ul className="space-y-2.5 text-xs text-slate-700">
            {t.securitySettings.isolationItems.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
