import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type { User } from 'firebase/auth';
import type { Language } from '../types/nexus.ts';
import type { Translations } from '../lib/i18n.ts';

interface AuthAndVaultGateProps {
  firebaseUser: User | null;
  authLoading: boolean;
  needsSetup: boolean;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  t: Translations;
  onGoogleSignIn: () => Promise<void>;
  onCreateVault: (passphrase: string) => Promise<void>;
  onUnlockVault: (passphrase: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  error: string | null;
}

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

export function AuthAndVaultGate({
  firebaseUser,
  authLoading,
  needsSetup,
  language,
  onChangeLanguage,
  t,
  onGoogleSignIn,
  onCreateVault,
  onUnlockVault,
  onSignOut,
  error,
}: AuthAndVaultGateProps) {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [focusedField, setFocusedField] = useState<'pass' | 'confirm' | null>(null);

  const strength = useMemo(() => getPassphraseStrength(passphrase), [passphrase]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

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
        await onCreateVault(passphrase);
      } else {
        await onUnlockVault(passphrase);
      }
      setPassphrase('');
      setConfirmPassphrase('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t.auth.wrongPassphrase);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleClick = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Google authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeStep = !firebaseUser ? 1 : 2;

  const pipelineNodes = [
    {
      icon: KeyRound,
      label: t.auth.step1Label,
      tone: activeStep >= 1 ? 'text-blue-400 border-blue-500/40 bg-blue-500/15' : 'text-slate-500 border-slate-800 bg-slate-900',
    },
    {
      icon: Lock,
      label: 'AES-256-GCM',
      tone: activeStep === 2 ? 'text-violet-400 border-violet-500/40 bg-violet-500/15' : 'text-slate-400 border-slate-800 bg-slate-900/70',
    },
    {
      icon: Globe,
      label: 'emaktab.uz',
      tone: 'text-emerald-400 border-emerald-500/35 bg-emerald-500/10',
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
      icon: ShieldCheck,
      title: t.auth.feature3Title,
      desc: t.auth.feature3Desc,
      boxClass: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400',
    },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#060913] text-slate-100 flex flex-col relative overflow-hidden">
        {/* Live Ambient Backdrop Motion */}
        <motion.div
          aria-hidden="true"
          animate={{
            opacity: [0.55, 0.85, 0.55],
            scale: [1, 1.05, 1],
          }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -top-40 -left-32 w-[560px] h-[560px] rounded-full bg-blue-600/14 blur-3xl"
        />
        <motion.div
          aria-hidden="true"
          animate={{
            opacity: [0.45, 0.75, 0.45],
            scale: [1.04, 1, 1.04],
          }}
          transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -bottom-44 -right-32 w-[540px] h-[540px] rounded-full bg-violet-600/12 blur-3xl"
        />

        {/* Subtle Architectural Grid Overlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.04] bg-[linear-gradient(to_right,#94a3b8_1px,transparent_1px),linear-gradient(to_bottom,#94a3b8_1px,transparent_1px)] bg-[size:48px_48px]"
        />

        {/* Top Navigation Bar */}
        <header className="relative z-10 flex items-center justify-between gap-6 px-6 lg:px-10 py-4 border-b border-slate-800/80 bg-[#080D1A]/85 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <motion.div
              whileHover={{ rotate: 4, scale: 1.04 }}
              transition={{ duration: 0.18 }}
              className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shrink-0 shadow-lg shadow-blue-900/30"
            >
              <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 text-white" fill="none" stroke="currentColor" strokeWidth="2">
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
        <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8 sm:px-6 lg:px-10">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 border border-slate-800/90 bg-[#0B1120]/95 backdrop-blur-xl rounded-2xl overflow-hidden shadow-2xl shadow-black/60"
          >
            {/* Left Executive Capability Column */}
            <div className="lg:col-span-5 p-8 lg:p-9 border-b lg:border-b-0 lg:border-r border-slate-800/80 bg-gradient-to-b from-[#0E172E] to-[#080D1B] flex flex-col justify-between gap-7">
              <div className="space-y-6">
                <div className="space-y-2.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight leading-tight text-balance">
                    {t.brandName}
                  </h1>
                  <p className="text-xs font-medium tracking-wide text-blue-300/90 leading-relaxed">
                    {t.tagline}
                  </p>
                </div>

                {/* Live Animated 3-Stage Security Architecture Flow */}
                <div className="p-4 rounded-xl bg-[#060913]/85 border border-slate-800/90 space-y-3">
                  <div className="relative flex items-center justify-between gap-2">
                    <div
                      aria-hidden="true"
                      className="absolute left-6 right-6 top-1/2 -translate-y-1/2 h-px bg-slate-800 overflow-hidden"
                    >
                      <motion.div
                        animate={{ x: ['-30%', '130%'] }}
                        transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                        className="h-full w-1/3 bg-gradient-to-r from-transparent via-blue-400 to-transparent"
                      />
                    </div>
                    {pipelineNodes.map((node, idx) => {
                      const Icon = node.icon;
                      return (
                        <motion.div
                          key={node.label}
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: 0.1 + idx * 0.08, duration: 0.25 }}
                          className="relative z-10 flex flex-col items-center gap-1.5"
                        >
                          <motion.div
                            animate={
                              idx === activeStep - 1
                                ? { y: [0, -2, 0] }
                                : undefined
                            }
                            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                            className={`w-9 h-9 rounded-lg border flex items-center justify-center shadow-sm ${node.tone}`}
                          >
                            <Icon className="w-4 h-4" />
                          </motion.div>
                          <span className="font-mono text-[10px] text-slate-400 text-center max-w-[84px] truncate">
                            {node.label}
                          </span>
                        </motion.div>
                      );
                    })}
                  </div>
                </div>

                {/* Feature Architecture List */}
                <div className="space-y-3.5 pt-1">
                  {features.map((feat, idx) => {
                    const Icon = feat.icon;
                    return (
                      <motion.div
                        key={feat.title}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.12 + idx * 0.07, duration: 0.28 }}
                        whileHover={{ x: 3 }}
                        className="flex items-start gap-3.5 p-2.5 -mx-2.5 rounded-xl hover:bg-slate-900/40 transition-colors"
                      >
                        <div
                          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${feat.boxClass}`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <div className="text-sm font-semibold text-white">{feat.title}</div>
                          <p className="text-xs text-slate-400 leading-relaxed">{feat.desc}</p>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 text-xs text-slate-400 leading-relaxed border-t border-slate-800/70 pt-5">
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
            <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-between gap-8">
              {/* Step Progress Track */}
              <div className="grid grid-cols-2 gap-3 pb-5 border-b border-slate-800/80">
                <div
                  className={`p-3 rounded-xl border transition-colors ${
                    activeStep === 1
                      ? 'bg-blue-600/10 border-blue-500/40 text-white'
                      : 'bg-emerald-500/5 border-emerald-500/25 text-emerald-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <span className="truncate">{t.auth.step1Label}</span>
                    {activeStep > 1 && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  </div>
                </div>
                <div
                  className={`p-3 rounded-xl border transition-colors ${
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
                      key="google-step"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.25 }}
                      className="space-y-6 max-w-md"
                    >
                      <div className="space-y-2">
                        <h2 className="font-display text-2xl font-semibold text-white tracking-tight text-balance">
                          {t.auth.signInTitle}
                        </h2>
                        <p className="text-sm text-slate-400 leading-relaxed">
                          {t.auth.signInSubtitle}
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

                      <motion.button
                        type="button"
                        disabled={submitting}
                        whileHover={{ scale: 1.01 }}
                        whileTap={{ scale: 0.99 }}
                        onClick={() => void handleGoogleClick()}
                        className="w-full py-3.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-medium text-sm transition-colors flex items-center justify-center gap-3 shadow-lg shadow-blue-950/40 cursor-pointer"
                      >
                        {submitting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <KeyRound className="w-4 h-4" />
                        )}
                        <span>{submitting ? t.auth.signingIn : t.auth.signInWithGoogle}</span>
                      </motion.button>
                    </motion.div>
                  ) : (
                    <motion.form
                      key={needsSetup ? 'vault-setup' : 'vault-unlock'}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.25 }}
                      onSubmit={(e) => void handleSubmit(e)}
                      className="space-y-5 max-w-md"
                    >
                      <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#060913] border border-slate-800/90">
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-400">{t.auth.signedInAs}</div>
                          <div className="text-xs sm:text-sm font-medium text-slate-100 truncate mt-0.5">
                            {firebaseUser.email}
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

                      <div className="space-y-1.5">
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

                      <div className="space-y-3.5">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">
                            {t.auth.passphraseLabel}
                          </label>
                          <div
                            className={`relative rounded-xl transition-shadow ${
                              focusedField === 'pass'
                                ? 'ring-2 ring-blue-500/30'
                                : ''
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
                              aria-label={showPass ? t.accounts.hidePassword : t.accounts.showPassword}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                            >
                              {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
                                focusedField === 'confirm'
                                  ? 'ring-2 ring-blue-500/30'
                                  : ''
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

                      <motion.button
                        type="submit"
                        disabled={submitting}
                        whileHover={{ scale: 1.01 }}
                        whileTap={{ scale: 0.99 }}
                        className="w-full py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-medium text-sm transition-colors flex items-center justify-center gap-2 shadow-lg shadow-blue-950/40 cursor-pointer"
                      >
                        {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{needsSetup ? t.auth.createVaultBtn : t.auth.unlockVaultBtn}</span>
                      </motion.button>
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
