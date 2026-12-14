import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  WifiOff,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type { User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { Language } from '../types/nexus.ts';
import type { Translations } from '../lib/i18n.ts';
import { formatAccountHandle, type RememberedLoginAccount } from '../lib/firebase.ts';

interface AuthAndVaultGateProps {
  firebaseUser: User | null;
  authLoading: boolean;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  t: Translations;
  rememberedLogin: RememberedLoginAccount | null;
  onEmailSignIn: (loginOrEmail: string, password: string) => Promise<void>;
  onEmailRegister: (loginOrEmail: string, password: string, displayName?: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  error: string | null;
  workspaceError?: string | null;
  retryingWorkspace?: boolean;
  onRetryWorkspace?: () => Promise<void>;
}

const FIREBASE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

function getPasswordStrength(value: string): { score: number; level: 'weak' | 'medium' | 'strong' } {
  if (!value) return { score: 0, level: 'weak' };
  let points = 0;
  if (value.length >= 6) points += 1;
  if (value.length >= 10) points += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) points += 1;
  if (/[0-9]/.test(value)) points += 1;
  if (/[^A-Za-z0-9]/.test(value)) points += 1;
  if (points <= 2) return { score: Math.max(1, points), level: 'weak' };
  if (points <= 3) return { score: 3, level: 'medium' };
  return { score: 5, level: 'strong' };
}

export function AuthAndVaultGate({
  firebaseUser,
  authLoading,
  language,
  onChangeLanguage,
  t,
  rememberedLogin,
  onEmailSignIn,
  onEmailRegister,
  onSignOut,
  error,
  workspaceError,
  retryingWorkspace = false,
  onRetryWorkspace,
}: AuthAndVaultGateProps) {
  const [loginMode, setLoginMode] = useState<'signin' | 'register'>('signin');
  const [loginOrEmail, setLoginOrEmail] = useState(rememberedLogin?.loginInput || '');
  const [accountPassword, setAccountPassword] = useState('');
  const [confirmAccountPassword, setConfirmAccountPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showAccountPass, setShowAccountPass] = useState(false);

  const [localError, setLocalError] = useState<string | null>(null);
  const [localErrorCode, setLocalErrorCode] = useState<string | null>(null);
  const [copiedConsoleUrl, setCopiedConsoleUrl] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewStage, setPreviewStage] = useState<0 | 1 | 2>(0);
  const [stagePaused, setStagePaused] = useState(false);

  useEffect(() => {
    if (rememberedLogin?.loginInput && !loginOrEmail) {
      setLoginOrEmail(rememberedLogin.loginInput);
    }
  }, [rememberedLogin, loginOrEmail]);

  useEffect(() => {
    if (stagePaused) return;
    const id = window.setInterval(() => {
      setPreviewStage((prev) => ((prev + 1) % 3) as 0 | 1 | 2);
    }, 4500);
    return () => window.clearInterval(id);
  }, [stagePaused]);

  const accountStrength = useMemo(
    () => getPasswordStrength(accountPassword),
    [accountPassword],
  );

  const handleCredentialsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalErrorCode(null);

    if (!loginOrEmail.trim()) return;
    if (accountPassword.length < 6) {
      setLocalError(t.auth.accountPasswordMinLength);
      return;
    }
    if (loginMode === 'register' && accountPassword !== confirmAccountPassword) {
      setLocalError(t.auth.accountPasswordMismatch);
      return;
    }

    setSubmitting(true);
    try {
      if (loginMode === 'register') {
        await onEmailRegister(loginOrEmail, accountPassword, displayName);
      } else {
        await onEmailSignIn(loginOrEmail, accountPassword);
      }
      setAccountPassword('');
      setConfirmAccountPassword('');
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : null;
      setLocalErrorCode(code);
      setLocalError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyConsoleUrl = async () => {
    try {
      await navigator.clipboard.writeText(FIREBASE_AUTH_PROVIDERS_URL);
      setCopiedConsoleUrl(true);
      window.setTimeout(() => setCopiedConsoleUrl(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const activeStep = !firebaseUser ? 1 : 2;
  const userHandle = firebaseUser
    ? formatAccountHandle(firebaseUser.email) || firebaseUser.displayName || ''
    : '';

  const pipelineNodes = [
    {
      icon: KeyRound,
      label: t.auth.nodeLabels[0],
      tone:
        activeStep >= 1
          ? 'text-blue-600 border-blue-200 bg-blue-50'
          : 'text-slate-400 border-slate-200 bg-slate-50',
    },
    {
      icon: ShieldCheck,
      label: t.auth.nodeLabels[1],
      tone:
        activeStep === 2
          ? 'text-indigo-600 border-indigo-200 bg-indigo-50'
          : 'text-slate-600 border-slate-200 bg-white',
    },
    {
      icon: Globe,
      label: t.auth.nodeLabels[2],
      tone: 'text-emerald-600 border-emerald-200 bg-emerald-50',
    },
  ];

  const interactiveStages = [
    {
      icon: UserCheck,
      title: t.auth.stageTitles[0],
      desc: t.auth.stageDescs[0],
      accent: 'bg-blue-50/85 border-blue-200 text-blue-700',
      badgeClass: 'bg-white text-blue-700 border border-blue-200',
      tokens: [t.auth.signInMode, t.auth.registerMode],
    },
    {
      icon: ShieldCheck,
      title: t.auth.stageTitles[1],
      desc: t.auth.stageDescs[1],
      accent: 'bg-indigo-50/85 border-indigo-200 text-indigo-700',
      badgeClass: 'bg-white text-indigo-700 border border-indigo-200',
      tokens: ['AES-256-GCM', 'Auto-Session'],
    },
    {
      icon: Bot,
      title: t.auth.stageTitles[2],
      desc: t.auth.stageDescs[2],
      accent: 'bg-emerald-50/85 border-emerald-200 text-emerald-700',
      badgeClass: 'bg-white text-emerald-700 border border-emerald-200',
      tokens: ['30+ Batch', '1x–5x Speed'],
    },
  ];

  const features = [
    {
      icon: Users,
      title: t.auth.feature1Title,
      desc: t.auth.feature1Desc,
      boxClass: 'bg-blue-50 border-blue-200 text-blue-600',
    },
    {
      icon: Clock,
      title: t.auth.feature2Title,
      desc: t.auth.feature2Desc,
      boxClass: 'bg-sky-50 border-sky-200 text-sky-600',
    },
    {
      icon: Sparkles,
      title: t.auth.feature3Title,
      desc: t.auth.feature3Desc,
      boxClass: 'bg-emerald-50 border-emerald-200 text-emerald-600',
    },
  ];

  const activeStage = interactiveStages[previewStage];
  const StageIcon = activeStage.icon;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F4F7FB] text-slate-900 flex flex-col relative overflow-hidden">
        {/* Soft Blue-Sky Architectural Grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_45%_at_50%_-10%,rgba(37,99,235,0.10),transparent_68%),linear-gradient(to_right,rgba(37,99,235,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(37,99,235,0.035)_1px,transparent_1px)] bg-[size:100%_100%,48px_48px,48px_48px]"
        />

        {/* Compact Sticky Top Navigation Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-5 lg:px-10 py-3 border-b border-slate-200/90 bg-white/90 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-sky-500 flex items-center justify-center shrink-0 shadow-sm shadow-blue-600/25">
              <svg
                viewBox="0 0 24 24"
                className="w-4.5 h-4.5 text-white"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 2L4 6v6c0 5.25 3.4 9.74 8 11 4.6-1.26 8-5.75 8-11V6l-8-4z" />
                <path d="M9 12l2 2 4-4" />
              </svg>
            </div>
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
              {t.brandName}
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl shrink-0">
            {(['uz', 'en', 'ru'] as Language[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => onChangeLanguage(lang)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === lang
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'uz' ? "O'zbekcha" : lang === 'en' ? 'English' : 'Русский'}
              </button>
            ))}
          </div>
        </header>

        {/* Main Workspace Card */}
        <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-6 sm:px-6 lg:px-10">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 border border-slate-200/90 bg-white rounded-2xl overflow-hidden shadow-[0_20px_50px_-24px_rgba(30,58,138,0.18)]"
          >
            {/* Left Overview & Architecture Column */}
            <div className="lg:col-span-5 p-6 lg:p-8 border-b lg:border-b-0 lg:border-r border-slate-200 bg-gradient-to-b from-[#F8FBFF] to-[#EFF5FF] flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight leading-tight text-balance">
                    {t.brandName}
                  </h1>
                  <p className="text-[11px] sm:text-xs font-semibold tracking-wide text-blue-700 leading-relaxed">
                    {t.tagline}
                  </p>
                </div>

                {/* Interactive 3-Stage Flow Preview */}
                <div className="p-4 rounded-xl bg-white border border-blue-100 shadow-xs space-y-3.5">
                  <div className="relative flex items-center justify-between gap-2 px-1">
                    <div
                      aria-hidden="true"
                      className="absolute left-9 right-9 top-4.5 h-px bg-slate-200 overflow-hidden"
                    >
                      <motion.div
                        animate={{ x: ['-35%', '135%'] }}
                        transition={{ duration: 2.3, repeat: Infinity, ease: 'easeInOut' }}
                        className="h-full w-1/3 bg-gradient-to-r from-transparent via-blue-500 to-transparent"
                      />
                    </div>
                    {pipelineNodes.map((node, idx) => {
                      const Icon = node.icon;
                      return (
                        <button
                          key={node.label}
                          type="button"
                          onClick={() => {
                            setStagePaused(true);
                            setPreviewStage(idx as 0 | 1 | 2);
                          }}
                          className="relative z-10 flex flex-col items-center gap-1.5 cursor-pointer group"
                        >
                          <div
                            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-all ${
                              previewStage === idx
                                ? `ring-2 ring-blue-500/25 ${node.tone}`
                                : node.tone
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <span className="font-mono text-[10px] font-medium text-slate-600 group-hover:text-slate-900 text-center whitespace-nowrap transition-colors">
                            {node.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <div className="grid grid-cols-3 gap-1.5 mb-2.5">
                      {[0, 1, 2].map((idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setStagePaused(true);
                            setPreviewStage(idx as 0 | 1 | 2);
                          }}
                          aria-label={interactiveStages[idx].title}
                          className="h-1 rounded-full bg-slate-200 overflow-hidden cursor-pointer"
                        >
                          <motion.div
                            key={`${idx}-${previewStage === idx ? 'active' : 'idle'}`}
                            className={`h-full rounded-full ${
                              previewStage === idx
                                ? 'bg-blue-600'
                                : previewStage > idx
                                  ? 'bg-blue-300'
                                  : 'bg-transparent'
                            }`}
                            initial={{ width: previewStage === idx && !stagePaused ? '0%' : '100%' }}
                            animate={{ width: '100%' }}
                            transition={{
                              duration: previewStage === idx && !stagePaused ? 4.4 : 0.25,
                              ease: 'linear',
                            }}
                          />
                        </button>
                      ))}
                    </div>

                    <AnimatePresence mode="wait">
                      <motion.div
                        key={previewStage}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className={`p-3 rounded-lg border ${activeStage.accent} space-y-2`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                            <StageIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{activeStage.title}</span>
                          </div>
                          <div className="flex items-center gap-1.5 font-mono text-[10px]">
                            {activeStage.tokens.map((tok) => (
                              <span
                                key={tok}
                                className={`px-1.5 py-0.5 rounded font-medium ${activeStage.badgeClass}`}
                              >
                                {tok}
                              </span>
                            ))}
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-700 leading-relaxed">
                          {activeStage.desc}
                        </p>
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </div>

                {/* Feature List */}
                <div className="space-y-2">
                  {features.map((feat) => {
                    const Icon = feat.icon;
                    return (
                      <div
                        key={feat.title}
                        className="flex items-start gap-3 p-2.5 rounded-xl bg-white/80 border border-blue-100/80"
                      >
                        <div
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${feat.boxClass}`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-slate-900">
                            {feat.title}
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed">{feat.desc}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 text-[11px] text-slate-600 leading-relaxed border-t border-blue-200/60 pt-3.5">
                <p>{t.auth.encryptionNote}</p>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-blue-700 font-medium">
                  <span>AES-256-GCM</span>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span>1x–5x Engine</span>
                  <span aria-hidden="true" className="text-slate-400">
                    ·
                  </span>
                  <span>Playwright Chromium</span>
                </div>
              </div>
            </div>

            {/* Right Login / Create Account Column (Only Login + Password, Zero Google, Zero Ombor) */}
            <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between gap-5 bg-white">
              {/* Clean Step Indicator */}
              <div className="grid grid-cols-2 gap-3 pb-3.5 border-b border-slate-200">
                <div
                  className={`p-2.5 px-3 rounded-xl border transition-colors ${
                    activeStep === 1
                      ? 'bg-blue-50 border-blue-200 text-blue-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className="truncate">{t.auth.step1Label}</span>
                    {activeStep > 1 && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                  </div>
                </div>
                <div
                  className={`p-2.5 px-3 rounded-xl border transition-colors ${
                    activeStep === 2
                      ? 'bg-blue-50 border-blue-200 text-blue-900'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className="truncate">{t.auth.step2Label}</span>
                    {activeStep === 2 && (
                      <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
                    )}
                  </div>
                </div>
              </div>

              <div className="flex-1 flex flex-col justify-center">
                <AnimatePresence mode="wait">
                  {authLoading ? (
                    <motion.div
                      key="loading"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex items-center justify-center py-14 gap-3 text-slate-600"
                    >
                      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                      <span className="text-sm font-medium">{t.common.loading}</span>
                    </motion.div>
                  ) : !firebaseUser ? (
                    <motion.div
                      key="auth-step"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2 }}
                      className="space-y-4 max-w-lg w-full mx-auto lg:mx-0"
                    >
                      <div className="space-y-1">
                        <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight text-balance">
                          {t.auth.signInTitle}
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                          {t.auth.signInSubtitle}
                        </p>
                      </div>

                      {/* Sign In vs Create Account Mode Switcher */}
                      <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                        <button
                          type="button"
                          onClick={() => {
                            setLoginMode('signin');
                            setLocalError(null);
                            setLocalErrorCode(null);
                          }}
                          className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                            loginMode === 'signin'
                              ? 'bg-blue-600 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>{t.auth.signInMode}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLoginMode('register');
                            setLocalError(null);
                            setLocalErrorCode(null);
                          }}
                          className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                            loginMode === 'register'
                              ? 'bg-blue-600 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{t.auth.registerMode}</span>
                        </button>
                      </div>

                      {/* Guided Firebase Provider Setup Banner for auth/operation-not-allowed */}
                      {localErrorCode === 'auth/operation-not-allowed' ? (
                        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs">
                          <div className="font-semibold text-amber-900">
                            {t.auth.providerEnableTitle}
                          </div>
                          <ol className="space-y-1 text-[11px] text-amber-800 list-decimal list-inside leading-relaxed">
                            <li>{t.auth.providerEnableSteps[0]}</li>
                            <li>{t.auth.providerEnableSteps[1]}</li>
                            <li>{t.auth.providerEnableSteps[2]}</li>
                          </ol>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <a
                              href={FIREBASE_AUTH_PROVIDERS_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold text-[11px] transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>{t.auth.openFirebaseConsoleBtn}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleCopyConsoleUrl()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[11px] font-medium cursor-pointer"
                            >
                              {copiedConsoleUrl ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {copiedConsoleUrl ? t.auth.copiedUrlLabel : t.auth.copyConsoleUrlBtn}
                              </span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        (localError || error) && (
                          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs leading-relaxed space-y-2">
                            <div>{localError || error}</div>
                            {loginMode === 'signin' &&
                              (localErrorCode === 'auth/invalid-credential' ||
                                localErrorCode === 'auth/user-not-found') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLoginMode('register');
                                    setConfirmAccountPassword(accountPassword);
                                    setLocalError(null);
                                    setLocalErrorCode(null);
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-2 cursor-pointer"
                                >
                                  <span>{t.auth.switchToCreateHint}</span>
                                </button>
                              )}
                          </div>
                        )
                      )}

                      <form onSubmit={(e) => void handleCredentialsSubmit(e)} className="space-y-3.5">
                        <div
                          className={`grid grid-cols-1 ${
                            loginMode === 'register' ? 'sm:grid-cols-2' : ''
                          } gap-3`}
                        >
                          {loginMode === 'register' && (
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                {t.auth.fullNameOptionalLabel}
                              </label>
                              <input
                                type="text"
                                value={displayName}
                                onChange={(e) => setDisplayName(e.target.value)}
                                placeholder={t.auth.fullNamePlaceholder}
                                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-600 focus:outline-none text-sm text-slate-900 placeholder:text-slate-400"
                              />
                            </div>
                          )}

                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label className="text-xs font-semibold text-slate-700">
                                {t.auth.loginOrEmailLabel}
                              </label>
                              {rememberedLogin && loginOrEmail !== rememberedLogin.loginInput && (
                                <button
                                  type="button"
                                  onClick={() => setLoginOrEmail(rememberedLogin.loginInput)}
                                  className="text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer truncate max-w-[140px]"
                                >
                                  {rememberedLogin.loginInput}
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              value={loginOrEmail}
                              onChange={(e) => setLoginOrEmail(e.target.value)}
                              placeholder={t.auth.loginOrEmailPlaceholder}
                              required
                              autoFocus
                              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-600 focus:outline-none text-sm text-slate-900 placeholder:text-slate-400"
                            />
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500 -mt-1">{t.auth.loginOrEmailHint}</p>

                        <div
                          className={`grid grid-cols-1 ${
                            loginMode === 'register' ? 'sm:grid-cols-2' : ''
                          } gap-3`}
                        >
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              {t.auth.accountPasswordLabel}
                            </label>
                            <div className="relative">
                              <input
                                type={showAccountPass ? 'text' : 'password'}
                                value={accountPassword}
                                onChange={(e) => setAccountPassword(e.target.value)}
                                placeholder="••••••"
                                required
                                className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-600 focus:outline-none text-sm text-slate-900 placeholder:text-slate-400"
                              />
                              <button
                                type="button"
                                onClick={() => setShowAccountPass((v) => !v)}
                                aria-label={
                                  showAccountPass ? t.accounts.hidePassword : t.accounts.showPassword
                                }
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                              >
                                {showAccountPass ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>

                          {loginMode === 'register' && (
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                {t.auth.confirmAccountPasswordLabel}
                              </label>
                              <input
                                type={showAccountPass ? 'text' : 'password'}
                                value={confirmAccountPassword}
                                onChange={(e) => setConfirmAccountPassword(e.target.value)}
                                placeholder="••••••"
                                required
                                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:bg-white focus:border-blue-600 focus:outline-none text-sm text-slate-900 placeholder:text-slate-400"
                              />
                            </div>
                          )}
                        </div>

                        {loginMode === 'register' && accountPassword.length > 0 && (
                          <div className="space-y-1">
                            <div className="grid grid-cols-5 gap-1">
                              {[1, 2, 3, 4, 5].map((bar) => (
                                <div
                                  key={bar}
                                  className={`h-1 rounded-full transition-colors ${
                                    bar <= accountStrength.score
                                      ? accountStrength.level === 'strong'
                                        ? 'bg-emerald-500'
                                        : accountStrength.level === 'medium'
                                          ? 'bg-amber-500'
                                          : 'bg-rose-500'
                                      : 'bg-slate-200'
                                  }`}
                                />
                              ))}
                            </div>
                            <div className="text-[11px] text-right font-medium">
                              <span
                                className={
                                  accountStrength.level === 'strong'
                                    ? 'text-emerald-600'
                                    : accountStrength.level === 'medium'
                                      ? 'text-amber-600'
                                      : 'text-rose-600'
                                }
                              >
                                {accountStrength.level === 'strong'
                                  ? t.auth.strengthStrong
                                  : accountStrength.level === 'medium'
                                    ? t.auth.strengthMedium
                                    : t.auth.strengthWeak}
                              </span>
                            </div>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm shadow-blue-600/25 cursor-pointer"
                        >
                          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                          <span>
                            {submitting
                              ? loginMode === 'register'
                                ? t.auth.creatingAccount
                                : t.auth.signingIn
                              : loginMode === 'register'
                                ? t.auth.createAccountBtn
                                : t.auth.signInAccountBtn}
                          </span>
                        </button>
                      </form>
                    </motion.div>
                  ) : workspaceError ? (
                    <motion.div
                      key="workspace-offline"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2 }}
                      className="space-y-4 max-w-md w-full mx-auto lg:mx-0"
                    >
                      <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-500">{t.auth.signedInAs}</div>
                          <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate mt-0.5">
                            {userHandle}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onSignOut()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{t.auth.logoutBtn}</span>
                        </button>
                      </div>

                      <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                        <div className="flex items-center gap-2.5 text-amber-900 font-semibold text-sm">
                          <WifiOff className="w-4 h-4 shrink-0 text-amber-600" />
                          <span>{t.auth.workspaceOfflineTitle}</span>
                        </div>
                        <p className="text-xs text-amber-800 leading-relaxed">
                          {t.auth.workspaceOfflineDesc}
                        </p>
                        <p className="text-[11px] text-slate-600 font-mono break-words">
                          {workspaceError}
                        </p>
                      </div>

                      {onRetryWorkspace && (
                        <button
                          type="button"
                          disabled={retryingWorkspace}
                          onClick={() => void onRetryWorkspace()}
                          className="w-full py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm shadow-blue-600/25 cursor-pointer"
                        >
                          {retryingWorkspace ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <RefreshCw className="w-4 h-4" />
                          )}
                          <span>
                            {retryingWorkspace
                              ? t.auth.retryingConnectionBtn
                              : t.auth.retryConnectionBtn}
                          </span>
                        </button>
                      )}
                    </motion.div>
                  ) : (
                    <motion.div
                      key="preparing"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2 }}
                      className="space-y-4 max-w-md w-full mx-auto lg:mx-0"
                    >
                      <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-500">{t.auth.signedInAs}</div>
                          <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate mt-0.5">
                            {userHandle}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onSignOut()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{t.auth.logoutBtn}</span>
                        </button>
                      </div>

                      <div className="p-6 rounded-2xl bg-blue-50/70 border border-blue-200 flex flex-col items-center text-center gap-3">
                        <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
                        <div className="space-y-1">
                          <div className="text-sm font-semibold text-slate-900">
                            {t.auth.preparingWorkspace}
                          </div>
                          {(localError || error) && (
                            <p className="text-xs text-rose-600">{localError || error}</p>
                          )}
                        </div>
                        {onRetryWorkspace && (
                          <button
                            type="button"
                            disabled={retryingWorkspace}
                            onClick={() => void onRetryWorkspace()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 border border-blue-200 text-xs font-medium text-blue-700 cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${retryingWorkspace ? 'animate-spin' : ''}`} />
                            <span>{t.common.refresh}</span>
                          </button>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </main>
      </div>
    </MotionConfig>
  );
}
