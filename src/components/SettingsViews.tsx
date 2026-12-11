import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import type { GroqSettings } from '../types/nexus.ts';
import type { Translations } from '../lib/i18n.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

const AVAILABLE_MODELS = [
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile (128K)' },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (128K)' },
  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (128K)' },
  { id: 'qwen/qwen3-32b', label: 'Qwen 3 32B (128K)' },
  { id: 'gemma2-9b-it', label: 'Gemma 2 9B IT (8K)' },
];

interface ApiSettingsViewProps {
  t: Translations;
  groqSettings: GroqSettings | null;
  hasGroqKeyInSession: boolean;
  hasBuiltInAi: boolean;
  onSaveGroqSettings: (input: { apiKey?: string; selectedModel: string }) => Promise<void>;
  onTestGroqConnection: (input: {
    apiKey?: string;
    selectedModel: string;
  }) => Promise<{ ok: boolean; latencyMs: number; error?: string }>;
}

export function ApiSettingsView({
  t,
  groqSettings,
  hasGroqKeyInSession,
  hasBuiltInAi,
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
        message: err instanceof Error ? err.message : 'Failed to save API settings.',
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
        <h1 className="font-display text-2xl font-bold text-white tracking-tight">
          {t.apiSettings.title}
        </h1>
        <p className="text-sm text-slate-400 mt-1">{t.apiSettings.subtitle}</p>
      </div>

      {hasBuiltInAi && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-emerald-300">{t.apiSettings.builtInActiveBadge}</div>
            <p className="text-slate-300 leading-relaxed">{t.apiSettings.builtInActiveDesc}</p>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSave(e)}
        className="p-6 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-5"
      >
        <div className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
          {t.apiSettings.optionalGroqTitle}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div className="space-y-1">
            <div className="text-xs text-slate-400">{t.apiSettings.apiStatus}</div>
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
              <div className="text-xs text-slate-400">{t.apiSettings.savedKeyHint}</div>
              <div className="font-mono text-xs text-slate-200 mt-0.5">
                {groqSettings.keyHint}{' '}
                {hasGroqKeyInSession ? '· Active in server memory' : ''}
              </div>
            </div>
          )}
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs ${
              feedback.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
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
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
              className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm font-mono text-white"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            {t.apiSettings.modelSelection}
          </label>
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white"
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
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            <span>{t.apiSettings.saveApiKey}</span>
          </button>
          <button
            type="button"
            disabled={testing || (!apiKeyInput.trim() && !hasGroqKeyInSession)}
            onClick={() => void handleTest()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5 text-emerald-400" />}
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
  onUpdateTimeout: (minutes: number) => Promise<void>;
  onChangePassphrase: (currentPassphrase: string, newPassphrase: string) => Promise<void>;
  onLockVault: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export function SecuritySettingsView({
  t,
  sessionTimeoutMinutes,
  onUpdateTimeout,
  onChangePassphrase,
  onLockVault,
  onLogout,
}: SecuritySettingsViewProps) {
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const handlePassUpdate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newPass.length < 8) {
      setFeedback({ ok: false, message: t.auth.passphraseMinLength });
      return;
    }
    if (newPass !== confirmPass) {
      setFeedback({ ok: false, message: t.auth.passphraseMismatch });
      return;
    }
    setSavingPass(true);
    try {
      await onChangePassphrase(currentPass, newPass);
      setCurrentPass('');
      setNewPass('');
      setConfirmPass('');
      setFeedback({ ok: true, message: 'Master Vault Passphrase rotated and secrets re-encrypted.' });
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : t.auth.wrongPassphrase,
      });
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-white tracking-tight">
          {t.securitySettings.title}
        </h1>
        <p className="text-sm text-slate-400 mt-1">{t.securitySettings.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Change Passphrase */}
        <form
          onSubmit={(e) => void handlePassUpdate(e)}
          className="lg:col-span-7 p-6 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-white">
            {t.securitySettings.changePassphraseTitle}
          </h2>

          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs ${
                feedback.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {feedback.message}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.securitySettings.currentPassphrase}
            </label>
            <input
              type="password"
              value={currentPass}
              onChange={(e) => setCurrentPass(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.securitySettings.newPassphrase}
            </label>
            <input
              type="password"
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {t.securitySettings.confirmNewPassphrase}
            </label>
            <input
              type="password"
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={savingPass}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
          >
            {savingPass && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{t.securitySettings.updatePassphraseBtn}</span>
          </button>
        </form>

        {/* Right: Session Timeout & Active Controls */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-6 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              {t.securitySettings.sessionTimeoutTitle}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              {t.securitySettings.sessionTimeoutDesc}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[15, 30, 60, 120, 480, 1440].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => void onUpdateTimeout(mins)}
                  className={`py-2 px-3 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer ${
                    sessionTimeoutMinutes === mins
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#060913] border border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  {mins} {t.securitySettings.minutesUnit}
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-800/80 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void onLockVault()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/30 text-amber-300 text-xs font-medium cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{t.auth.lockVaultBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => void onLogout()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-300 text-xs font-medium cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.auth.logoutBtn}</span>
              </button>
            </div>
          </div>

          <div className="p-6 rounded-xl bg-[#0B1120] border border-slate-800/80 space-y-3">
            <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4" />
              <span>{t.securitySettings.isolationTitle}</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-300">
              {t.securitySettings.isolationItems.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
