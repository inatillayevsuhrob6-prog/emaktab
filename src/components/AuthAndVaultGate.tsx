import { useEffect, useMemo, useState, type FormEvent, type MouseEvent } from 'react';
import {
  ArrowRight,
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
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useMotionTemplate,
  useMotionValue,
} from 'motion/react';
import type { User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { Language } from '../types/nexus.ts';
import type { Translations } from '../lib/i18n.ts';
import {
  formatAccountHandle,
  type RememberedGoogleAccount,
  type RememberedLoginAccount,
} from '../lib/firebase.ts';

interface AuthAndVaultGateProps {
  firebaseUser: User | null;
  authLoading: boolean;
  needsSetup: boolean;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  t: Translations;
  rememberedGoogle: RememberedGoogleAccount | null;
  rememberedLogin: RememberedLoginAccount | null;
  onGoogleSignIn: (options?: { loginHint?: string; forceSelectAccount?: boolean }) => Promise<void>;
  onForgetRememberedGoogle: () => void;
  onEmailSignIn: (loginOrEmail: string, password: string) => Promise<void>;
  onEmailRegister: (loginOrEmail: string, password: string, displayName?: string) => Promise<void>;
  onCreateVault: (passphrase: string, rememberOnDevice?: boolean) => Promise<void>;
  onQuickCreateVault: () => Promise<void>;
  onUnlockVault: (passphrase: string, rememberOnDevice?: boolean) => Promise<void>;
  onResetVault: () => Promise<void>;
  onSignOut: () => Promise<void>;
  error: string | null;
  workspaceError?: string | null;
  retryingWorkspace?: boolean;
  onRetryWorkspace?: () => Promise<void>;
}

const FIREBASE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

function getPassphraseStrength(value: string): { score: number; level: 'weak' | 'medium' | 'strong' } {
  if (!value) return { score: 0, level: 'weak' };
  let points = 0;
  if (value.length >= 8) points += 1;
  if (value.length >= 12) points += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) points += 1;
  if (/[0-9]/.test(value)) points += 1;
  if (/[^A-Za-z0-9]/.test(value)) points += 1;
  if (points <= 2) return { score: Math.max(1, points), level: 'weak' };
  if (points <= 3) return { score: 3, level: 'medium' };
  return { score: 5, level: 'strong' };
}

function getInitials(nameOrEmail: string): string {
  const clean = nameOrEmail.trim();
  if (!clean) return 'NX';
  const parts = clean.split(/[\s.@_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function AuthAndVaultGate({
  firebaseUser,
  authLoading,
  needsSetup,
  language,
  onChangeLanguage,
  t,
  rememberedGoogle,
  rememberedLogin,
  onGoogleSignIn,
  onForgetRememberedGoogle,
  onEmailSignIn,
  onEmailRegister,
  onCreateVault,
  onQuickCreateVault,
  onUnlockVault,
  onResetVault,
  onSignOut,
  error,
  workspaceError,
  retryingWorkspace = false,
  onRetryWorkspace,
}: AuthAndVaultGateProps) {
  // Vault form state
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [rememberVaultOnDevice, setRememberVaultOnDevice] = useState(true);

  // Dual Auth UI state
  const [authTab, setAuthTab] = useState<'google' | 'login'>('google');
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
  const [resettingVault, setResettingVault] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [previewStage, setPreviewStage] = useState<0 | 1 | 2>(0);
  const [stagePaused, setStagePaused] = useState(false);

  // Pointer-reactive spotlight inside the enterprise card
  const mouseX = useMotionValue(320);
  const mouseY = useMotionValue(220);
  const cardSpotlight = useMotionTemplate`radial-gradient(460px circle at ${mouseX}px ${mouseY}px, rgba(59, 130, 246, 0.08), transparent 68%)`;

  const handleCardPointerMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left);
    mouseY.set(e.clientY - rect.top);
  };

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

  const strength = useMemo(() => getPassphraseStrength(passphrase), [passphrase]);
  const accountStrength = useMemo(
    () => getPassphraseStrength(accountPassword),
    [accountPassword],
  );

  const handleVaultSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalErrorCode(null);

    if (passphrase.length < 8) {
      setLocalError(t.auth.passphraseMinLength);
      return;
    }
    if (needsSetup && passphrase !== confirmPassphrase) {
      setLocalError(t.auth.passphraseMismatch);
      return;
    }

    setSubmitting(true);
    try {
      if (needsSetup) {
        await onCreateVault(passphrase, rememberVaultOnDevice);
      } else {
        await onUnlockVault(passphrase, rememberVaultOnDevice);
      }
      setPassphrase('');
      setConfirmPassphrase('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t.auth.wrongPassphrase);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickOrResetVault = async () => {
    setLocalError(null);
    setLocalErrorCode(null);
    setResettingVault(true);
    try {
      if (needsSetup) {
        await onQuickCreateVault();
      } else {
        await onResetVault();
      }
      setPassphrase('');
      setConfirmPassphrase('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t.auth.wrongPassphrase);
    } finally {
      setResettingVault(false);
    }
  };

  const handleGoogleClick = async (options?: {
    loginHint?: string;
    forceSelectAccount?: boolean;
  }) => {
    setLocalError(null);
    setLocalErrorCode(null);
    setSubmitting(true);
    try {
      await onGoogleSignIn(options);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : null;
      setLocalErrorCode(code);
      setLocalError(err instanceof Error ? err.message : 'Google authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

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
          ? 'text-blue-400 border-blue-500/40 bg-blue-500/15'
          : 'text-slate-500 border-slate-800 bg-slate-900',
    },
    {
      icon: Lock,
      label: t.auth.nodeLabels[1],
      tone:
        activeStep === 2
          ? 'text-violet-400 border-violet-500/40 bg-violet-500/15'
          : 'text-slate-300 border-slate-700 bg-slate-900/90',
    },
    {
      icon: Globe,
      label: t.auth.nodeLabels[2],
      tone: 'text-emerald-400 border-emerald-500/35 bg-emerald-500/10',
    },
  ];

  const interactiveStages = [
    {
      icon: UserCheck,
      title: t.auth.stageTitles[0],
      desc: t.auth.stageDescs[0],
      accent: 'from-blue-600/20 to-indigo-600/10 border-blue-500/35 text-blue-300',
      tokens: ['Google OAuth', 'Login + Password'],
    },
    {
      icon: ShieldCheck,
      title: t.auth.stageTitles[1],
      desc: t.auth.stageDescs[1],
      accent: 'from-violet-600/20 to-purple-600/10 border-violet-500/35 text-violet-300',
      tokens: ['scrypt KDF', 'AES-256-GCM'],
    },
    {
      icon: Bot,
      title: t.auth.stageTitles[2],
      desc: t.auth.stageDescs[2],
      accent: 'from-emerald-600/20 to-teal-600/10 border-emerald-500/35 text-emerald-300',
      tokens: ['30+ Batch', 'Grades & Schedule'],
    },
  ];

  const features = [
    {
      icon: Users,
      title: t.auth.feature1Title,
      desc: t.auth.feature1Desc,
      boxClass: 'bg-blue-500/10 border-blue-500/25 text-blue-400',
    },
    {
      icon: Clock,
      title: t.auth.feature2Title,
      desc: t.auth.feature2Desc,
      boxClass: 'bg-violet-500/10 border-violet-500/25 text-violet-400',
    },
    {
      icon: Sparkles,
      title: t.auth.feature3Title,
      desc: t.auth.feature3Desc,
      boxClass: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400',
    },
  ];

  const activeStage = interactiveStages[previewStage];
  const StageIcon = activeStage.icon;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#060913] text-slate-100 flex flex-col relative overflow-hidden">
        {/* Live Kinetic Ambient Backdrop */}
        <motion.div
          aria-hidden="true"
          animate={{
            opacity: [0.48, 0.82, 0.48],
            scale: [1, 1.07, 1],
            x: [0, 18, 0],
          }}
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -top-44 -left-36 w-[600px] h-[600px] rounded-full bg-blue-600/16 blur-3xl"
        />
        <motion.div
          aria-hidden="true"
          animate={{
            opacity: [0.38, 0.74, 0.38],
            scale: [1.05, 1, 1.05],
            x: [0, -16, 0],
          }}
          transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -bottom-44 -right-32 w-[560px] h-[560px] rounded-full bg-violet-600/14 blur-3xl"
        />
        <motion.div
          aria-hidden="true"
          animate={{
            opacity: [0.16, 0.34, 0.16],
            y: [-10, 12, -10],
          }}
          transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute top-1/3 left-1/2 -translate-x-1/2 w-[420px] h-[420px] rounded-full bg-emerald-500/8 blur-3xl"
        />

        {/* Architectural Grid Overlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.045] bg-[linear-gradient(to_right,#94a3b8_1px,transparent_1px),linear-gradient(to_bottom,#94a3b8_1px,transparent_1px)] bg-[size:48px_48px]"
        />

        {/* Compact Sticky Top Navigation Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-5 lg:px-10 py-3 border-b border-slate-800/80 bg-[#080D1A]/88 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <motion.div
              whileHover={{ rotate: 5, scale: 1.05 }}
              transition={{ duration: 0.18 }}
              className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shrink-0 shadow-lg shadow-blue-900/30"
            >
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
            </motion.div>
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap truncate">
              {t.brandName}
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-lg shrink-0">
            {(['uz', 'en', 'ru'] as Language[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => onChangeLanguage(lang)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === lang
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {lang === 'uz' ? "O'zbekcha" : lang === 'en' ? 'English' : 'Русский'}
              </button>
            ))}
          </div>
        </header>

        {/* Main Enterprise Access Workspace */}
        <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-5 sm:px-6 lg:px-10">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            onMouseMove={handleCardPointerMove}
            className="relative w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 border border-slate-800/90 bg-[#0B1120]/95 backdrop-blur-xl rounded-2xl overflow-hidden shadow-2xl shadow-black/60"
          >
            {/* Pointer-Reactive Spotlight Overlay */}
            <motion.div
              aria-hidden="true"
              style={{ background: cardSpotlight }}
              className="pointer-events-none absolute inset-0 z-0"
            />

            {/* Left Interactive System Architecture Column */}
            <div className="relative z-10 lg:col-span-5 p-6 lg:p-8 border-b lg:border-b-0 lg:border-r border-slate-800/80 bg-gradient-to-b from-[#0E172E]/95 to-[#080D1B]/95 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight leading-tight text-balance">
                    {t.brandName}
                  </h1>
                  <p className="text-[11px] sm:text-xs font-medium tracking-wide text-blue-300/90 leading-relaxed">
                    {t.tagline}
                  </p>
                </div>

                {/* Interactive Animated 3-Stage Security Pipeline */}
                <div className="p-4 rounded-xl bg-[#060913]/90 border border-slate-800/90 space-y-3.5">
                  <div className="relative flex items-center justify-between gap-2 px-1">
                    <div
                      aria-hidden="true"
                      className="absolute left-9 right-9 top-4.5 h-px bg-slate-800 overflow-hidden"
                    >
                      <motion.div
                        animate={{ x: ['-35%', '135%'] }}
                        transition={{ duration: 2.3, repeat: Infinity, ease: 'easeInOut' }}
                        className="h-full w-1/3 bg-gradient-to-r from-transparent via-blue-400 to-transparent"
                      />
                    </div>
                    {pipelineNodes.map((node, idx) => {
                      const Icon = node.icon;
                      const isHighlighted = previewStage === idx || idx === activeStep - 1;
                      return (
                        <motion.button
                          key={node.label}
                          type="button"
                          onClick={() => {
                            setStagePaused(true);
                            setPreviewStage(idx as 0 | 1 | 2);
                          }}
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.96 }}
                          className="relative z-10 flex flex-col items-center gap-1.5 cursor-pointer group"
                        >
                          <motion.div
                            animate={isHighlighted ? { y: [0, -2, 0] } : undefined}
                            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                            className={`w-9 h-9 rounded-lg border flex items-center justify-center shadow-sm transition-all ${
                              previewStage === idx
                                ? `ring-2 ring-blue-500/35 ${node.tone}`
                                : node.tone
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </motion.div>
                          <span className="font-mono text-[10px] text-slate-300 group-hover:text-white text-center whitespace-nowrap transition-colors">
                            {node.label}
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* Interactive Stage Progress & Detail Preview */}
                  <div className="pt-2 border-t border-slate-800/70">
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
                          className="h-1 rounded-full bg-slate-800 overflow-hidden cursor-pointer"
                        >
                          <motion.div
                            key={`${idx}-${previewStage === idx ? 'active' : 'idle'}`}
                            className={`h-full rounded-full ${
                              previewStage === idx
                                ? 'bg-blue-500'
                                : previewStage > idx
                                  ? 'bg-slate-600'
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
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className={`p-3 rounded-lg border bg-gradient-to-br ${activeStage.accent} space-y-2`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-white">
                            <StageIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{activeStage.title}</span>
                          </div>
                          <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-300/90">
                            {activeStage.tokens.map((tok) => (
                              <span key={tok} className="px-1.5 py-0.5 rounded bg-black/30">
                                {tok}
                              </span>
                            ))}
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {activeStage.desc}
                        </p>
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </div>

                {/* Feature Architecture List */}
                <div className="space-y-2">
                  {features.map((feat, idx) => {
                    const Icon = feat.icon;
                    return (
                      <motion.div
                        key={feat.title}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.08 + idx * 0.05, duration: 0.25 }}
                        whileHover={{ x: 4 }}
                        className="flex items-start gap-3 p-2 -mx-2 rounded-xl hover:bg-slate-900/45 transition-colors"
                      >
                        <div
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${feat.boxClass}`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-white">
                            {feat.title}
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed">{feat.desc}</p>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 text-[11px] text-slate-400 leading-relaxed border-t border-slate-800/70 pt-3.5">
                <p>{t.auth.encryptionNote}</p>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-300">
                  <span>AES-256-GCM</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>scrypt KDF</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>Playwright Chromium</span>
                </div>
              </div>
            </div>

            {/* Right Authentication & Vault Column */}
            <div className="relative z-10 lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between gap-5">
              {/* Step Progress Track */}
              <div className="grid grid-cols-2 gap-3 pb-3.5 border-b border-slate-800/80">
                <div
                  className={`p-2.5 px-3 rounded-xl border transition-colors ${
                    activeStep === 1
                      ? 'bg-blue-600/10 border-blue-500/40 text-white'
                      : 'bg-emerald-500/5 border-emerald-500/25 text-emerald-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <span className="truncate">{t.auth.step1Label}</span>
                    {activeStep > 1 && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                  </div>
                </div>
                <div
                  className={`p-2.5 px-3 rounded-xl border transition-colors ${
                    activeStep === 2
                      ? 'bg-violet-600/10 border-violet-500/40 text-white'
                      : 'bg-[#060913] border-slate-800/80 text-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <span className="truncate">{t.auth.step2Label}</span>
                    {activeStep === 2 && <Lock className="w-3.5 h-3.5 text-violet-400 shrink-0" />}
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
                      className="flex items-center justify-center py-14 gap-3 text-slate-300"
                    >
                      <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                      <span className="text-sm">{t.common.loading}</span>
                    </motion.div>
                  ) : !firebaseUser ? (
                    <motion.div
                      key="auth-step"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.25 }}
                      className="space-y-4 max-w-lg w-full"
                    >
                      <div className="space-y-1">
                        <h2 className="font-display text-xl sm:text-2xl font-semibold text-white tracking-tight text-balance">
                          {t.auth.signInTitle}
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                          {t.auth.signInSubtitle}
                        </p>
                      </div>

                      {/* Auth Method Switcher (Google vs Login/Password) */}
                      <div className="grid grid-cols-2 p-1 rounded-xl bg-[#060913] border border-slate-800/90 relative">
                        {(['google', 'login'] as const).map((tab) => {
                          const isSelected = authTab === tab;
                          return (
                            <button
                              key={tab}
                              type="button"
                              onClick={() => {
                                setAuthTab(tab);
                                setLocalError(null);
                                setLocalErrorCode(null);
                              }}
                              className={`relative z-10 py-2 px-3 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                                isSelected ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {isSelected && (
                                <motion.div
                                  layoutId="auth-method-indicator"
                                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                  className="absolute inset-0 rounded-lg bg-blue-600 shadow-sm shadow-blue-950/60"
                                />
                              )}
                              <span className="relative z-10 flex items-center gap-2">
                                {tab === 'google' ? (
                                  <Globe className="w-3.5 h-3.5" />
                                ) : (
                                  <KeyRound className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {tab === 'google' ? t.auth.googleTab : t.auth.loginTab}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Guided Firebase Provider Setup Banner for auth/operation-not-allowed */}
                      {localErrorCode === 'auth/operation-not-allowed' ? (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2.5 text-xs"
                        >
                          <div className="font-semibold text-amber-200">
                            {t.auth.providerEnableTitle}
                          </div>
                          <ol className="space-y-1 text-[11px] text-amber-100/90 list-decimal list-inside leading-relaxed">
                            <li>{t.auth.providerEnableSteps[0]}</li>
                            <li>{t.auth.providerEnableSteps[1]}</li>
                            <li>{t.auth.providerEnableSteps[2]}</li>
                          </ol>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <a
                              href={FIREBASE_AUTH_PROVIDERS_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px] transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>{t.auth.openFirebaseConsoleBtn}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleCopyConsoleUrl()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium cursor-pointer"
                            >
                              {copiedConsoleUrl ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {copiedConsoleUrl
                                  ? t.auth.copiedUrlLabel
                                  : t.auth.copyConsoleUrlBtn}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() =>
                                void handleGoogleClick(
                                  rememberedGoogle
                                    ? { loginHint: rememberedGoogle.email }
                                    : undefined,
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium cursor-pointer"
                            >
                              <span>{t.auth.orUseGoogleBtn}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </motion.div>
                      ) : (
                        (localError || error) && (
                          <motion.div
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs leading-relaxed space-y-2"
                          >
                            <div>{localError || error}</div>
                            {authTab === 'login' &&
                              loginMode === 'signin' &&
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
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-300 hover:text-blue-200 underline underline-offset-2 cursor-pointer"
                                >
                                  <span>{t.auth.switchToCreateHint}</span>
                                </button>
                              )}
                          </motion.div>
                        )
                      )}

                      <AnimatePresence mode="wait">
                        {authTab === 'google' ? (
                          <motion.div
                            key="tab-google"
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 8 }}
                            transition={{ duration: 0.2 }}
                            className="space-y-3"
                          >
                            {/* Saved Google Account Quick-Continue Card */}
                            {rememberedGoogle && (
                              <motion.div
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="p-4 rounded-xl bg-gradient-to-br from-blue-600/14 to-indigo-600/5 border border-blue-500/35 space-y-3"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-medium text-blue-300">
                                    {t.auth.savedGoogleLabel}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={onForgetRememberedGoogle}
                                    className="text-[11px] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                                  >
                                    {t.auth.forgetSavedAccount}
                                  </button>
                                </div>

                                <div className="flex items-center gap-3">
                                  {rememberedGoogle.photoURL ? (
                                    <img
                                      src={rememberedGoogle.photoURL}
                                      alt={rememberedGoogle.displayName}
                                      referrerPolicy="no-referrer"
                                      className="w-10 h-10 rounded-full border border-blue-400/40 object-cover shrink-0"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-full bg-blue-600/30 border border-blue-400/40 flex items-center justify-center text-xs font-bold text-blue-100 shrink-0">
                                      {getInitials(
                                        rememberedGoogle.displayName || rememberedGoogle.email,
                                      )}
                                    </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <div className="text-sm font-semibold text-white truncate">
                                      {rememberedGoogle.displayName}
                                    </div>
                                    <div className="text-xs text-slate-300 font-mono truncate">
                                      {rememberedGoogle.email}
                                    </div>
                                  </div>
                                </div>

                                <motion.button
                                  type="button"
                                  disabled={submitting}
                                  whileHover={{ scale: 1.01 }}
                                  whileTap={{ scale: 0.99 }}
                                  onClick={() =>
                                    void handleGoogleClick({
                                      loginHint: rememberedGoogle.email,
                                    })
                                  }
                                  className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-medium text-sm transition-colors flex items-center justify-between gap-3 shadow-lg shadow-blue-950/40 cursor-pointer"
                                >
                                  <span className="truncate">
                                    {submitting
                                      ? t.auth.signingIn
                                      : t.auth.continueAsSavedGoogle}
                                  </span>
                                  {submitting ? (
                                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                  ) : (
                                    <ArrowRight className="w-4 h-4 shrink-0" />
                                  )}
                                </motion.button>
                              </motion.div>
                            )}

                            {/* Standard or Switch Google Account Button */}
                            <motion.button
                              type="button"
                              disabled={submitting}
                              whileHover={{ scale: 1.01 }}
                              whileTap={{ scale: 0.99 }}
                              onClick={() =>
                                void handleGoogleClick(
                                  rememberedGoogle ? { forceSelectAccount: true } : undefined,
                                )
                              }
                              className={`w-full py-3 px-5 rounded-xl font-medium text-sm transition-colors flex items-center justify-center gap-3 cursor-pointer ${
                                rememberedGoogle
                                  ? 'bg-[#060913] hover:bg-slate-900 border border-slate-700/80 text-slate-200'
                                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-950/40'
                              } disabled:opacity-60`}
                            >
                              {submitting && !rememberedGoogle ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <svg
                                  className="w-4 h-4 shrink-0"
                                  viewBox="0 0 24 24"
                                  aria-hidden="true"
                                >
                                  <path
                                    fill="currentColor"
                                    d="M21.35 11.1h-9.17v2.92h5.35c-.46 2.4-2.55 3.92-5.35 3.92a5.94 5.94 0 1 1 0-11.88c1.49 0 2.83.53 3.88 1.54l2.14-2.14A8.9 8.9 0 0 0 12.18 3a9.18 9.18 0 1 0 0 18.36c5.3 0 8.82-3.73 8.82-8.98 0-.48-.05-.88-.15-1.28Z"
                                  />
                                </svg>
                              )}
                              <span>
                                {rememberedGoogle
                                  ? t.auth.switchGoogleAccount
                                  : submitting
                                    ? t.auth.signingIn
                                    : t.auth.signInWithGoogle}
                              </span>
                            </motion.button>
                          </motion.div>
                        ) : (
                          <motion.form
                            key="tab-login"
                            initial={{ opacity: 0, x: 8 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -8 }}
                            transition={{ duration: 0.2 }}
                            onSubmit={(e) => void handleCredentialsSubmit(e)}
                            className="space-y-3"
                          >
                            {/* Sign In vs Create Account Toggle */}
                            <div className="flex items-center gap-2 border-b border-slate-800/80 pb-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setLoginMode('signin');
                                  setLocalError(null);
                                  setLocalErrorCode(null);
                                }}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                                  loginMode === 'signin'
                                    ? 'bg-slate-800 text-white'
                                    : 'text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                <UserCheck className="w-3.5 h-3.5 text-blue-400" />
                                <span>{t.auth.signInMode}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setLoginMode('register');
                                  setLocalError(null);
                                  setLocalErrorCode(null);
                                }}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                                  loginMode === 'register'
                                    ? 'bg-violet-600/20 border border-violet-500/35 text-violet-200'
                                    : 'text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                <UserPlus className="w-3.5 h-3.5 text-violet-400" />
                                <span>{t.auth.registerMode}</span>
                              </button>
                            </div>

                            <div
                              className={`grid grid-cols-1 ${
                                loginMode === 'register' ? 'sm:grid-cols-2' : ''
                              } gap-3`}
                            >
                              {loginMode === 'register' && (
                                <div>
                                  <label className="block text-xs font-medium text-slate-300 mb-1">
                                    {t.auth.fullNameOptionalLabel}
                                  </label>
                                  <input
                                    type="text"
                                    value={displayName}
                                    onChange={(e) => setDisplayName(e.target.value)}
                                    placeholder={t.auth.fullNamePlaceholder}
                                    className="w-full px-3.5 py-2 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                                  />
                                </div>
                              )}

                              <div>
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <label className="text-xs font-medium text-slate-300">
                                    {t.auth.loginOrEmailLabel}
                                  </label>
                                  {rememberedLogin &&
                                    loginOrEmail !== rememberedLogin.loginInput && (
                                      <button
                                        type="button"
                                        onClick={() => setLoginOrEmail(rememberedLogin.loginInput)}
                                        className="text-[11px] text-blue-400 hover:text-blue-300 cursor-pointer truncate max-w-[140px]"
                                      >
                                        {rememberedLogin.loginInput}
                                      </button>
                                    )}
                                </div>
                                <div
                                  className={`rounded-xl transition-shadow ${
                                    focusedField === 'login' ? 'ring-2 ring-blue-500/30' : ''
                                  }`}
                                >
                                  <input
                                    type="text"
                                    value={loginOrEmail}
                                    onFocus={() => setFocusedField('login')}
                                    onBlur={() => setFocusedField(null)}
                                    onChange={(e) => setLoginOrEmail(e.target.value)}
                                    placeholder={t.auth.loginOrEmailPlaceholder}
                                    required
                                    className="w-full px-3.5 py-2 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                                  />
                                </div>
                              </div>
                            </div>

                            <p className="text-[11px] text-slate-500 -mt-1">
                              {t.auth.loginOrEmailHint}
                            </p>

                            <div
                              className={`grid grid-cols-1 ${
                                loginMode === 'register' ? 'sm:grid-cols-2' : ''
                              } gap-3`}
                            >
                              <div>
                                <label className="block text-xs font-medium text-slate-300 mb-1">
                                  {t.auth.accountPasswordLabel}
                                </label>
                                <div
                                  className={`relative rounded-xl transition-shadow ${
                                    focusedField === 'accPass' ? 'ring-2 ring-blue-500/30' : ''
                                  }`}
                                >
                                  <input
                                    type={showAccountPass ? 'text' : 'password'}
                                    value={accountPassword}
                                    onFocus={() => setFocusedField('accPass')}
                                    onBlur={() => setFocusedField(null)}
                                    onChange={(e) => setAccountPassword(e.target.value)}
                                    placeholder="••••••"
                                    required
                                    className="w-full px-3.5 py-2 pr-10 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowAccountPass((v) => !v)}
                                    aria-label={
                                      showAccountPass
                                        ? t.accounts.hidePassword
                                        : t.accounts.showPassword
                                    }
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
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
                                  <label className="block text-xs font-medium text-slate-300 mb-1">
                                    {t.auth.confirmAccountPasswordLabel}
                                  </label>
                                  <input
                                    type={showAccountPass ? 'text' : 'password'}
                                    value={confirmAccountPassword}
                                    onChange={(e) => setConfirmAccountPassword(e.target.value)}
                                    placeholder="••••••"
                                    required
                                    className="w-full px-3.5 py-2 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                                  />
                                </div>
                              )}
                            </div>

                            {loginMode === 'register' && accountPassword.length > 0 && (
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
                                        : 'bg-slate-800'
                                    }`}
                                  />
                                ))}
                              </div>
                            )}

                            <motion.button
                              type="submit"
                              disabled={submitting}
                              whileHover={{ scale: 1.01 }}
                              whileTap={{ scale: 0.99 }}
                              className="w-full py-2.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-medium text-sm transition-colors flex items-center justify-center gap-2 shadow-lg shadow-blue-950/40 cursor-pointer"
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
                            </motion.button>
                          </motion.form>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  ) : workspaceError ? (
                    <motion.div
                      key="workspace-offline"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.25 }}
                      className="space-y-4 max-w-md w-full"
                    >
                      <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#060913] border border-slate-800/90">
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-400">{t.auth.signedInAs}</div>
                          <div className="text-xs sm:text-sm font-medium text-slate-100 truncate mt-0.5">
                            {userHandle}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onSignOut()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{t.auth.logoutBtn}</span>
                        </button>
                      </div>

                      <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2.5">
                        <div className="flex items-center gap-2.5 text-amber-200 font-semibold text-sm">
                          <WifiOff className="w-4 h-4 shrink-0" />
                          <span>{t.auth.workspaceOfflineTitle}</span>
                        </div>
                        <p className="text-xs text-amber-100/85 leading-relaxed">
                          {t.auth.workspaceOfflineDesc}
                        </p>
                        <p className="text-[11px] text-slate-300 font-mono break-words">
                          {workspaceError}
                        </p>
                      </div>

                      {onRetryWorkspace && (
                        <button
                          type="button"
                          disabled={retryingWorkspace}
                          onClick={() => void onRetryWorkspace()}
                          className="w-full py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-medium text-sm transition-colors flex items-center justify-center gap-2 shadow-lg shadow-blue-950/40 cursor-pointer"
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
                    <motion.form
                      key={needsSetup ? 'vault-setup' : 'vault-unlock'}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.25 }}
                      onSubmit={(e) => void handleVaultSubmit(e)}
                      className="space-y-4 max-w-md w-full"
                    >
                      <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#060913] border border-slate-800/90">
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-400">{t.auth.signedInAs}</div>
                          <div className="text-xs sm:text-sm font-medium text-slate-100 truncate mt-0.5">
                            {userHandle}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onSignOut()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{t.auth.logoutBtn}</span>
                        </button>
                      </div>

                      <div className="space-y-1">
                        <h2 className="font-display text-2xl font-semibold text-white tracking-tight text-balance">
                          {needsSetup ? t.auth.vaultSetupTitle : t.auth.vaultUnlockTitle}
                        </h2>
                        <p className="text-sm text-slate-400 leading-relaxed">
                          {needsSetup ? t.auth.vaultSetupSubtitle : t.auth.vaultUnlockSubtitle}
                        </p>
                      </div>

                      {(localError || error) && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
                        >
                          {localError || error}
                        </motion.div>
                      )}

                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">
                            {t.auth.passphraseLabel}
                          </label>
                          <div
                            className={`relative rounded-xl transition-shadow ${
                              focusedField === 'pass' ? 'ring-2 ring-blue-500/30' : ''
                            }`}
                          >
                            <input
                              type={showPass ? 'text' : 'password'}
                              value={passphrase}
                              onFocus={() => setFocusedField('pass')}
                              onBlur={() => setFocusedField(null)}
                              onChange={(e) => setPassphrase(e.target.value)}
                              placeholder={t.auth.passphrasePlaceholder}
                              autoFocus
                              required
                              className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPass((v) => !v)}
                              aria-label={
                                showPass ? t.accounts.hidePassword : t.accounts.showPassword
                              }
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                            >
                              {showPass ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>

                          {needsSetup && passphrase.length > 0 && (
                            <div className="mt-2 space-y-1.5">
                              <div className="grid grid-cols-5 gap-1">
                                {[1, 2, 3, 4, 5].map((bar) => (
                                  <motion.div
                                    key={bar}
                                    initial={{ scaleX: 0.4, opacity: 0.5 }}
                                    animate={{ scaleX: 1, opacity: 1 }}
                                    transition={{ duration: 0.16 }}
                                    className={`h-1 rounded-full origin-left transition-colors ${
                                      bar <= strength.score
                                        ? strength.level === 'strong'
                                          ? 'bg-emerald-500'
                                          : strength.level === 'medium'
                                            ? 'bg-amber-500'
                                            : 'bg-rose-500'
                                        : 'bg-slate-800'
                                    }`}
                                  />
                                ))}
                              </div>
                              <div className="text-[11px] text-slate-400 flex items-center justify-end">
                                <span
                                  className={
                                    strength.level === 'strong'
                                      ? 'text-emerald-400'
                                      : strength.level === 'medium'
                                        ? 'text-amber-400'
                                        : 'text-rose-400'
                                  }
                                >
                                  {strength.level === 'strong'
                                    ? t.auth.strengthStrong
                                    : strength.level === 'medium'
                                      ? t.auth.strengthMedium
                                      : t.auth.strengthWeak}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>

                        {needsSetup && (
                          <div>
                            <label className="block text-xs font-medium text-slate-300 mb-1.5">
                              {t.auth.confirmPassphraseLabel}
                            </label>
                            <div
                              className={`rounded-xl transition-shadow ${
                                focusedField === 'confirm' ? 'ring-2 ring-blue-500/30' : ''
                              }`}
                            >
                              <input
                                type={showPass ? 'text' : 'password'}
                                value={confirmPassphrase}
                                onFocus={() => setFocusedField('confirm')}
                                onBlur={() => setFocusedField(null)}
                                onChange={(e) => setConfirmPassphrase(e.target.value)}
                                placeholder={t.auth.passphrasePlaceholder}
                                required
                                className="w-full px-3.5 py-2.5 rounded-xl bg-[#060913] border border-slate-700/80 focus:border-blue-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={rememberVaultOnDevice}
                          onChange={(e) => setRememberVaultOnDevice(e.target.checked)}
                          className="w-4 h-4 rounded border-slate-700 bg-[#060913] text-blue-600 focus:ring-blue-500/40 cursor-pointer"
                        />
                        <span>{t.auth.rememberVaultDeviceLabel}</span>
                      </label>

                      <motion.button
                        type="submit"
                        disabled={submitting || resettingVault}
                        whileHover={{ scale: 1.01 }}
                        whileTap={{ scale: 0.99 }}
                        className="w-full py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-medium text-sm transition-colors flex items-center justify-center gap-2 shadow-lg shadow-blue-950/40 cursor-pointer"
                      >
                        {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{needsSetup ? t.auth.createVaultBtn : t.auth.unlockVaultBtn}</span>
                      </motion.button>

                      {/* Seamless 1-Click Enter (New User) or Vault Recovery Reset (Returning User) */}
                      <div className="p-3.5 rounded-xl bg-[#060913]/90 border border-slate-800/90 space-y-2.5">
                        {!needsSetup && (
                          <div className="space-y-0.5">
                            <div className="text-xs font-medium text-slate-200">
                              {t.auth.forgotVaultTitle}
                            </div>
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                              {t.auth.resetVaultHint}
                            </p>
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={submitting || resettingVault}
                          onClick={() => void handleQuickOrResetVault()}
                          className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 border border-slate-700/80 text-xs font-medium text-blue-300 hover:text-blue-200 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {resettingVault ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                          )}
                          <span>
                            {resettingVault
                              ? t.auth.resettingVaultBtn
                              : needsSetup
                                ? t.auth.quickEnterGoogleBtn
                                : t.auth.resetVaultBtn}
                          </span>
                        </button>
                      </div>
                    </motion.form>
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
