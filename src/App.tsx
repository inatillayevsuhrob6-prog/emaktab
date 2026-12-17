import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Timestamp,
} from 'firebase/firestore';
import {
  Activity,
  Bot,
  Columns2,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  Sparkles,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  auth,
  authFetch,
  clearDeviceVaultPassphrase,
  createFormattedAuthError,
  db,
  deriveQuickVaultSecret,
  formatAccountHandle,
  getDeviceVaultPassphrase,
  getFirestoreOfflineMessage,
  getRememberedLoginAccount,
  getRememberedVaultMode,
  handleFirestoreError,
  isFirestoreOfflineError,
  OperationType,
  readJsonSafe,
  reconnectFirestoreNetwork,
  registerVaultRecoveryHandler,
  registerWithEmailOrLogin,
  runFirestoreWithRetry,
  saveDeviceVaultPassphrase,
  setRememberedVaultMode,
  signInWithEmailOrLogin,
  signOutFirebase,
  testFirestoreConnection,
  type RememberedLoginAccount,
} from './lib/firebase.ts';
import { TRANSLATIONS } from './lib/i18n.ts';
import type {
  ActivityLog,
  AutomationSettings,
  BatchLoginJob,
  DashboardSection,
  EmaktabAccount,
  ExecutionRunState,
  GroqSettings,
  Language,
  SchedulerSettings,
  SessionSnapshot,
  UserVaultProfile,
} from './types/nexus.ts';
import { AuthAndVaultGate } from './components/AuthAndVaultGate.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { AccountsView } from './components/AccountsView.tsx';
import { LiveBrowserWindow } from './components/LiveBrowserWindow.tsx';
import { AiAssistantView, ExecutionCenterWindow } from './components/AiAssistantAndExecution.tsx';
import { ActivityHistoryView } from './components/ActivityHistoryView.tsx';
import { ApiSettingsView, SecuritySettingsView } from './components/SettingsViews.tsx';

// ============================================================================
// Error Boundary
// ============================================================================
class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F7FB] text-slate-900 flex items-center justify-center p-6">
          <div className="max-w-md w-full p-6 rounded-2xl bg-white border border-rose-200 shadow-lg space-y-4">
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Application Recovery Required
            </h1>
            <p className="text-xs text-rose-700 font-mono break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white cursor-pointer"
            >
              Reload Control Center
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function formatFirestoreDate(val: unknown): string {
  if (!val) return '';
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return '';
}

function extractReadableError(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  const raw = err.message.trim();
  if (raw.startsWith('{') && raw.includes('"error"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Fall through to raw message
    }
  }
  return raw;
}

function NexusWorkspace() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<UserVaultProfile | null>(null);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [hasGroqKeyInSession, setHasGroqKeyInSession] = useState(false);
  const [hasBuiltInAi, setHasBuiltInAi] = useState(true);
  const [gateError, setGateError] = useState<string | null>(null);
  const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null);
  const [retryingWorkspace, setRetryingWorkspace] = useState(false);
  const [rememberedLogin, setRememberedLogin] = useState<RememberedLoginAccount | null>(() =>
    getRememberedLoginAccount(),
  );

  const [language, setLanguage] = useState<Language>(() => {
    if (typeof window !== 'undefined') {
      const stored = window.localStorage.getItem('nexus_ui_language');
      if (stored === 'uz' || stored === 'en' || stored === 'ru') {
        return stored;
      }
    }
    return 'uz';
  });
  const [section, setSection] = useState<DashboardSection>('overview');
  const [splitDockOpen, setSplitDockOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [accounts, setAccounts] = useState<EmaktabAccount[]>([]);
  const [groqSettings, setGroqSettings] = useState<GroqSettings | null>(null);
  const [schedulerSettings, setSchedulerSettings] = useState<SchedulerSettings>({
    ownerId: '',
    enabled: false,
    dailyTime: '08:00',
    timezone: 'Asia/Tashkent',
    visitFeedAfterLogin: true,
    keepContextsOpen: false,
    lastRunDate: '',
    lastRunSummary: '',
  });
  const [automationSettings, setAutomationSettings] = useState<AutomationSettings>({
    ownerId: '',
    autoSolveCaptcha: true,
    captchaMaxAttempts: 3,
    autoRefreshCaptchaOnRetry: true,
    autoBrowseGradesAfterLogin: true,
    speedMultiplier: 3,
  });
  const [sessions, setSessions] = useState<Record<string, SessionSnapshot>>({});
  const [batchJob, setBatchJob] = useState<BatchLoginJob | null>(null);
  const [autoFollowBatch, setAutoFollowBatch] = useState(true);
  const [runs, setRuns] = useState<ExecutionRunState[]>([]);
  const [activities, setActivities] = useState<ActivityLog[]>([]);

  const [selectedBrowserAccountId, setSelectedBrowserAccountId] = useState<string>('');
  const [selectedAiAccountId, setSelectedAiAccountId] = useState<string>('');
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [connectingAll, setConnectingAll] = useState(false);
  const [serverConfigSyncTick, setServerConfigSyncTick] = useState(0);
  const [toast, setToast] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(
    null,
  );

  const persistedRunsRef = useRef<Set<string>>(new Set());
  const persistedBatchesRef = useRef<Set<string>>(new Set());
  const redirectedBatchIdsRef = useRef<Set<string>>(new Set());
  const schedulerSettingsRef = useRef<SchedulerSettings>(schedulerSettings);
  schedulerSettingsRef.current = schedulerSettings;
  const autoFollowRef = useRef(true);
  autoFollowRef.current = autoFollowBatch;
  const sectionRef = useRef<DashboardSection>(section);
  sectionRef.current = section;
  const volatilePassphraseRef = useRef<string | null>(null);
  const volatileLoginPasswordRef = useRef<string | null>(null);
  const lastSseAtRef = useRef<number>(0);
  const languageRef = useRef<Language>(language);
  languageRef.current = language;
  const t = TRANSLATIONS[language];

  const showToast = useCallback((type: 'info' | 'error' | 'success', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  }, []);

  // Test Firestore connectivity once on startup
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  const recordAudit = useCallback(
    async (
      uid: string,
      entry: {
        accountId?: string;
        accountLabel?: string;
        category: ActivityLog['category'];
        action: string;
        details: string;
        status: ActivityLog['status'];
      },
    ) => {
      const id = `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const accountId = (entry.accountId || '').slice(0, 128);
      const accountLabel = (entry.accountLabel || 'System').slice(0, 100);
      const action = (entry.action || 'Action').slice(0, 160);
      const details = (entry.details || '').slice(0, 1000);
      try {
        await setDoc(doc(db, 'users', uid, 'activities', id), {
          ownerId: uid,
          accountId,
          accountLabel,
          category: entry.category,
          action,
          details,
          status: entry.status,
          createdAt: serverTimestamp(),
        });
        setActivities((prev) => [
          {
            id,
            ownerId: uid,
            accountId,
            accountLabel,
            category: entry.category,
            action,
            details,
            status: entry.status,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      } catch (err) {
        console.warn('Non-fatal audit log write failed:', err);
      }
    },
    [],
  );

  const loadUserWorkspaceData = useCallback(async (uid: string) => {
    setWorkspaceLoadError(null);

    const wrapRead = async <T,>(
      op: () => Promise<T>,
      operationType: OperationType,
      path: string,
    ): Promise<T> => {
      try {
        return await runFirestoreWithRetry(op, 1);
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          throw new Error(`__OFFLINE__:${getFirestoreOfflineMessage(languageRef.current)}`);
        }
        handleFirestoreError(err, operationType, path);
      }
    };

    const wrapOptionalRead = async <T,>(op: () => Promise<T>): Promise<T | null> => {
      try {
        return await runFirestoreWithRetry(op, 1);
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          throw new Error(`__OFFLINE__:${getFirestoreOfflineMessage(languageRef.current)}`);
        }
        console.warn('Non-critical workspace read failed:', err);
        return null;
      }
    };

    const userRef = doc(db, 'users', uid);
    const qAcc = query(
      collection(db, 'users', uid, 'accounts'),
      where('ownerId', '==', uid),
      limit(120),
    );
    const groqRef = doc(db, 'users', uid, 'settings', 'groq');
    const schedRef = doc(db, 'users', uid, 'settings', 'scheduler');
    const autoRef = doc(db, 'users', uid, 'settings', 'automation');
    const qAct = query(
      collection(db, 'users', uid, 'activities'),
      where('ownerId', '==', uid),
      limit(80),
    );
    const qRuns = query(
      collection(db, 'users', uid, 'executions'),
      where('ownerId', '==', uid),
      limit(40),
    );

    let snap;
    let accSnap;
    let groqSnap;
    let schedSnap;
    let autoSnap;
    let actSnap;
    let runSnap;
    let vaultStatusRes: Response | null = null;

    try {
      [snap, accSnap, groqSnap, schedSnap, autoSnap, actSnap, runSnap, vaultStatusRes] =
        await Promise.all([
          wrapRead(() => getDoc(userRef), OperationType.GET, `users/${uid}`),
          wrapRead(() => getDocs(qAcc), OperationType.LIST, `users/${uid}/accounts`),
          wrapOptionalRead(() => getDoc(groqRef)),
          wrapOptionalRead(() => getDoc(schedRef)),
          wrapOptionalRead(() => getDoc(autoRef)),
          wrapOptionalRead(() => getDocs(qAct)),
          wrapOptionalRead(() => getDocs(qRuns)),
          authFetch('/api/vault/status').catch(() => null),
        ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('__OFFLINE__:')) {
        setWorkspaceLoadError(msg.slice('__OFFLINE__:'.length));
        return;
      }
      throw err;
    }

    // 1. Profile
    let userProfile: UserVaultProfile | null = null;
    if (snap.exists()) {
      const d = snap.data();
      userProfile = {
        uid: d.uid,
        email: d.email,
        vaultSalt: d.vaultSalt,
        vaultVerifier: d.vaultVerifier,
        sessionTimeoutMinutes: d.sessionTimeoutMinutes || 1440,
        preferredLanguage: (d.preferredLanguage as Language) || 'uz',
      };
      setProfile(userProfile);
      if (!window.localStorage.getItem('nexus_ui_language')) {
        setLanguage(userProfile.preferredLanguage);
        window.localStorage.setItem('nexus_ui_language', userProfile.preferredLanguage);
      }
    } else {
      setProfile(null);
    }

    // 2. Accounts
    const accList: EmaktabAccount[] = accSnap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        ownerId: d.ownerId,
        label: d.label,
        username: d.username,
        encryptedPassword: d.encryptedPassword,
        encryptionIv: d.encryptionIv,
        encryptionTag: d.encryptionTag,
        rememberAccount: Boolean(d.rememberAccount),
        lastStatus: d.lastStatus || 'disconnected',
        lastUrl: d.lastUrl || '',
        lastLoginAt: d.lastLoginAt || '',
        portalLastActivityAt: d.portalLastActivityAt || '',
        portalLastDevice: d.portalLastDevice || '',
        portalDeviceType: d.portalDeviceType || '',
        portalLoginSource: d.portalLoginSource || '',
      };
    });
    setAccounts(accList);
    if (accList.length > 0) {
      setSelectedBrowserAccountId((prev) => prev || accList[0].id);
      setSelectedAiAccountId((prev) => prev || accList[0].id);
    }

    // 3. Groq settings
    let fetchedGroq: GroqSettings | null = null;
    if (groqSnap?.exists()) {
      const d = groqSnap.data();
      fetchedGroq = {
        ownerId: d.ownerId,
        encryptedApiKey: d.encryptedApiKey,
        keyIv: d.keyIv,
        keyTag: d.keyTag,
        keyHint: d.keyHint,
        selectedModel: d.selectedModel || 'llama-3.3-70b-versatile',
        lastTestStatus: d.lastTestStatus || 'untested',
        lastTestedAt: d.lastTestedAt || '',
      };
    }
    setGroqSettings(fetchedGroq);

    // 3b. Daily Auto-Login Scheduler settings
    if (schedSnap?.exists()) {
      const d = schedSnap.data();
      setSchedulerSettings({
        ownerId: uid,
        enabled: Boolean(d.enabled),
        dailyTime: typeof d.dailyTime === 'string' && d.dailyTime ? d.dailyTime : '08:00',
        timezone: typeof d.timezone === 'string' && d.timezone ? d.timezone : 'Asia/Tashkent',
        visitFeedAfterLogin: d.visitFeedAfterLogin ?? true,
        keepContextsOpen: d.keepContextsOpen ?? false,
        lastRunDate: typeof d.lastRunDate === 'string' ? d.lastRunDate : '',
        lastRunSummary: typeof d.lastRunSummary === 'string' ? d.lastRunSummary : '',
      });
    } else {
      setSchedulerSettings({
        ownerId: uid,
        enabled: false,
        dailyTime: '08:00',
        timezone: 'Asia/Tashkent',
        visitFeedAfterLogin: true,
        keepContextsOpen: false,
        lastRunDate: '',
        lastRunSummary: '',
      });
    }

    // 3c. Pro Automation, Speed Engine & Auto-CAPTCHA settings
    if (autoSnap?.exists()) {
      const d = autoSnap.data();
      setAutomationSettings({
        ownerId: uid,
        autoSolveCaptcha: typeof d.autoSolveCaptcha === 'boolean' ? d.autoSolveCaptcha : true,
        captchaMaxAttempts:
          typeof d.captchaMaxAttempts === 'number'
            ? Math.max(1, Math.min(5, Math.round(d.captchaMaxAttempts)))
            : 3,
        autoRefreshCaptchaOnRetry:
          typeof d.autoRefreshCaptchaOnRetry === 'boolean' ? d.autoRefreshCaptchaOnRetry : true,
        autoBrowseGradesAfterLogin:
          typeof d.autoBrowseGradesAfterLogin === 'boolean' ? d.autoBrowseGradesAfterLogin : true,
        speedMultiplier:
          typeof d.speedMultiplier === 'number'
            ? Math.max(1, Math.min(5, Math.round(d.speedMultiplier)))
            : 3,
      });
    } else {
      setAutomationSettings({
        ownerId: uid,
        autoSolveCaptcha: true,
        captchaMaxAttempts: 3,
        autoRefreshCaptchaOnRetry: true,
        autoBrowseGradesAfterLogin: true,
        speedMultiplier: 3,
      });
    }

    // 4. Activity History (sorted newest-first client-side to avoid composite index dependency)
    const loadedActivities: ActivityLog[] = (actSnap?.docs || [])
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: d.ownerId,
          accountId: d.accountId || '',
          accountLabel: d.accountLabel || 'System',
          category: d.category,
          action: d.action,
          details: d.details,
          status: d.status,
          createdAt: formatFirestoreDate(d.createdAt) || new Date().toISOString(),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 60);
    setActivities(loadedActivities);

    // 5. Execution Runs (sorted newest-first client-side to avoid composite index dependency)
    const loadedRuns: ExecutionRunState[] = (runSnap?.docs || [])
      .map((docSnap) => {
        const d = docSnap.data();
        persistedRunsRef.current.add(docSnap.id);
        return {
          id: docSnap.id,
          accountId: d.accountId,
          accountLabel: d.accountLabel,
          prompt: d.prompt,
          model: d.model,
          language: d.language || 'en',
          summary: '',
          report: '',
          status: d.status,
          requiresConfirmation: false,
          steps: d.steps || [],
          logs: d.logs || [],
          durationMs: d.durationMs || 0,
          createdAt: formatFirestoreDate(d.createdAt) || new Date().toISOString(),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 25);
    setRuns(loadedRuns);
    if (loadedRuns.length > 0) {
      setSelectedRunId((prev) => prev || loadedRuns[0].id);
    }

    // 6. Check server encryption session status & initialize transparently (no Vault/Ombor prompt)
    let currentlyUnlocked = false;
    if (vaultStatusRes && vaultStatusRes.ok) {
      try {
        const statusJson = (await vaultStatusRes.json()) as {
          unlocked: boolean;
          hasGroqKeyInSession: boolean;
          hasBuiltInAi?: boolean;
        };
        currentlyUnlocked = statusJson.unlocked;
        setVaultUnlocked(statusJson.unlocked);
        setHasGroqKeyInSession(statusJson.hasGroqKeyInSession);
        setHasBuiltInAi(statusJson.hasBuiltInAi ?? true);
      } catch {
        setVaultUnlocked(false);
      }
    } else {
      setVaultUnlocked(false);
    }

    const loginPass = volatileLoginPasswordRef.current;
    volatileLoginPasswordRef.current = null;

    if (!currentlyUnlocked) {
      let unlockedOk = false;
      const defaultTimeout = userProfile?.sessionTimeoutMinutes || 1440;

      if (userProfile) {
        const rawCandidates: string[] = [];
        const savedDevicePass = getDeviceVaultPassphrase(uid);
        if (savedDevicePass) rawCandidates.push(savedDevicePass);
        if (loginPass) {
          rawCandidates.push(await deriveQuickVaultSecret(uid, loginPass));
          if (loginPass.length >= 8) rawCandidates.push(loginPass);
        }
        rawCandidates.push(await deriveQuickVaultSecret(uid));
        if (getRememberedVaultMode(uid) === 'auto') {
          rawCandidates.push(await deriveQuickVaultSecret(uid));
        }

        const candidates = Array.from(new Set(rawCandidates));
        for (const candidate of candidates) {
          try {
            const unlockRes = await authFetch('/api/vault/unlock', {
              method: 'POST',
              body: JSON.stringify({
                passphrase: candidate,
                vaultSalt: userProfile.vaultSalt,
                vaultVerifier: userProfile.vaultVerifier,
                timeoutMinutes: defaultTimeout,
                encryptedGroq: fetchedGroq
                  ? {
                      encryptedApiKey: fetchedGroq.encryptedApiKey,
                      keyIv: fetchedGroq.keyIv,
                      keyTag: fetchedGroq.keyTag,
                    }
                  : null,
              }),
            });
            const unlockData = await readJsonSafe<{
              unlocked?: boolean;
              hasGroqKeyInSession?: boolean;
              hasBuiltInAi?: boolean;
            }>(unlockRes);
            if (unlockRes.ok && unlockData.unlocked === true) {
              volatilePassphraseRef.current = candidate;
              saveDeviceVaultPassphrase(uid, candidate);
              setVaultUnlocked(true);
              setHasGroqKeyInSession(Boolean(unlockData.hasGroqKeyInSession));
              setHasBuiltInAi(unlockData.hasBuiltInAi ?? true);
              unlockedOk = true;
              break;
            }
          } catch {
            // Try next candidate
          }
        }
      }

      // First login OR returning user without cached manual passphrase:
      // seamlessly provision deterministic AES-256 session key under the hood.
      if (!unlockedOk) {
        const hadLegacyProfile = Boolean(userProfile);
        const autoSecret = await deriveQuickVaultSecret(uid);
        const setupRes = await authFetch('/api/vault/setup', {
          method: 'POST',
          body: JSON.stringify({ passphrase: autoSecret, timeoutMinutes: defaultTimeout }),
        });
        const setupData = await readJsonSafe<{
          salt?: string;
          verifier?: string;
          hasBuiltInAi?: boolean;
          error?: string;
        }>(setupRes);
        if (!setupRes.ok || !setupData.salt || !setupData.verifier) {
          throw new Error(setupData.error || 'Failed to initialize secure workspace.');
        }

        const autoProfile: UserVaultProfile = {
          uid,
          email: userProfile?.email || auth.currentUser?.email || 'user@emaktabnexus.uz',
          vaultSalt: setupData.salt,
          vaultVerifier: setupData.verifier,
          sessionTimeoutMinutes: defaultTimeout,
          preferredLanguage: userProfile?.preferredLanguage || languageRef.current,
        };

        if (hadLegacyProfile) {
          await updateDoc(doc(db, 'users', uid), {
            vaultSalt: setupData.salt,
            vaultVerifier: setupData.verifier,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'users', uid), {
            ...autoProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        // If migrating a legacy profile whose manual passphrase wasn't available, reset unreadable ciphertexts
        if (hadLegacyProfile) {
          const legacyAccounts = accList.filter(
            (a) => a.rememberAccount || a.encryptedPassword !== 'ephemeral',
          );
          if (legacyAccounts.length > 0) {
            await Promise.all(
              legacyAccounts.map((acc) =>
                updateDoc(doc(db, 'users', uid, 'accounts', acc.id), {
                  label: acc.label,
                  username: acc.username,
                  encryptedPassword: 'ephemeral',
                  encryptionIv: 'ephemeral_iv',
                  encryptionTag: 'ephemeral_tag',
                  rememberAccount: false,
                  updatedAt: serverTimestamp(),
                }).catch(() => {}),
              ),
            );
            setAccounts((prev) =>
              prev.map((acc) => ({
                ...acc,
                encryptedPassword: 'ephemeral',
                encryptionIv: 'ephemeral_iv',
                encryptionTag: 'ephemeral_tag',
                rememberAccount: false,
              })),
            );
          }
          if (fetchedGroq) {
            await deleteDoc(doc(db, 'users', uid, 'settings', 'groq')).catch(() => {});
            setGroqSettings(null);
            setHasGroqKeyInSession(false);
          }
        }

        volatilePassphraseRef.current = autoSecret;
        saveDeviceVaultPassphrase(uid, autoSecret);
        setRememberedVaultMode(uid, 'auto');
        setProfile(autoProfile);
        setVaultUnlocked(true);
        setHasBuiltInAi(setupData.hasBuiltInAi ?? true);
      }
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setGateError(null);
      setWorkspaceLoadError(null);
      try {
        if (user) {
          setRememberedLogin(getRememberedLoginAccount());
          await loadUserWorkspaceData(user.uid);
        } else {
          volatilePassphraseRef.current = null;
          volatileLoginPasswordRef.current = null;
          setProfile(null);
          setVaultUnlocked(false);
          setHasGroqKeyInSession(false);
          setAccounts([]);
          setSessions({});
          setBatchJob(null);
          setRuns([]);
          setActivities([]);
        }
      } catch (err) {
        setWorkspaceLoadError(
          extractReadableError(err, getFirestoreOfflineMessage(languageRef.current)),
        );
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, [loadUserWorkspaceData]);

  const handleRetryWorkspaceLoad = useCallback(async () => {
    if (!firebaseUser) return;
    setRetryingWorkspace(true);
    try {
      await reconnectFirestoreNetwork();
      await loadUserWorkspaceData(firebaseUser.uid);
    } catch (err) {
      setWorkspaceLoadError(
        extractReadableError(err, getFirestoreOfflineMessage(languageRef.current)),
      );
    } finally {
      setRetryingWorkspace(false);
    }
  }, [firebaseUser, loadUserWorkspaceData]);

  const recoverVaultSilently = useCallback(async () => {
    if (!firebaseUser) return false;
    const pass =
      volatilePassphraseRef.current ||
      getDeviceVaultPassphrase(firebaseUser.uid) ||
      (await deriveQuickVaultSecret(firebaseUser.uid));
    if (!profile) return false;
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/vault/unlock', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          passphrase: pass,
          vaultSalt: profile.vaultSalt,
          vaultVerifier: profile.vaultVerifier,
          timeoutMinutes: profile.sessionTimeoutMinutes || 1440,
          encryptedGroq: groqSettings
            ? {
                encryptedApiKey: groqSettings.encryptedApiKey,
                keyIv: groqSettings.keyIv,
                keyTag: groqSettings.keyTag,
              }
            : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        unlocked?: boolean;
        hasGroqKeyInSession?: boolean;
      };
      if (!res.ok || data.unlocked === false) return false;
      volatilePassphraseRef.current = pass;
      setVaultUnlocked(true);
      setHasGroqKeyInSession(Boolean(data.hasGroqKeyInSession));
      setServerConfigSyncTick((n) => n + 1);
      return true;
    } catch {
      return false;
    }
  }, [firebaseUser, profile, groqSettings]);

  // Recover in-memory server encryption session transparently if the server restarts
  useEffect(() => {
    if (!firebaseUser || !profile || !vaultUnlocked) {
      registerVaultRecoveryHandler(null);
      return;
    }

    registerVaultRecoveryHandler(recoverVaultSilently);

    return () => {
      registerVaultRecoveryHandler(null);
    };
  }, [firebaseUser, profile, vaultUnlocked, recoverVaultSilently]);

  // Try seamless recovery instead of showing any Ombor lock screen
  useEffect(() => {
    const handleForcedVaultLock = () => {
      void recoverVaultSilently();
    };
    window.addEventListener('nexus:vault-locked', handleForcedVaultLock);
    return () => window.removeEventListener('nexus:vault-locked', handleForcedVaultLock);
  }, [recoverVaultSilently]);

  // Arm / sync server-side Daily Auto-Login Scheduler
  useEffect(() => {
    if (!firebaseUser || !vaultUnlocked) return;
    const remembered = accounts.filter(
      (a) => a.rememberAccount && a.encryptedPassword !== 'ephemeral',
    );
    void authFetch('/api/scheduler/arm', {
      method: 'POST',
      body: JSON.stringify({
        enabled: schedulerSettings.enabled,
        dailyTime: schedulerSettings.dailyTime,
        timezone: schedulerSettings.timezone,
        visitFeedAfterLogin: schedulerSettings.visitFeedAfterLogin,
        keepContextsOpen: schedulerSettings.keepContextsOpen,
        lastRunDate: schedulerSettings.lastRunDate,
        accounts: remembered.map((a) => ({
          id: a.id,
          label: a.label,
          username: a.username,
          encryptedPassword: a.encryptedPassword,
          encryptionIv: a.encryptionIv,
          encryptionTag: a.encryptionTag,
        })),
      }),
    }).catch(() => {});
  }, [firebaseUser, vaultUnlocked, schedulerSettings, accounts, serverConfigSyncTick]);

  // Sync Pro Automation, Speed Multiplier & Auto-CAPTCHA settings to server memory whenever unlocked or changed
  useEffect(() => {
    if (!firebaseUser || !vaultUnlocked) return;
    void authFetch('/api/automation/settings', {
      method: 'POST',
      body: JSON.stringify({
        autoSolveCaptcha: automationSettings.autoSolveCaptcha,
        captchaMaxAttempts: automationSettings.captchaMaxAttempts,
        autoRefreshCaptchaOnRetry: automationSettings.autoRefreshCaptchaOnRetry,
        autoBrowseGradesAfterLogin: automationSettings.autoBrowseGradesAfterLogin,
        speedMultiplier: automationSettings.speedMultiplier,
      }),
    }).catch(() => {});
  }, [firebaseUser, vaultUnlocked, automationSettings, serverConfigSyncTick]);

  // Resilient Real-time SSE stream via fetch ReadableStream with automatic reconnect
  useEffect(() => {
    if (!firebaseUser || !vaultUnlocked) return;

    let active = true;
    let controller = new AbortController();
    let reconnectTimer: number | null = null;
    let retryDelayMs = 1000;
    let forceTokenRefresh = false;

    const scheduleReconnect = (delayMs: number) => {
      if (!active) return;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        if (active) void connectStream();
      }, delayMs);
    };

    const connectStream = async () => {
      if (!active) return;
      controller = new AbortController();
      let cleanStreamEnd = false;

      try {
        const token = await firebaseUser.getIdToken(forceTokenRefresh);
        forceTokenRefresh = false;
        const response = await fetch('/api/sessions/stream', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok || !response.body) {
          if (response.status === 401) {
            forceTokenRefresh = true;
          }
          retryDelayMs = Math.min(3500, retryDelayMs === 1000 ? 2000 : 3500);
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active) {
          const { value, done } = await reader.read();
          if (done) {
            cleanStreamEnd = true;
            break;
          }

          lastSseAtRef.current = Date.now();
          retryDelayMs = 1000;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';

          for (const block of blocks) {
            if (!block.trim() || block.startsWith(':')) continue;
            let eventName = 'message';
            let dataStr = '';
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;

            try {
              const payload = JSON.parse(dataStr);
              if (eventName === 'init') {
                if (payload.vaultUnlocked === false) {
                  void recoverVaultSilently();
                }
                const map: Record<string, SessionSnapshot> = {};
                for (const s of payload.sessions || []) {
                  map[s.accountId] = s;
                }
                setSessions(map);
                if (payload.batchJob) {
                  const initJob = payload.batchJob as BatchLoginJob;
                  if (initJob.status === 'completed' || initJob.status === 'stopped') {
                    redirectedBatchIdsRef.current.add(initJob.jobId);
                  }
                  setBatchJob(initJob);
                }
                if (Array.isArray(payload.runs) && payload.runs.length > 0) {
                  setRuns((prev) => {
                    const byId = new Map(prev.map((r) => [r.id, r]));
                    for (const r of payload.runs) byId.set(r.id, r);
                    return Array.from(byId.values()).sort(
                      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
                    );
                  });
                }
              } else if (eventName === 'session:update') {
                const snap = payload as SessionSnapshot;
                setSessions((prev) => ({ ...prev, [snap.accountId]: snap }));
              } else if (eventName === 'batch:update') {
                const job = payload as BatchLoginJob;
                setBatchJob(job);
                if (autoFollowRef.current && job.activeAccountId) {
                  setSelectedBrowserAccountId(job.activeAccountId);
                }
                if (
                  firebaseUser &&
                  (job.status === 'completed' || job.status === 'stopped') &&
                  !persistedBatchesRef.current.has(job.jobId)
                ) {
                  persistedBatchesRef.current.add(job.jobId);
                  const nowIso = new Date().toISOString();
                  const todayStr = nowIso.slice(0, 10);
                  const summary = `${job.succeeded}/${job.total} ${t.statuses.connected}`;

                  // Sync per-account status cleanly without overwriting credentials
                  setAccounts((prev) =>
                    prev.map((acc) => {
                      const item = job.items.find((it) => it.accountId === acc.id);
                      if (!item || item.status === 'queued' || item.status === 'skipped') return acc;
                      const mappedStatus =
                        item.status === 'connected'
                          ? 'connected'
                          : item.status === 'requires_action'
                            ? 'requires_action'
                            : 'error';
                      return {
                        ...acc,
                        lastStatus: mappedStatus,
                        lastUrl: item.currentUrl || acc.lastUrl,
                        lastLoginAt:
                          item.status === 'connected'
                            ? item.lastLoginAt || nowIso
                            : acc.lastLoginAt,
                        portalLastActivityAt:
                          item.portalLastActivityAt || acc.portalLastActivityAt || '',
                        portalLastDevice: item.portalLastDevice || acc.portalLastDevice || '',
                        portalDeviceType:
                          item.portalDeviceType && item.portalDeviceType !== 'unknown'
                            ? item.portalDeviceType
                            : acc.portalDeviceType || '',
                        portalLoginSource: item.portalLoginSource || acc.portalLoginSource || '',
                      };
                    }),
                  );

                  for (const item of job.items) {
                    if (item.status === 'queued' || item.status === 'skipped') continue;
                    const mappedStatus =
                      item.status === 'connected'
                        ? 'connected'
                        : item.status === 'requires_action'
                          ? 'requires_action'
                          : 'error';
                    void updateDoc(doc(db, 'users', firebaseUser.uid, 'accounts', item.accountId), {
                      lastStatus: mappedStatus,
                      lastUrl: (item.currentUrl || 'https://emaktab.uz/').slice(0, 500),
                      ...(item.status === 'connected'
                        ? { lastLoginAt: item.lastLoginAt || nowIso }
                        : {}),
                      ...(item.portalLastActivityAt
                        ? { portalLastActivityAt: item.portalLastActivityAt.slice(0, 120) }
                        : {}),
                      ...(item.portalLastDevice
                        ? { portalLastDevice: item.portalLastDevice.slice(0, 160) }
                        : {}),
                      ...(item.portalDeviceType
                        ? { portalDeviceType: item.portalDeviceType }
                        : {}),
                      ...(item.portalLoginSource
                        ? { portalLoginSource: item.portalLoginSource.slice(0, 120) }
                        : {}),
                      updatedAt: serverTimestamp(),
                    }).catch(() => {});
                  }

                  const nextSchedulerState: SchedulerSettings = {
                    ...schedulerSettingsRef.current,
                    ownerId: firebaseUser.uid,
                    lastRunDate: todayStr.slice(0, 16),
                    lastRunSummary: summary.slice(0, 500),
                  };
                  setSchedulerSettings(nextSchedulerState);
                  void setDoc(doc(db, 'users', firebaseUser.uid, 'settings', 'scheduler'), {
                    ...nextSchedulerState,
                    updatedAt: serverTimestamp(),
                  }).catch(() => {});

                  void recordAudit(firebaseUser.uid, {
                    category: 'browser',
                    action:
                      job.trigger === 'daily_schedule'
                        ? 'Daily Auto-Login Completed'
                        : 'Batch Login Completed',
                    details: `${job.succeeded} connected, ${job.requiresAction} verification, ${job.failed} failed (${job.total} total).`,
                    status: job.failed > 0 ? 'warning' : 'success',
                  });
                }
              } else if (eventName === 'scheduler:triggered') {
                setSection('live_browser');
                showToast('info', `${t.scheduler.title}: ${payload.total}`);
              } else if (eventName === 'ai:update') {
                const run = payload as ExecutionRunState;
                setRuns((prev) => {
                  const exists = prev.some((r) => r.id === run.id);
                  if (!exists) return [run, ...prev];
                  return prev.map((r) => (r.id === run.id ? run : r));
                });
                setSelectedRunId((prev) => prev || run.id);

                // Persist terminal run state to Firestore
                if (
                  firebaseUser &&
                  (run.status === 'completed' || run.status === 'failed' || run.status === 'stopped')
                ) {
                  const runDocRef = doc(db, 'users', firebaseUser.uid, 'executions', run.id);
                  const cleanSteps = run.steps.slice(0, 50).map((s) => ({
                    id: s.id,
                    title: s.title,
                    action: s.action,
                    status: s.status,
                    output: s.output || '',
                    error: s.error || '',
                  }));
                  const cleanLogs = run.logs.slice(-100).map((l) => ({
                    id: l.id,
                    timestamp: l.timestamp,
                    level: l.level,
                    message: l.message,
                  }));
                  if (!persistedRunsRef.current.has(run.id)) {
                    persistedRunsRef.current.add(run.id);
                    const safeLabel = (run.accountLabel || 'Account').trim().slice(0, 100) || 'Account';
                    const safePrompt = (run.prompt || 'Command').trim().slice(0, 2000) || 'Command';
                    const safeModel =
                      run.model && run.model.trim().length >= 2
                        ? run.model.trim().slice(0, 128)
                        : 'gemini-3.5-flash-lite';
                    const safeDuration = Math.max(
                      0,
                      Math.min(86400000, Math.round(Number(run.durationMs) || 0)),
                    );
                    void setDoc(runDocRef, {
                      ownerId: firebaseUser.uid,
                      accountId: run.accountId,
                      accountLabel: safeLabel,
                      prompt: safePrompt,
                      model: safeModel,
                      status: run.status,
                      steps: cleanSteps,
                      logs: cleanLogs,
                      durationMs: safeDuration,
                      createdAt: serverTimestamp(),
                      updatedAt: serverTimestamp(),
                    }).catch(() => {});
                  }
                }
              } else if (eventName === 'vault:locked') {
                void recoverVaultSilently();
              }
            } catch {
              // Ignore malformed SSE chunk
            }
          }
        }
      } catch {
        // Reconnect scheduled in finally
      } finally {
        if (active) {
          const delay = cleanStreamEnd ? 1000 : retryDelayMs;
          retryDelayMs = Math.min(3500, retryDelayMs === 1000 ? 2000 : 3500);
          scheduleReconnect(delay);
        }
      }
    };

    void connectStream();

    return () => {
      active = false;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      controller.abort();
    };
  }, [firebaseUser, vaultUnlocked, showToast, recordAudit, recoverVaultSilently, t.scheduler.title, t.statuses.connected]);

  // Fallback snapshot sync while live browser or batch run is active and SSE goes quiet
  const hasActiveBrowserOrBatch = Boolean(
    firebaseUser &&
      vaultUnlocked &&
      (section === 'live_browser' || splitDockOpen) &&
      (Object.values(sessions).some((s) => s.status !== 'disconnected') ||
        batchJob?.status === 'running' ||
        batchJob?.status === 'paused'),
  );

  useEffect(() => {
    if (!hasActiveBrowserOrBatch) return;
    let cancelled = false;

    const syncSnapshots = async () => {
      if (Date.now() - lastSseAtRef.current < 2400) return;
      try {
        const res = await authFetch('/api/sessions');
        if (!res.ok || cancelled) return;
        const data = await readJsonSafe<{ sessions?: SessionSnapshot[] }>(res);
        if (!cancelled && Array.isArray(data.sessions) && data.sessions.length > 0) {
          setSessions((prev) => {
            const next = { ...prev };
            for (const s of data.sessions!) {
              next[s.accountId] = s;
            }
            return next;
          });
        }
        if (!cancelled && (batchJob?.status === 'running' || batchJob?.status === 'paused')) {
          const batchRes = await authFetch('/api/batch/status').catch(() => null);
          if (batchRes && batchRes.ok && !cancelled) {
            const batchData = await readJsonSafe<{ job?: BatchLoginJob | null }>(batchRes);
            if (batchData.job) {
              setBatchJob(batchData.job);
            }
          }
        }
      } catch {
        // Ignore transient polling error
      }
    };

    const timer = setInterval(() => {
      void syncSnapshots();
    }, 1800);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [hasActiveBrowserOrBatch, batchJob?.status]);

  // Return to Overview (Home) automatically after a batch login job finishes cleanly
  const batchJobId = batchJob?.jobId;
  const batchStatus = batchJob?.status;
  const batchRequiresAction = batchJob?.requiresAction ?? 0;
  const batchFailed = batchJob?.failed ?? 0;
  const batchSucceeded = batchJob?.succeeded ?? 0;
  const batchTotal = batchJob?.total ?? 0;

  useEffect(() => {
    if (!batchJobId || batchStatus !== 'completed') return;
    if (batchRequiresAction > 0 || batchFailed > 0) return;
    if (redirectedBatchIdsRef.current.has(batchJobId)) return;

    const timer = window.setTimeout(() => {
      redirectedBatchIdsRef.current.add(batchJobId);
      if (sectionRef.current === 'live_browser') {
        setSection('overview');
        showToast(
          'success',
          t.scheduler.batchCompletedHomeToast
            .replace('{succeeded}', String(batchSucceeded))
            .replace('{total}', String(batchTotal)),
        );
      }
    }, 1500);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    batchJobId,
    batchStatus,
    batchRequiresAction,
    batchFailed,
    batchSucceeded,
    batchTotal,
    showToast,
    t.scheduler.batchCompletedHomeToast,
  ]);

  // ============================================================================
  // Auth Handlers (Login/Password Only)
  // ============================================================================

  const handleEmailSignIn = async (loginOrEmail: string, password: string) => {
    setGateError(null);
    volatileLoginPasswordRef.current = password;
    try {
      await signInWithEmailOrLogin(loginOrEmail, password);
      setRememberedLogin(getRememberedLoginAccount());
    } catch (err) {
      volatileLoginPasswordRef.current = null;
      throw createFormattedAuthError(err, language);
    }
  };

  const handleEmailRegister = async (
    loginOrEmail: string,
    password: string,
    displayName?: string,
  ) => {
    setGateError(null);
    volatileLoginPasswordRef.current = password;
    try {
      await registerWithEmailOrLogin(loginOrEmail, password, displayName);
      setRememberedLogin(getRememberedLoginAccount());
    } catch (err) {
      volatileLoginPasswordRef.current = null;
      throw createFormattedAuthError(err, language);
    }
  };

  const handleLogout = async () => {
    volatilePassphraseRef.current = null;
    volatileLoginPasswordRef.current = null;
    if (firebaseUser) {
      clearDeviceVaultPassphrase(firebaseUser.uid);
    }
    await authFetch('/api/vault/lock', { method: 'POST' }).catch(() => {});
    await signOutFirebase();
  };

  const handleChangeLanguage = async (lang: Language) => {
    setLanguage(lang);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('nexus_ui_language', lang);
    }
    if (firebaseUser && profile) {
      setProfile({ ...profile, preferredLanguage: lang });
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          preferredLanguage: lang,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking UI preference sync
      }
    }
  };

  // ============================================================================
  // Account Vault CRUD & Playwright Sessions
  // ============================================================================
  const handleSaveAccount = async (input: {
    id?: string;
    label: string;
    username: string;
    password: string;
    rememberAccount: boolean;
  }) => {
    if (!firebaseUser) return;
    const safeLabel = input.label.trim().slice(0, 100);
    const safeUsername = input.username.trim().slice(0, 120);
    if (!safeLabel || !safeUsername) {
      throw new Error(t.accounts.labelUsernameRequired);
    }

    const accountId = input.id || `acc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const existing = input.id ? accounts.find((a) => a.id === input.id) : null;

    let encryptedPassword = existing?.encryptedPassword || 'ephemeral';
    let encryptionIv = existing?.encryptionIv || 'ephemeral_iv';
    let encryptionTag = existing?.encryptionTag || 'ephemeral_tag';

    if (!input.rememberAccount) {
      encryptedPassword = 'ephemeral';
      encryptionIv = 'ephemeral_iv';
      encryptionTag = 'ephemeral_tag';
    } else if (!input.password && (!existing || existing.encryptedPassword === 'ephemeral')) {
      throw new Error(t.accounts.passwordRequiredForRemembered);
    } else if (input.password) {
      const encRes = await authFetch('/api/vault/encrypt', {
        method: 'POST',
        body: JSON.stringify({ plaintext: input.password }),
      });
      const encData = await readJsonSafe<{
        ciphertext: string;
        iv: string;
        tag: string;
        error?: string;
      }>(encRes);
      if (!encRes.ok) throw new Error(encData.error || t.statuses.error);
      encryptedPassword = encData.ciphertext;
      encryptionIv = encData.iv;
      encryptionTag = encData.tag;
    }

    const docRef = doc(db, 'users', firebaseUser.uid, 'accounts', accountId);
    try {
      if (existing) {
        await updateDoc(docRef, {
          label: safeLabel,
          username: safeUsername,
          encryptedPassword,
          encryptionIv,
          encryptionTag,
          rememberAccount: input.rememberAccount,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          ownerId: firebaseUser.uid,
          label: safeLabel,
          username: safeUsername,
          encryptedPassword,
          encryptionIv,
          encryptionTag,
          rememberAccount: input.rememberAccount,
          lastStatus: 'disconnected',
          lastUrl: 'https://emaktab.uz/',
          lastLoginAt: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(
        err,
        existing ? OperationType.UPDATE : OperationType.CREATE,
        `users/${firebaseUser.uid}/accounts/${accountId}`,
      );
    }

    const updatedAccount: EmaktabAccount = {
      id: accountId,
      ownerId: firebaseUser.uid,
      label: safeLabel,
      username: safeUsername,
      encryptedPassword,
      encryptionIv,
      encryptionTag,
      rememberAccount: input.rememberAccount,
      lastStatus: existing?.lastStatus || 'disconnected',
      lastUrl: existing?.lastUrl || 'https://emaktab.uz/',
      lastLoginAt: existing?.lastLoginAt || '',
    };

    setAccounts((prev) =>
      existing
        ? prev.map((a) => (a.id === accountId ? updatedAccount : a))
        : [updatedAccount, ...prev],
    );
    setSelectedBrowserAccountId((prev) => prev || accountId);
    setSelectedAiAccountId((prev) => prev || accountId);

    await recordAudit(firebaseUser.uid, {
      accountId,
      accountLabel: safeLabel,
      category: 'vault',
      action: existing ? 'Account Updated' : 'Account Added',
      details: `${safeUsername} saved (${input.rememberAccount ? 'AES-256 encrypted' : 'session-only password'}).`,
      status: 'success',
    });
    showToast('success', `${safeLabel} · ${t.accounts.saveAccount}`);
  };

  const handleDeleteAccount = async (account: EmaktabAccount) => {
    if (!firebaseUser) return;
    await authFetch(`/api/sessions/${account.id}/stop`, { method: 'POST' }).catch(() => {});
    try {
      await deleteDoc(doc(db, 'users', firebaseUser.uid, 'accounts', account.id));
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
      return;
    }
    setAccounts((prev) => prev.filter((a) => a.id !== account.id));
    await recordAudit(firebaseUser.uid, {
      accountId: account.id,
      accountLabel: account.label,
      category: 'vault',
      action: 'Account Deleted',
      details: `Removed ${account.username} from encrypted vault.`,
      status: 'warning',
    });
  };

  const handleConnectAccount = async (
    account: EmaktabAccount,
    ephemeralPassword?: string,
    saveToVault = false,
  ) => {
    if (!firebaseUser) return;
    setSelectedBrowserAccountId(account.id);

    let activeEncrypted = account.encryptedPassword;
    let activeIv = account.encryptionIv;
    let activeTag = account.encryptionTag;
    let activeRemembered = account.rememberAccount;

    if (ephemeralPassword && saveToVault) {
      try {
        const encRes = await authFetch('/api/vault/encrypt', {
          method: 'POST',
          body: JSON.stringify({ plaintext: ephemeralPassword }),
        });
        const encData = await readJsonSafe<{
          ciphertext?: string;
          iv?: string;
          tag?: string;
        }>(encRes);
        if (encRes.ok && encData.ciphertext && encData.iv && encData.tag) {
          activeEncrypted = encData.ciphertext;
          activeIv = encData.iv;
          activeTag = encData.tag;
          activeRemembered = true;
          await updateDoc(doc(db, 'users', firebaseUser.uid, 'accounts', account.id), {
            label: account.label,
            username: account.username,
            encryptedPassword: activeEncrypted,
            encryptionIv: activeIv,
            encryptionTag: activeTag,
            rememberAccount: true,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          setAccounts((prev) =>
            prev.map((a) =>
              a.id === account.id
                ? {
                    ...a,
                    encryptedPassword: activeEncrypted,
                    encryptionIv: activeIv,
                    encryptionTag: activeTag,
                    rememberAccount: true,
                  }
                : a,
            ),
          );
        }
      } catch {
        // Proceed with ephemeral session even if saving to vault failed
      }
    }

    let data: { session?: SessionSnapshot; error?: string };
    try {
      const res = await authFetch(`/api/sessions/${account.id}/connect`, {
        method: 'POST',
        body: JSON.stringify({
          accountLabel: account.label,
          username: account.username,
          encryptedPassword: activeEncrypted,
          encryptionIv: activeIv,
          encryptionTag: activeTag,
          ephemeralPassword,
          visitFeedAfterLogin:
            schedulerSettings.visitFeedAfterLogin && automationSettings.autoBrowseGradesAfterLogin,
          autoSolveCaptcha: automationSettings.autoSolveCaptcha,
          captchaMaxAttempts: automationSettings.captchaMaxAttempts,
          autoRefreshCaptchaOnRetry: automationSettings.autoRefreshCaptchaOnRetry,
          speedMultiplier: automationSettings.speedMultiplier,
        }),
      });
      data = await readJsonSafe<{ session?: SessionSnapshot; error?: string }>(res);
      if (!res.ok || !data.session) {
        const errMsg = data.error || t.statuses.error;
        showToast('error', errMsg);
        await recordAudit(firebaseUser.uid, {
          accountId: account.id,
          accountLabel: account.label,
          category: 'browser',
          action: 'Connection Failed',
          details: errMsg,
          status: 'error',
        });
        return;
      }
    } catch (err) {
      const errMsg = extractReadableError(err, t.statuses.error);
      showToast('error', errMsg);
      return;
    }

    const snap = data.session as SessionSnapshot;
    setSessions((prev) => ({ ...prev, [account.id]: snap }));
    setAccounts((prev) =>
      prev.map((a) =>
        a.id === account.id
          ? {
              ...a,
              encryptedPassword: activeEncrypted,
              encryptionIv: activeIv,
              encryptionTag: activeTag,
              rememberAccount: activeRemembered,
              lastStatus: snap.status,
              lastUrl: (snap.currentUrl || a.lastUrl).slice(0, 500),
              lastLoginAt: snap.lastLoginAt || a.lastLoginAt,
              portalLastActivityAt: snap.portalLastActivityAt || a.portalLastActivityAt || '',
              portalLastDevice: snap.portalLastDevice || a.portalLastDevice || '',
              portalDeviceType:
                snap.portalDeviceType && snap.portalDeviceType !== 'unknown'
                  ? snap.portalDeviceType
                  : a.portalDeviceType || '',
              portalLoginSource: snap.portalLoginSource || a.portalLoginSource || '',
            }
          : a,
      ),
    );

    // Sync status to Firestore
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid, 'accounts', account.id), {
        lastStatus: snap.status,
        lastUrl: (snap.currentUrl || 'https://emaktab.uz/').slice(0, 500),
        lastLoginAt: (snap.lastLoginAt || account.lastLoginAt || '').slice(0, 64),
        ...(snap.portalLastActivityAt
          ? { portalLastActivityAt: snap.portalLastActivityAt.slice(0, 120) }
          : {}),
        ...(snap.portalLastDevice
          ? { portalLastDevice: snap.portalLastDevice.slice(0, 160) }
          : {}),
        ...(snap.portalDeviceType ? { portalDeviceType: snap.portalDeviceType } : {}),
        ...(snap.portalLoginSource
          ? { portalLoginSource: snap.portalLoginSource.slice(0, 120) }
          : {}),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Best-effort status sync
    }

    await recordAudit(firebaseUser.uid, {
      accountId: account.id,
      accountLabel: account.label,
      category: 'browser',
      action:
        snap.status === 'connected'
          ? 'Session Connected'
          : snap.status === 'requires_action'
            ? 'Verification Required'
            : 'Connection Attempted',
      details: snap.currentOperation,
      status:
        snap.status === 'connected'
          ? 'success'
          : snap.status === 'requires_action'
            ? 'warning'
            : 'error',
    });

    if (snap.status === 'requires_action') {
      setSection('live_browser');
      showToast('info', snap.currentOperation);
    }
  };

  const handleDisconnectAccount = async (account: EmaktabAccount) => {
    if (!firebaseUser) return;
    await authFetch(`/api/sessions/${account.id}/stop`, { method: 'POST' }).catch(() => {});
    setAccounts((prev) =>
      prev.map((a) => (a.id === account.id ? { ...a, lastStatus: 'disconnected' } : a)),
    );
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid, 'accounts', account.id), {
        lastStatus: 'disconnected',
        lastUrl: (account.lastUrl || '').slice(0, 500),
        lastLoginAt: (account.lastLoginAt || '').slice(0, 64),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Best-effort status sync
    }
    await recordAudit(firebaseUser.uid, {
      accountId: account.id,
      accountLabel: account.label,
      category: 'browser',
      action: 'Session Disconnected',
      details: 'Isolated Playwright context closed.',
      status: 'info',
    });
  };

  const handleBulkSaveAccounts = async (
    items: Array<{
      label: string;
      username: string;
      password: string;
      rememberAccount: boolean;
    }>,
  ) => {
    if (!firebaseUser) return;
    const created: EmaktabAccount[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const safeLabel = item.label.trim().slice(0, 100);
      const safeUsername = item.username.trim().slice(0, 120);
      if (!safeLabel || !safeUsername || !item.password) continue;

      const accountId = `acc_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
      const encRes = await authFetch('/api/vault/encrypt', {
        method: 'POST',
        body: JSON.stringify({ plaintext: item.password }),
      });
      const encData = await readJsonSafe<{
        ciphertext: string;
        iv: string;
        tag: string;
        error?: string;
      }>(encRes);
      if (!encRes.ok) {
        throw new Error(encData.error || `${safeUsername}: ${t.statuses.error}`);
      }

      const docRef = doc(db, 'users', firebaseUser.uid, 'accounts', accountId);
      try {
        await setDoc(docRef, {
          ownerId: firebaseUser.uid,
          label: safeLabel,
          username: safeUsername,
          encryptedPassword: encData.ciphertext,
          encryptionIv: encData.iv,
          encryptionTag: encData.tag,
          rememberAccount: true,
          lastStatus: 'disconnected',
          lastUrl: 'https://emaktab.uz/',
          lastLoginAt: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `users/${firebaseUser.uid}/accounts/${accountId}`,
        );
      }

      created.push({
        id: accountId,
        ownerId: firebaseUser.uid,
        label: safeLabel,
        username: safeUsername,
        encryptedPassword: encData.ciphertext,
        encryptionIv: encData.iv,
        encryptionTag: encData.tag,
        rememberAccount: true,
        lastStatus: 'disconnected',
        lastUrl: 'https://emaktab.uz/',
        lastLoginAt: '',
      });
    }

    setAccounts((prev) => [...created, ...prev]);
    if (created.length > 0) {
      setSelectedBrowserAccountId((prev) => prev || created[0].id);
      setSelectedAiAccountId((prev) => prev || created[0].id);
    }

    await recordAudit(firebaseUser.uid, {
      category: 'vault',
      action: 'Bulk Accounts Imported',
      details: `Encrypted and saved ${created.length} eMaktab accounts with AES-256-GCM.`,
      status: 'success',
    });
    showToast('success', `${created.length} · ${t.accounts.saveAccount}`);
  };

  const handleSaveScheduler = async (next: SchedulerSettings) => {
    if (!firebaseUser) return;
    const cleanNext: SchedulerSettings = {
      ownerId: firebaseUser.uid,
      enabled: Boolean(next.enabled),
      dailyTime: (next.dailyTime || '08:00').slice(0, 10),
      timezone: (next.timezone || 'Asia/Tashkent').slice(0, 64),
      visitFeedAfterLogin: Boolean(next.visitFeedAfterLogin),
      keepContextsOpen: Boolean(next.keepContextsOpen),
      lastRunDate: (next.lastRunDate || '').slice(0, 16),
      lastRunSummary: (next.lastRunSummary || '').slice(0, 500),
    };
    try {
      await setDoc(doc(db, 'users', firebaseUser.uid, 'settings', 'scheduler'), {
        ...cleanNext,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
      return;
    }
    setSchedulerSettings(cleanNext);

    const remembered = accounts.filter(
      (a) => a.rememberAccount && a.encryptedPassword !== 'ephemeral',
    );
    await authFetch('/api/scheduler/arm', {
      method: 'POST',
      body: JSON.stringify({
        ...cleanNext,
        accounts: remembered.map((a) => ({
          id: a.id,
          label: a.label,
          username: a.username,
          encryptedPassword: a.encryptedPassword,
          encryptionIv: a.encryptionIv,
          encryptionTag: a.encryptionTag,
        })),
      }),
    }).catch(() => {});

    await recordAudit(firebaseUser.uid, {
      category: 'security',
      action: cleanNext.enabled ? 'Daily Auto-Login Armed' : 'Daily Auto-Login Disabled',
      details: `${cleanNext.dailyTime} (${cleanNext.timezone}) · ${remembered.length} accounts`,
      status: 'info',
    });
    showToast(
      'success',
      cleanNext.enabled
        ? `${t.scheduler.armedBadge}: ${cleanNext.dailyTime}`
        : t.scheduler.disarmedBadge,
    );
  };

  const handleConnectAll = async () => {
    if (!firebaseUser) return;
    if (accounts.length === 0) {
      showToast('info', t.accounts.noAccountsForBatch);
      setSection('accounts');
      return;
    }
    const remembered = accounts.filter(
      (a) => a.rememberAccount && a.encryptedPassword && a.encryptedPassword !== 'ephemeral',
    );
    if (remembered.length === 0) {
      showToast('info', t.accounts.noRememberedBatchError);
      setSection('accounts');
      return;
    }

    setConnectingAll(true);
    try {
      const res = await authFetch('/api/sessions/connect-all', {
        method: 'POST',
        body: JSON.stringify({
          accounts: remembered.map((a) => ({
            id: a.id,
            label: a.label,
            username: a.username,
            encryptedPassword: a.encryptedPassword,
            encryptionIv: a.encryptionIv,
            encryptionTag: a.encryptionTag,
          })),
          visitFeedAfterLogin:
            schedulerSettings.visitFeedAfterLogin && automationSettings.autoBrowseGradesAfterLogin,
          keepContextsOpen: schedulerSettings.keepContextsOpen,
          speedMultiplier: automationSettings.speedMultiplier,
        }),
      });
      const data = await readJsonSafe<{ job?: BatchLoginJob; error?: string; errorCode?: string }>(
        res,
      );
      if (!res.ok) {
        if (data.errorCode === 'NO_REMEMBERED_ACCOUNTS') {
          showToast('info', t.accounts.noRememberedBatchError);
          setSection('accounts');
        } else {
          showToast('error', data.error || t.statuses.error);
        }
        return;
      }
      if (data.job) {
        setBatchJob(data.job as BatchLoginJob);
      }
      const skipped = accounts.length - remembered.length;
      if (skipped > 0) {
        showToast(
          'info',
          t.accounts.batchPartialToast
            .replace('{count}', String(remembered.length))
            .replace('{skipped}', String(skipped)),
        );
      } else {
        showToast(
          'success',
          t.accounts.batchStartedToast.replace('{count}', String(remembered.length)),
        );
      }
      setSection('live_browser');
      await recordAudit(firebaseUser.uid, {
        category: 'browser',
        action: 'Batch Connect Started',
        details: `Queued ${remembered.length} isolated eMaktab account logins.`,
        status: 'info',
      });
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    } finally {
      setConnectingAll(false);
    }
  };

  // ============================================================================
  // AI Assistant & Execution Center Handlers
  // ============================================================================
  const handlePlanCommand = async (accountId: string, prompt: string) => {
    if (!firebaseUser) return;
    const account = accounts.find((a) => a.id === accountId);
    if (!account) return;

    const sendPlan = () =>
      authFetch('/api/ai/plan', {
        method: 'POST',
        body: JSON.stringify({
          accountId: account.id,
          accountLabel: account.label,
          username: account.username,
          encryptedPassword: account.encryptedPassword,
          encryptionIv: account.encryptionIv,
          encryptionTag: account.encryptionTag,
          prompt,
          model: groqSettings?.selectedModel || 'llama-3.3-70b-versatile',
          language,
        }),
      });

    let res = await sendPlan();
    let data = await readJsonSafe<{ run: ExecutionRunState; error?: string }>(res);

    if (
      res.status === 400 &&
      data.error?.toLowerCase().includes('groq api key') &&
      volatilePassphraseRef.current &&
      profile &&
      groqSettings?.encryptedApiKey
    ) {
      await authFetch('/api/vault/unlock', {
        method: 'POST',
        body: JSON.stringify({
          passphrase: volatilePassphraseRef.current,
          vaultSalt: profile.vaultSalt,
          vaultVerifier: profile.vaultVerifier,
          timeoutMinutes: profile.sessionTimeoutMinutes,
          encryptedGroq: {
            encryptedApiKey: groqSettings.encryptedApiKey,
            keyIv: groqSettings.keyIv,
            keyTag: groqSettings.keyTag,
          },
        }),
      }).catch(() => {});
      res = await sendPlan();
      data = await readJsonSafe<{ run: ExecutionRunState; error?: string }>(res);
    }

    if (!res.ok) throw new Error(data.error || t.statuses.error);

    const run = data.run as ExecutionRunState;
    setRuns((prev) => [run, ...prev.filter((r) => r.id !== run.id)]);
    setSelectedRunId(run.id);

    await recordAudit(firebaseUser.uid, {
      accountId: account.id,
      accountLabel: account.label,
      category: 'ai',
      action: 'AI Plan Generated',
      details: `${run.steps.length} steps via ${run.model}`,
      status: 'info',
    });
  };

  const handleConfirmRun = async (run: ExecutionRunState) => {
    const account = accounts.find((a) => a.id === run.accountId);
    const activeSession = sessions[run.accountId];
    const needsSavedPwd =
      account &&
      (!account.rememberAccount || account.encryptedPassword === 'ephemeral') &&
      activeSession?.status !== 'connected' &&
      run.steps.some(
        (s) => s.action === 'connect_account' || s.action === 'login_and_browse_grades',
      );
    if (needsSavedPwd) {
      showToast('info', t.accounts.noRememberedBatchError);
      setSection('accounts');
      throw new Error(t.accounts.noRememberedBatchError);
    }

    const res = await authFetch(`/api/ai/runs/${run.id}/confirm`, {
      method: 'POST',
      body: JSON.stringify(
        account
          ? {
              encryptedPassword: account.encryptedPassword,
              encryptionIv: account.encryptionIv,
              encryptionTag: account.encryptionTag,
            }
          : {},
      ),
    });
    const data = await readJsonSafe<{ run?: ExecutionRunState; error?: string }>(res);
    if (!res.ok) {
      const msg = data.error || t.statuses.error;
      showToast('error', msg);
      throw new Error(msg);
    }
    if (data.run) {
      const updated = data.run;
      setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    }
  };

  // ============================================================================
  // API Settings, Automation & Security Settings Handlers
  // ============================================================================
  const handleSaveAutomationSettings = async (next: AutomationSettings) => {
    if (!firebaseUser) return;
    const cleanNext: AutomationSettings = {
      ownerId: firebaseUser.uid,
      autoSolveCaptcha: Boolean(next.autoSolveCaptcha),
      captchaMaxAttempts: Math.max(1, Math.min(5, Math.round(next.captchaMaxAttempts || 3))),
      autoRefreshCaptchaOnRetry: Boolean(next.autoRefreshCaptchaOnRetry),
      autoBrowseGradesAfterLogin: Boolean(next.autoBrowseGradesAfterLogin),
      speedMultiplier: Math.max(1, Math.min(5, Math.round(next.speedMultiplier || 3))),
    };

    try {
      await setDoc(doc(db, 'users', firebaseUser.uid, 'settings', 'automation'), {
        ...cleanNext,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
      return;
    }

    setAutomationSettings(cleanNext);
    await authFetch('/api/automation/settings', {
      method: 'POST',
      body: JSON.stringify(cleanNext),
    }).catch(() => {});

    await recordAudit(firebaseUser.uid, {
      category: 'security',
      action: 'Automation Settings Updated',
      details: `Speed: ${cleanNext.speedMultiplier}x · Auto-CAPTCHA: ${cleanNext.autoSolveCaptcha ? 'ON' : 'OFF'} · ${cleanNext.captchaMaxAttempts}x retries`,
      status: 'success',
    });
    showToast('success', `${t.automationSettings.savedToast} (${cleanNext.speedMultiplier}x)`);
  };

  const handleChangeSpeed = (speed: number) => {
    void handleSaveAutomationSettings({
      ...automationSettings,
      speedMultiplier: Math.max(1, Math.min(5, Math.round(speed))),
    });
  };

  const handleSaveGroqSettings = async (input: { apiKey?: string; selectedModel: string }) => {
    if (!firebaseUser) return;
    const res = await authFetch('/api/groq/save', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    const data = await readJsonSafe<{
      encryptedApiKey: string;
      keyIv: string;
      keyTag: string;
      keyHint: string;
      selectedModel: string;
      error?: string;
    }>(res);
    if (!res.ok) throw new Error(data.error || t.apiSettings.statusError);

    const updated: GroqSettings = {
      ownerId: firebaseUser.uid,
      encryptedApiKey: data.encryptedApiKey,
      keyIv: data.keyIv,
      keyTag: data.keyTag,
      keyHint: data.keyHint,
      selectedModel: data.selectedModel,
      lastTestStatus: groqSettings?.lastTestStatus || 'untested',
      lastTestedAt: groqSettings?.lastTestedAt || '',
    };

    try {
      await setDoc(doc(db, 'users', firebaseUser.uid, 'settings', 'groq'), {
        ...updated,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/settings/groq`);
    }

    setGroqSettings(updated);
    setHasGroqKeyInSession(true);
    await recordAudit(firebaseUser.uid, {
      category: 'security',
      action: 'Groq API Settings Updated',
      details: `Model set to ${updated.selectedModel}; key encrypted on server.`,
      status: 'success',
    });
  };

  const handleTestGroqConnection = async (input: { apiKey?: string; selectedModel: string }) => {
    const res = await authFetch('/api/groq/test', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    const data = await readJsonSafe<{
      ok: boolean;
      latencyMs: number;
      error?: string;
    }>(res);

    if (firebaseUser && groqSettings) {
      const nextStatus: GroqSettings['lastTestStatus'] = data.ok ? 'connected' : 'error';
      const nowIso = new Date().toISOString();
      const nextDoc: GroqSettings = {
        ...groqSettings,
        selectedModel: input.selectedModel,
        lastTestStatus: nextStatus,
        lastTestedAt: nowIso,
      };
      setGroqSettings(nextDoc);
      await setDoc(doc(db, 'users', firebaseUser.uid, 'settings', 'groq'), {
        ...nextDoc,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    return data;
  };

  const handleUpdateTimeout = async (minutes: number) => {
    if (!firebaseUser || !profile) return;
    try {
      await authFetch('/api/vault/timeout', {
        method: 'POST',
        body: JSON.stringify({ timeoutMinutes: minutes }),
      });
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        sessionTimeoutMinutes: minutes,
        updatedAt: serverTimestamp(),
      });
      setProfile({ ...profile, sessionTimeoutMinutes: minutes });
      await recordAudit(firebaseUser.uid, {
        category: 'security',
        action: 'Session Timeout Updated',
        details: `Auto-expiration set to ${minutes} minutes.`,
        status: 'info',
      });
      showToast('success', `${minutes} ${t.securitySettings.minutesUnit}`);
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    }
  };

  const handleClearHistory = async () => {
    if (!firebaseUser) return;
    await Promise.all(
      activities.map((a) =>
        deleteDoc(doc(db, 'users', firebaseUser.uid, 'activities', a.id)).catch(() => {}),
      ),
    );
    setActivities([]);
  };

  const handleSessionNotFound = async (id: string) => {
    const acc = accounts.find((a) => a.id === id);
    if (acc && acc.rememberAccount && acc.encryptedPassword !== 'ephemeral') {
      await handleConnectAccount(acc);
      return;
    }
    setSessions((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    showToast('info', t.liveBrowser.noActiveDesc);
  };

  const handleReloadSession = async (id: string) => {
    try {
      const res = await authFetch(`/api/sessions/${id}/reload`, { method: 'POST' });
      if (res.status === 404) {
        await handleSessionNotFound(id);
        return;
      }
      const payload = await readJsonSafe<{ session?: SessionSnapshot; error?: string }>(res);
      if (!res.ok) {
        showToast('error', payload.error || t.statuses.error);
        return;
      }
      if (payload.session) {
        setSessions((prev) => ({ ...prev, [id]: payload.session! }));
      }
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    }
  };

  const handleBrowseGrades = async (id: string) => {
    try {
      const res = await authFetch(`/api/sessions/${id}/browse-grades`, {
        method: 'POST',
      });
      if (res.status === 404) {
        await handleSessionNotFound(id);
        return;
      }
      const payload = await readJsonSafe<{ session?: SessionSnapshot; error?: string }>(res);
      if (!res.ok) {
        showToast('error', payload.error || t.statuses.error);
        return;
      }
      if (payload.session) {
        setSessions((prev) => ({ ...prev, [id]: payload.session! }));
      }
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    }
  };

  const handleInspectLogin = async (id: string) => {
    try {
      const res = await authFetch(`/api/sessions/${id}/inspect-login`, {
        method: 'POST',
      });
      if (res.status === 404) {
        await handleSessionNotFound(id);
        return;
      }
      const payload = await readJsonSafe<{ session?: SessionSnapshot; error?: string }>(res);
      if (!res.ok) {
        showToast('error', payload.error || t.statuses.error);
        return;
      }
      if (payload.session) {
        const snap = payload.session;
        setSessions((prev) => ({ ...prev, [id]: snap }));
        if (firebaseUser) {
          setAccounts((prev) =>
            prev.map((a) =>
              a.id === id
                ? {
                    ...a,
                    portalLastActivityAt: snap.portalLastActivityAt || a.portalLastActivityAt || '',
                    portalLastDevice: snap.portalLastDevice || a.portalLastDevice || '',
                    portalDeviceType:
                      snap.portalDeviceType && snap.portalDeviceType !== 'unknown'
                        ? snap.portalDeviceType
                        : a.portalDeviceType || '',
                    portalLoginSource: snap.portalLoginSource || a.portalLoginSource || '',
                  }
                : a,
            ),
          );
          void updateDoc(doc(db, 'users', firebaseUser.uid, 'accounts', id), {
            lastStatus: snap.status,
            lastUrl: (snap.currentUrl || 'https://emaktab.uz/').slice(0, 500),
            lastLoginAt: (snap.lastLoginAt || '').slice(0, 64),
            ...(snap.portalLastActivityAt
              ? { portalLastActivityAt: snap.portalLastActivityAt.slice(0, 120) }
              : {}),
            ...(snap.portalLastDevice
              ? { portalLastDevice: snap.portalLastDevice.slice(0, 160) }
              : {}),
            ...(snap.portalDeviceType ? { portalDeviceType: snap.portalDeviceType } : {}),
            ...(snap.portalLoginSource
              ? { portalLoginSource: snap.portalLoginSource.slice(0, 120) }
              : {}),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    }
  };

  const handleSolveCaptcha = async (id: string) => {
    try {
      const res = await authFetch(`/api/sessions/${id}/solve-captcha`, {
        method: 'POST',
      });
      if (res.status === 404) {
        await handleSessionNotFound(id);
        return;
      }
      const payload = await readJsonSafe<{ session?: SessionSnapshot; error?: string }>(res);
      if (!res.ok) {
        showToast('error', payload.error || t.statuses.error);
        return;
      }
      if (payload.session) {
        setSessions((prev) => ({ ...prev, [id]: payload.session! }));
      }
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    }
  };

  const handleInteractSession = async (
    id: string,
    payload: {
      type: 'click' | 'type' | 'key' | 'navigate';
      x?: number;
      y?: number;
      text?: string;
      submitEnter?: boolean;
      key?: string;
      url?: string;
    },
  ) => {
    try {
      const res = await authFetch(`/api/sessions/${id}/interact`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.status === 404) {
        await handleSessionNotFound(id);
        return;
      }
      const data = await readJsonSafe<{ session?: SessionSnapshot; error?: string }>(res);
      if (!res.ok) {
        showToast('error', data.error || t.statuses.error);
        return;
      }
      if (data.session) {
        setSessions((prev) => ({ ...prev, [id]: data.session! }));
      }
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    }
  };

  const handlePauseSession = async (id: string) => {
    try {
      const res = await authFetch(`/api/sessions/${id}/pause`, { method: 'POST' });
      const data = await readJsonSafe<{ session?: SessionSnapshot; error?: string }>(res);
      if (res.ok && data.session) {
        setSessions((prev) => ({ ...prev, [id]: data.session! }));
      } else if (!res.ok) {
        showToast('error', data.error || t.statuses.error);
      }
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    }
  };

  const handleResumeSession = async (id: string) => {
    try {
      const res = await authFetch(`/api/sessions/${id}/resume`, { method: 'POST' });
      const data = await readJsonSafe<{ session?: SessionSnapshot; error?: string }>(res);
      if (res.ok && data.session) {
        setSessions((prev) => ({ ...prev, [id]: data.session! }));
      } else if (!res.ok) {
        showToast('error', data.error || t.statuses.error);
      }
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    }
  };

  const handleBatchControl = async (action: 'pause' | 'resume' | 'stop') => {
    try {
      const res = await authFetch(`/api/batch/${action}`, { method: 'POST' });
      const data = await readJsonSafe<{ job?: BatchLoginJob; error?: string }>(res);
      if (res.ok && data.job) {
        setBatchJob(data.job);
      } else if (!res.ok) {
        showToast('error', data.error || t.statuses.error);
      }
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    }
  };

  const handleRunControl = async (runId: string, action: 'pause' | 'resume' | 'stop') => {
    try {
      const res = await authFetch(`/api/ai/runs/${runId}/${action}`, { method: 'POST' });
      const data = await readJsonSafe<{ run?: ExecutionRunState; error?: string }>(res);
      if (res.ok && data.run) {
        const updated = data.run;
        setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      } else if (!res.ok) {
        showToast('error', data.error || t.statuses.error);
      }
    } catch (err) {
      showToast('error', extractReadableError(err, t.statuses.error));
    }
  };

  // ============================================================================
  // Render Gate vs. Authenticated Control Center
  // ============================================================================
  if (authLoading || !firebaseUser || !vaultUnlocked) {
    return (
      <AuthAndVaultGate
        firebaseUser={firebaseUser}
        authLoading={authLoading}
        language={language}
        onChangeLanguage={(lang) => void handleChangeLanguage(lang)}
        t={t}
        rememberedLogin={rememberedLogin}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onSignOut={handleLogout}
        error={gateError}
        workspaceError={workspaceLoadError}
        retryingWorkspace={retryingWorkspace}
        onRetryWorkspace={handleRetryWorkspaceLoad}
      />
    );
  }

  const navItems: Array<{
    id: DashboardSection;
    label: string;
    icon: typeof LayoutDashboard;
    group: 'operations' | 'config';
  }> = [
    { id: 'overview', label: t.nav.overview, icon: LayoutDashboard, group: 'operations' },
    { id: 'accounts', label: t.nav.accounts, icon: Users, group: 'operations' },
    { id: 'live_browser', label: t.nav.liveBrowser, icon: Globe, group: 'operations' },
    { id: 'ai_assistant', label: t.nav.aiAssistant, icon: Bot, group: 'operations' },
    { id: 'execution_center', label: t.nav.executionCenter, icon: Sparkles, group: 'operations' },
    { id: 'activity_history', label: t.nav.activityHistory, icon: Activity, group: 'config' },
    { id: 'api_settings', label: t.nav.apiSettings, icon: KeyRound, group: 'config' },
    { id: 'security_settings', label: t.nav.securitySettings, icon: Shield, group: 'config' },
  ];

  const activeNavLabel = navItems.find((n) => n.id === section)?.label || t.nav.overview;
  const activeSessionsCount = Object.values(sessions).filter(
    (s) => s.status === 'connected' || s.status === 'connecting' || s.status === 'requires_action',
  ).length;

  return (
    <div className="min-h-screen text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/35 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Sticky Full-Height Sidebar (256px Desktop + Mobile Slide-over) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[256px] shrink-0 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-sky-500 flex items-center justify-center shadow-xs shadow-blue-600/25 shrink-0">
              <Shield className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="font-display text-sm font-bold tracking-tight text-slate-900 truncate">
              {t.brandName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {(['operations', 'config'] as const).map((grp) => (
            <div key={grp} className="space-y-1">
              {grp === 'config' && <div className="mx-2 mb-2.5 border-t border-slate-200" />}
              {navItems
                .filter((item) => item.group === grp)
                .map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  const isAiTab =
                    item.id === 'ai_assistant' || item.id === 'execution_center';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`group relative w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer ${
                        active
                          ? isAiTab
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs'
                            : 'bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            active
                              ? isAiTab
                                ? 'text-indigo-600'
                                : 'text-blue-600'
                              : 'text-slate-400 group-hover:text-slate-600'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'live_browser' && activeSessionsCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 font-mono text-[10px] font-semibold text-emerald-700 tabular-nums shrink-0">
                          {activeSessionsCount}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="p-3.5 border-t border-slate-200 space-y-2 shrink-0 bg-slate-50/70">
          <div className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-700 truncate font-semibold">
            {formatAccountHandle(firebaseUser.email) || firebaseUser.displayName}
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-xs font-semibold text-slate-600 hover:text-rose-700 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <span className="truncate">{t.auth.signOutAndSwitch}</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-4 px-5 sm:px-6 border-b border-slate-200 bg-white/90 backdrop-blur-md">
          {/* Zone 1: Mobile Menu + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs whitespace-nowrap truncate">
              <span className="text-slate-500 hidden sm:inline font-medium">{t.brandName}</span>
              <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
                /
              </span>
              <span className="font-semibold text-slate-900">{activeNavLabel}</span>
            </div>
          </div>

          {/* Zone 2: Speed Badge + Trilingual Switcher */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSection('api_settings')}
              title={t.automationSettings.speedTitle}
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                automationSettings.speedMultiplier >= 4
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                  : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
              }`}
            >
              <Zap className="w-3 h-3 shrink-0" />
              <span>{automationSettings.speedMultiplier}x</span>
            </button>

            <div className="flex items-center gap-0.5 p-1 bg-slate-100 border border-slate-200 rounded-lg shrink-0">
              {(['uz', 'en', 'ru'] as Language[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => void handleChangeLanguage(lang)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    language === lang
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Zone 3: Split Live Dock Toggle */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setSplitDockOpen((v) => !v)}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                splitDockOpen
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'nexus-btn-ghost text-slate-700'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {splitDockOpen ? t.common.closeSplitView : t.common.openSplitView}
              </span>
            </button>
          </div>
        </header>

        {/* Toast Feedback */}
        {toast && (
          <div className="px-5 sm:px-6 pt-4 max-w-[1440px] w-full mx-auto">
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-4 shadow-sm ${
                toast.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : toast.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-blue-50 border-blue-200 text-blue-800'
              }`}
            >
              <span className="font-semibold">{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-5 sm:p-6 max-w-[1440px] w-full mx-auto space-y-8">
          {section === 'overview' && (
            <OverviewView
              t={t}
              accounts={accounts}
              sessions={sessions}
              runs={runs}
              activities={activities}
              schedulerSettings={schedulerSettings}
              batchJob={batchJob}
              speedMultiplier={automationSettings.speedMultiplier}
              onChangeSpeed={handleChangeSpeed}
              onNavigate={setSection}
              onConnectAll={handleConnectAll}
              connectingAll={connectingAll}
            />
          )}

          {section === 'accounts' && (
            <AccountsView
              t={t}
              accounts={accounts}
              sessions={sessions}
              schedulerSettings={schedulerSettings}
              batchJob={batchJob}
              speedMultiplier={automationSettings.speedMultiplier}
              onChangeSpeed={handleChangeSpeed}
              onSaveAccount={handleSaveAccount}
              onBulkSaveAccounts={handleBulkSaveAccounts}
              onSaveScheduler={handleSaveScheduler}
              onDeleteAccount={handleDeleteAccount}
              onConnectAccount={handleConnectAccount}
              onDisconnectAccount={handleDisconnectAccount}
              onConnectAll={handleConnectAll}
              onOpenLiveBrowser={(id) => {
                setSelectedBrowserAccountId(id);
                setSection('live_browser');
              }}
              connectingAll={connectingAll}
            />
          )}

          {section === 'live_browser' && (
            <LiveBrowserWindow
              t={t}
              accounts={accounts}
              selectedAccountId={selectedBrowserAccountId}
              onSelectAccount={setSelectedBrowserAccountId}
              sessions={sessions}
              batchJob={batchJob}
              autoFollowBatch={autoFollowBatch}
              onToggleAutoFollow={setAutoFollowBatch}
              onPauseBatch={() => handleBatchControl('pause')}
              onResumeBatch={() => handleBatchControl('resume')}
              onStopBatch={() => handleBatchControl('stop')}
              onStartSession={(acc) => handleConnectAccount(acc)}
              onPauseSession={handlePauseSession}
              onResumeSession={handleResumeSession}
              onStopSession={async (id) => {
                const acc = accounts.find((a) => a.id === id);
                if (acc) await handleDisconnectAccount(acc);
              }}
              onReloadSession={handleReloadSession}
              onBrowseGrades={handleBrowseGrades}
              onInspectLogin={handleInspectLogin}
              onSolveCaptcha={handleSolveCaptcha}
              autoSolveCaptcha={automationSettings.autoSolveCaptcha}
              speedMultiplier={automationSettings.speedMultiplier}
              onChangeSpeed={handleChangeSpeed}
              onOpenAutomationSettings={() => setSection('api_settings')}
              onInteract={handleInteractSession}
            />
          )}

          {section === 'ai_assistant' && (
            <AiAssistantView
              t={t}
              accounts={accounts}
              selectedAccountId={selectedAiAccountId}
              onSelectAccount={setSelectedAiAccountId}
              sessions={sessions}
              hasGroqKey={hasGroqKeyInSession}
              hasBuiltInAi={hasBuiltInAi}
              selectedModel={groqSettings?.selectedModel || 'llama-3.3-70b-versatile'}
              onPlanCommand={handlePlanCommand}
              onNavigate={setSection}
              onOpenLiveBrowser={(accountId) => {
                setSelectedBrowserAccountId(accountId);
                setSection('live_browser');
              }}
              latestRun={
                runs.find((r) => r.id === selectedRunId && r.accountId === selectedAiAccountId) ||
                runs.find((r) => r.accountId === selectedAiAccountId) ||
                runs[0] ||
                null
              }
              onConfirmRun={handleConfirmRun}
              onPauseRun={(runId) => handleRunControl(runId, 'pause')}
              onResumeRun={(runId) => handleRunControl(runId, 'resume')}
              onStopRun={(runId) => handleRunControl(runId, 'stop')}
            />
          )}

          {section === 'execution_center' && (
            <ExecutionCenterWindow
              t={t}
              runs={runs}
              selectedRunId={selectedRunId}
              onSelectRun={setSelectedRunId}
              sessions={sessions}
              onConfirmRun={handleConfirmRun}
              onPauseRun={(runId) => handleRunControl(runId, 'pause')}
              onResumeRun={(runId) => handleRunControl(runId, 'resume')}
              onStopRun={(runId) => handleRunControl(runId, 'stop')}
            />
          )}

          {section === 'activity_history' && (
            <ActivityHistoryView
              t={t}
              activities={activities}
              onClearHistory={handleClearHistory}
            />
          )}

          {section === 'api_settings' && (
            <ApiSettingsView
              t={t}
              groqSettings={groqSettings}
              automationSettings={automationSettings}
              hasGroqKeyInSession={hasGroqKeyInSession}
              hasBuiltInAi={hasBuiltInAi}
              onSaveAutomationSettings={handleSaveAutomationSettings}
              onSaveGroqSettings={handleSaveGroqSettings}
              onTestGroqConnection={handleTestGroqConnection}
            />
          )}

          {section === 'security_settings' && (
            <SecuritySettingsView
              t={t}
              sessionTimeoutMinutes={profile?.sessionTimeoutMinutes || 1440}
              automationSettings={automationSettings}
              onSaveAutomationSettings={handleSaveAutomationSettings}
              onOpenApiSettings={() => setSection('api_settings')}
              onUpdateTimeout={handleUpdateTimeout}
              onLogout={handleLogout}
            />
          )}

          {/* Optional Dual-Window Split Dock: LIVE BROWSER ACTIVITY + AI EXECUTION CENTER */}
          {splitDockOpen && (
            <section className="pt-6 border-t border-slate-200 grid grid-cols-1 xl:grid-cols-2 gap-6">
              <LiveBrowserWindow
                t={t}
                accounts={accounts}
                selectedAccountId={selectedBrowserAccountId}
                onSelectAccount={setSelectedBrowserAccountId}
                sessions={sessions}
                batchJob={batchJob}
                autoFollowBatch={autoFollowBatch}
                onToggleAutoFollow={setAutoFollowBatch}
                onPauseBatch={() => handleBatchControl('pause')}
                onResumeBatch={() => handleBatchControl('resume')}
                onStopBatch={() => handleBatchControl('stop')}
                onStartSession={(acc) => handleConnectAccount(acc)}
                onPauseSession={handlePauseSession}
                onResumeSession={handleResumeSession}
                onStopSession={async (id) => {
                  const acc = accounts.find((a) => a.id === id);
                  if (acc) await handleDisconnectAccount(acc);
                }}
                onReloadSession={handleReloadSession}
                onBrowseGrades={handleBrowseGrades}
                onInspectLogin={handleInspectLogin}
                onSolveCaptcha={handleSolveCaptcha}
                autoSolveCaptcha={automationSettings.autoSolveCaptcha}
                speedMultiplier={automationSettings.speedMultiplier}
                onChangeSpeed={handleChangeSpeed}
                onOpenAutomationSettings={() => setSection('api_settings')}
                onInteract={handleInteractSession}
                compact
              />
              <ExecutionCenterWindow
                t={t}
                runs={runs}
                selectedRunId={selectedRunId}
                onSelectRun={setSelectedRunId}
                sessions={sessions}
                onConfirmRun={handleConfirmRun}
                onPauseRun={(runId) => handleRunControl(runId, 'pause')}
                onResumeRun={(runId) => handleRunControl(runId, 'resume')}
                onStopRun={(runId) => handleRunControl(runId, 'stop')}
                compact
              />
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <NexusWorkspace />
    </AppErrorBoundary>
  );
}
