import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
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
  Lock,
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
  clearRememberedGoogleAccount,
  createFormattedAuthError,
  db,
  deriveQuickVaultSecret,
  formatAccountHandle,
  getDeviceVaultPassphrase,
  getFirestoreOfflineMessage,
  getRememberedGoogleAccount,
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
  saveRememberedGoogleAccount,
  setRememberedVaultMode,
  signInWithEmailOrLogin,
  signInWithGoogle,
  signOutFirebase,
  testFirestoreConnection,
  type RememberedGoogleAccount,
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
        <div className="min-h-screen bg-[#070A11] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full p-6 rounded-2xl bg-[#0D121D] border border-rose-500/30 space-y-4">
            <h1 className="font-display text-lg font-semibold text-white">
              Application Recovery Required
            </h1>
            <p className="text-xs text-rose-300 font-mono break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white cursor-pointer"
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
  const [rememberedGoogle, setRememberedGoogle] = useState<RememberedGoogleAccount | null>(() =>
    getRememberedGoogleAccount(),
  );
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
  const [toast, setToast] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(
    null,
  );

  const persistedRunsRef = useRef<Set<string>>(new Set());
  const persistedBatchesRef = useRef<Set<string>>(new Set());
  const autoFollowRef = useRef(true);
  autoFollowRef.current = autoFollowBatch;
  const volatilePassphraseRef = useRef<string | null>(null);
  const volatileLoginPasswordRef = useRef<string | null>(null);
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
      const path = `users/${uid}/activities/${id}`;
      try {
        await setDoc(doc(db, 'users', uid, 'activities', id), {
          ownerId: uid,
          accountId: entry.accountId || '',
          accountLabel: entry.accountLabel || 'System',
          category: entry.category,
          action: entry.action.slice(0, 160),
          details: entry.details.slice(0, 1000),
          status: entry.status,
          createdAt: serverTimestamp(),
        });
        setActivities((prev) => [
          {
            id,
            ownerId: uid,
            accountId: entry.accountId || '',
            accountLabel: entry.accountLabel || 'System',
            category: entry.category,
            action: entry.action,
            details: entry.details,
            status: entry.status,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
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
      orderBy('createdAt', 'desc'),
      limit(60),
    );
    const qRuns = query(
      collection(db, 'users', uid, 'executions'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(25),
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
          wrapRead(() => getDoc(groqRef), OperationType.GET, `users/${uid}/settings/groq`),
          wrapRead(() => getDoc(schedRef), OperationType.GET, `users/${uid}/settings/scheduler`),
          wrapRead(() => getDoc(autoRef), OperationType.GET, `users/${uid}/settings/automation`),
          wrapRead(() => getDocs(qAct), OperationType.LIST, `users/${uid}/activities`),
          wrapRead(() => getDocs(qRuns), OperationType.LIST, `users/${uid}/executions`),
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
        sessionTimeoutMinutes: d.sessionTimeoutMinutes || 30,
        preferredLanguage: (d.preferredLanguage as Language) || 'en',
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
    if (groqSnap.exists()) {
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
    if (schedSnap.exists()) {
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
    if (autoSnap.exists()) {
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

    // 4. Activity History
    setActivities(
      actSnap.docs.map((docSnap) => {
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
      }),
    );

    // 5. Execution Runs
    const loadedRuns: ExecutionRunState[] = runSnap.docs.map((docSnap) => {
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
    });
    setRuns(loadedRuns);
    if (loadedRuns.length > 0) {
      setSelectedRunId((prev) => prev || loadedRuns[0].id);
    }

    // 6. Check server vault session status & attempt seamless auto-unlock/setup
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
      if (!userProfile && loginPass) {
        try {
          const autoSecret = await deriveQuickVaultSecret(uid, loginPass);
          const setupRes = await authFetch('/api/vault/setup', {
            method: 'POST',
            body: JSON.stringify({ passphrase: autoSecret, timeoutMinutes: 30 }),
          });
          const setupData = await readJsonSafe<{
            salt: string;
            verifier: string;
            hasBuiltInAi?: boolean;
          }>(setupRes);
          if (setupRes.ok && setupData.salt && setupData.verifier) {
            const autoProfile: UserVaultProfile = {
              uid,
              email: auth.currentUser?.email || 'user@emaktabnexus.uz',
              vaultSalt: setupData.salt,
              vaultVerifier: setupData.verifier,
              sessionTimeoutMinutes: 30,
              preferredLanguage: languageRef.current,
            };
            await setDoc(doc(db, 'users', uid), {
              ...autoProfile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            volatilePassphraseRef.current = autoSecret;
            saveDeviceVaultPassphrase(uid, autoSecret);
            setRememberedVaultMode(uid, 'auto');
            setProfile(autoProfile);
            setVaultUnlocked(true);
            setHasBuiltInAi(setupData.hasBuiltInAi ?? true);
          }
        } catch {
          // Fall back cleanly to manual Vault Setup UI if needed
        }
      } else if (userProfile) {
        const rawCandidates: string[] = [];
        const savedDevicePass = getDeviceVaultPassphrase(uid);
        if (savedDevicePass) {
          rawCandidates.push(savedDevicePass);
        }
        if (loginPass) {
          rawCandidates.push(await deriveQuickVaultSecret(uid, loginPass));
          if (loginPass.length >= 8) {
            rawCandidates.push(loginPass);
          }
        }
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
                timeoutMinutes: userProfile.sessionTimeoutMinutes,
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
              break;
            }
          } catch {
            // Try next candidate or stay on Step 2
          }
        }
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
          const savedGoogle = saveRememberedGoogleAccount(user);
          if (savedGoogle) {
            setRememberedGoogle(savedGoogle);
          }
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
          err instanceof Error ? err.message : getFirestoreOfflineMessage(languageRef.current),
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
        err instanceof Error ? err.message : getFirestoreOfflineMessage(languageRef.current),
      );
    } finally {
      setRetryingWorkspace(false);
    }
  }, [firebaseUser, loadUserWorkspaceData]);

  // Recover in-memory server vault session transparently if the server restarts while this tab is unlocked
  useEffect(() => {
    if (!firebaseUser || !profile || !vaultUnlocked) {
      registerVaultRecoveryHandler(null);
      return;
    }

    registerVaultRecoveryHandler(async () => {
      const pass = volatilePassphraseRef.current;
      if (!pass) return false;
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
            timeoutMinutes: profile.sessionTimeoutMinutes,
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
        setHasGroqKeyInSession(Boolean(data.hasGroqKeyInSession));
        return true;
      } catch {
        return false;
      }
    });

    return () => {
      registerVaultRecoveryHandler(null);
    };
  }, [firebaseUser, profile, vaultUnlocked, groqSettings]);

  // Sync UI state immediately if server rejects with 423 Vault Locked and cannot auto-recover
  useEffect(() => {
    const handleForcedVaultLock = () => {
      volatilePassphraseRef.current = null;
      setVaultUnlocked(false);
      setHasGroqKeyInSession(false);
      setSessions({});
      setBatchJob(null);
      showToast('info', t.securitySettings.vaultLockedBanner);
    };
    window.addEventListener('nexus:vault-locked', handleForcedVaultLock);
    return () => window.removeEventListener('nexus:vault-locked', handleForcedVaultLock);
  }, [showToast, t.securitySettings.vaultLockedBanner]);

  // Arm / sync server-side Daily Auto-Login Scheduler whenever vault is unlocked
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
  }, [firebaseUser, vaultUnlocked, schedulerSettings, accounts]);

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
  }, [firebaseUser, vaultUnlocked, automationSettings]);

  // Real-time SSE stream via fetch ReadableStream with Bearer Auth
  useEffect(() => {
    if (!firebaseUser || !vaultUnlocked) return;

    let active = true;
    const controller = new AbortController();

    const connectStream = async () => {
      try {
        const token = await firebaseUser.getIdToken();
        const response = await fetch('/api/sessions/stream', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok || !response.body) return;

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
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
                  // Server RAM session expired or restarted; try silent recovery first before locking
                  void authFetch('/api/vault/status')
                    .then(async (r) => {
                      if (!r.ok) return;
                      const st = await readJsonSafe<{ unlocked?: boolean }>(r);
                      if (st.unlocked) return;
                      if (volatilePassphraseRef.current && profile) {
                        const unlockRes = await authFetch('/api/vault/unlock', {
                          method: 'POST',
                          body: JSON.stringify({
                            passphrase: volatilePassphraseRef.current,
                            vaultSalt: profile.vaultSalt,
                            vaultVerifier: profile.vaultVerifier,
                            timeoutMinutes: profile.sessionTimeoutMinutes,
                            encryptedGroq: groqSettings
                              ? {
                                  encryptedApiKey: groqSettings.encryptedApiKey,
                                  keyIv: groqSettings.keyIv,
                                  keyTag: groqSettings.keyTag,
                                }
                              : null,
                          }),
                        });
                        const unlockData = await readJsonSafe<{ unlocked?: boolean }>(unlockRes);
                        if (unlockRes.ok && unlockData.unlocked) return;
                      }
                      window.dispatchEvent(new CustomEvent('nexus:vault-locked'));
                    })
                    .catch(() => {});
                }
                const map: Record<string, SessionSnapshot> = {};
                for (const s of payload.sessions || []) {
                  map[s.accountId] = s;
                }
                setSessions(map);
                if (payload.batchJob) {
                  setBatchJob(payload.batchJob as BatchLoginJob);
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

                  setSchedulerSettings((prev) => {
                    const updated = {
                      ...prev,
                      lastRunDate: todayStr,
                      lastRunSummary: summary,
                    };
                    void setDoc(doc(db, 'users', firebaseUser.uid, 'settings', 'scheduler'), {
                      ...updated,
                      ownerId: firebaseUser.uid,
                      updatedAt: serverTimestamp(),
                    }).catch(() => {});
                    return updated;
                  });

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
                    void setDoc(runDocRef, {
                      ownerId: firebaseUser.uid,
                      accountId: run.accountId,
                      accountLabel: run.accountLabel,
                      prompt: run.prompt.slice(0, 2000),
                      model: run.model,
                      status: run.status,
                      steps: cleanSteps,
                      logs: cleanLogs,
                      durationMs: run.durationMs || 0,
                      createdAt: serverTimestamp(),
                      updatedAt: serverTimestamp(),
                    }).catch(() => {});
                  }
                }
              } else if (eventName === 'vault:locked') {
                volatilePassphraseRef.current = null;
                setVaultUnlocked(false);
                setHasGroqKeyInSession(false);
                setSessions({});
                setBatchJob(null);
                showToast('info', t.securitySettings.vaultLockedBanner);
              }
            } catch {
              // Ignore malformed SSE chunk
            }
          }
        }
      } catch {
        if (active) {
          setTimeout(() => {
            if (active) void connectStream();
          }, 3500);
        }
      }
    };

    void connectStream();

    return () => {
      active = false;
      controller.abort();
    };
  }, [firebaseUser, vaultUnlocked, showToast, recordAudit, t.securitySettings.vaultLockedBanner, t.scheduler.title, t.statuses.connected]);

  // Fallback snapshot sync while active or waiting for initial browser frame (e.g., if proxy buffers SSE)
  const selectedLiveSession = selectedBrowserAccountId
    ? sessions[selectedBrowserAccountId]
    : undefined;
  const waitingForInitialFrame = Boolean(
    firebaseUser &&
      vaultUnlocked &&
      (section === 'live_browser' || splitDockOpen) &&
      selectedLiveSession &&
      (selectedLiveSession.status === 'connecting' ||
        (selectedLiveSession.status === 'requires_action' && !selectedLiveSession.frameDataUrl)),
  );

  useEffect(() => {
    if (!waitingForInitialFrame) return;
    let cancelled = false;

    const syncSnapshots = async () => {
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
      } catch {
        // Ignore transient polling error
      }
    };

    const timer = setInterval(() => {
      void syncSnapshots();
    }, 1100);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [waitingForInitialFrame]);

  // ============================================================================
  // Auth & Vault Handlers
  // ============================================================================
  const handleGoogleSignIn = async (options?: {
    loginHint?: string;
    forceSelectAccount?: boolean;
  }) => {
    setGateError(null);
    try {
      await signInWithGoogle(options);
      setRememberedGoogle(getRememberedGoogleAccount());
    } catch (err) {
      throw createFormattedAuthError(err, language);
    }
  };

  const handleForgetRememberedGoogle = () => {
    clearRememberedGoogleAccount();
    setRememberedGoogle(null);
  };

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

  const handleCreateVault = async (
    passphrase: string,
    mode: 'manual' | 'auto' = 'manual',
    rememberOnDevice = true,
  ) => {
    if (!firebaseUser) return;
    const res = await authFetch('/api/vault/setup', {
      method: 'POST',
      body: JSON.stringify({ passphrase, timeoutMinutes: 30 }),
    });
    const data = await readJsonSafe<{
      salt: string;
      verifier: string;
      hasBuiltInAi?: boolean;
      error?: string;
    }>(res);
    if (!res.ok) throw new Error(data.error || t.statuses.error);

    const newProfile: UserVaultProfile = {
      uid: firebaseUser.uid,
      email: firebaseUser.email || 'user@emaktabnexus.uz',
      vaultSalt: data.salt,
      vaultVerifier: data.verifier,
      sessionTimeoutMinutes: 30,
      preferredLanguage: language,
    };

    try {
      await setDoc(doc(db, 'users', firebaseUser.uid), {
        ...newProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}`);
    }

    volatilePassphraseRef.current = passphrase;
    if (rememberOnDevice) {
      saveDeviceVaultPassphrase(firebaseUser.uid, passphrase);
    } else {
      clearDeviceVaultPassphrase(firebaseUser.uid);
    }
    setRememberedVaultMode(firebaseUser.uid, mode);
    setProfile(newProfile);
    setVaultUnlocked(true);
    setHasBuiltInAi(data.hasBuiltInAi ?? true);
    void recordAudit(firebaseUser.uid, {
      category: 'vault',
      action: 'Vault Created',
      details: 'Master Vault Passphrase initialized with AES-256-GCM.',
      status: 'success',
    });
  };

  const handleQuickCreateVault = async () => {
    if (!firebaseUser) return;
    const autoSecret = await deriveQuickVaultSecret(firebaseUser.uid);
    await handleCreateVault(autoSecret, 'auto', true);
  };

  const handleUnlockVault = async (passphrase: string, rememberOnDevice = true) => {
    if (!firebaseUser || !profile) return;
    const derivedFromPass = await deriveQuickVaultSecret(firebaseUser.uid, passphrase);
    const candidates = Array.from(new Set([passphrase, derivedFromPass]));

    let matchedCandidate: string | null = null;
    let matchedData: {
      unlocked?: boolean;
      hasGroqKeyInSession?: boolean;
      hasBuiltInAi?: boolean;
    } | null = null;

    for (const candidate of candidates) {
      const res = await authFetch('/api/vault/unlock', {
        method: 'POST',
        body: JSON.stringify({
          passphrase: candidate,
          vaultSalt: profile.vaultSalt,
          vaultVerifier: profile.vaultVerifier,
          timeoutMinutes: profile.sessionTimeoutMinutes,
          encryptedGroq: groqSettings
            ? {
                encryptedApiKey: groqSettings.encryptedApiKey,
                keyIv: groqSettings.keyIv,
                keyTag: groqSettings.keyTag,
              }
            : null,
        }),
      });
      const data = await readJsonSafe<{
        unlocked?: boolean;
        hasGroqKeyInSession?: boolean;
        hasBuiltInAi?: boolean;
        error?: string;
      }>(res);
      if (res.ok && data.unlocked !== false) {
        matchedCandidate = candidate;
        matchedData = data;
        break;
      }
    }

    if (!matchedCandidate || !matchedData) {
      throw new Error(t.auth.wrongPassphrase);
    }

    volatilePassphraseRef.current = matchedCandidate;
    if (rememberOnDevice) {
      saveDeviceVaultPassphrase(firebaseUser.uid, matchedCandidate);
    } else {
      clearDeviceVaultPassphrase(firebaseUser.uid);
    }
    setVaultUnlocked(true);
    setHasGroqKeyInSession(Boolean(matchedData.hasGroqKeyInSession));
    setHasBuiltInAi(matchedData.hasBuiltInAi ?? true);
    void recordAudit(firebaseUser.uid, {
      category: 'auth',
      action: 'Vault Unlocked',
      details: 'Master Vault session unlocked in server memory.',
      status: 'success',
    });
  };

  const handleResetAndUnlockVault = async () => {
    if (!firebaseUser) return;
    const autoSecret = await deriveQuickVaultSecret(firebaseUser.uid);
    const res = await authFetch('/api/vault/setup', {
      method: 'POST',
      body: JSON.stringify({
        passphrase: autoSecret,
        timeoutMinutes: profile?.sessionTimeoutMinutes || 30,
      }),
    });
    const data = await readJsonSafe<{
      salt: string;
      verifier: string;
      hasBuiltInAi?: boolean;
      error?: string;
    }>(res);
    if (!res.ok) throw new Error(data.error || t.statuses.error);

    if (profile) {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        vaultSalt: data.salt,
        vaultVerifier: data.verifier,
        updatedAt: serverTimestamp(),
      });
      setProfile({ ...profile, vaultSalt: data.salt, vaultVerifier: data.verifier });
    } else {
      const freshProfile: UserVaultProfile = {
        uid: firebaseUser.uid,
        email: firebaseUser.email || 'user@emaktabnexus.uz',
        vaultSalt: data.salt,
        vaultVerifier: data.verifier,
        sessionTimeoutMinutes: 30,
        preferredLanguage: language,
      };
      await setDoc(doc(db, 'users', firebaseUser.uid), {
        ...freshProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setProfile(freshProfile);
    }

    // Clear legacy ciphertexts encrypted under the forgotten vault key so future logins never fail decrypting them
    const legacyAccounts = accounts.filter(
      (a) => a.rememberAccount || a.encryptedPassword !== 'ephemeral',
    );
    await Promise.all(
      legacyAccounts.map((acc) =>
        updateDoc(doc(db, 'users', firebaseUser.uid, 'accounts', acc.id), {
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
    if (legacyAccounts.length > 0) {
      setAccounts((prev) =>
        prev.map((acc) => ({
          ...acc,
          encryptedPassword: 'ephemeral',
          encryptionIv: 'ephemeral_iv',
          encryptionTag: 'ephemeral_tag',
          rememberAccount: false,
        })),
      );
      showToast('info', t.accounts.unrememberedBanner);
    }
    if (groqSettings) {
      await deleteDoc(doc(db, 'users', firebaseUser.uid, 'settings', 'groq')).catch(() => {});
      setGroqSettings(null);
      setHasGroqKeyInSession(false);
    }

    volatilePassphraseRef.current = autoSecret;
    saveDeviceVaultPassphrase(firebaseUser.uid, autoSecret);
    setRememberedVaultMode(firebaseUser.uid, 'auto');
    setVaultUnlocked(true);
    setHasBuiltInAi(data.hasBuiltInAi ?? true);
    void recordAudit(firebaseUser.uid, {
      category: 'security',
      action: 'Vault Reset & Unlocked',
      details: 'Re-initialized AES-256 vault in one-click recovery mode.',
      status: 'warning',
    });
  };

  const handleLockVault = async () => {
    volatilePassphraseRef.current = null;
    if (firebaseUser) {
      setRememberedVaultMode(firebaseUser.uid, 'manual');
      clearDeviceVaultPassphrase(firebaseUser.uid);
    }
    await authFetch('/api/vault/lock', { method: 'POST' }).catch(() => {});
    setVaultUnlocked(false);
    setHasGroqKeyInSession(false);
    setSessions({});
    setBatchJob(null);
    if (firebaseUser) {
      void recordAudit(firebaseUser.uid, {
        category: 'security',
        action: 'Vault Locked',
        details: 'Vault locked manually; isolated browser contexts terminated.',
        status: 'info',
      });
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
          label: input.label,
          username: input.username,
          encryptedPassword,
          encryptionIv,
          encryptionTag,
          rememberAccount: input.rememberAccount,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(docRef, {
          ownerId: firebaseUser.uid,
          label: input.label,
          username: input.username,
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
      label: input.label,
      username: input.username,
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
      accountLabel: input.label,
      category: 'vault',
      action: existing ? 'Account Updated' : 'Account Added',
      details: `${input.username} saved (${input.rememberAccount ? 'AES-256 encrypted' : 'session-only password'}).`,
      status: 'success',
    });
    showToast('success', `${input.label} · ${t.accounts.saveAccount}`);
  };

  const handleDeleteAccount = async (account: EmaktabAccount) => {
    if (!firebaseUser) return;
    await authFetch(`/api/sessions/${account.id}/stop`, { method: 'POST' }).catch(() => {});
    try {
      await deleteDoc(doc(db, 'users', firebaseUser.uid, 'accounts', account.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/accounts/${account.id}`);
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
    const data = await readJsonSafe<{ session: SessionSnapshot; error?: string }>(res);
    if (!res.ok) {
      showToast('error', data.error || t.statuses.error);
      await recordAudit(firebaseUser.uid, {
        accountId: account.id,
        accountLabel: account.label,
        category: 'browser',
        action: 'Connection Failed',
        details: data.error || 'Browser connection error.',
        status: 'error',
      });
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
        lastLoginAt: snap.lastLoginAt || account.lastLoginAt || '',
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
    await authFetch(`/api/sessions/${account.id}/stop`, { method: 'POST' });
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid, 'accounts', account.id), {
        lastStatus: 'disconnected',
        lastUrl: (account.lastUrl || '').slice(0, 500),
        lastLoginAt: account.lastLoginAt || '',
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
        throw new Error(encData.error || `${item.username}: ${t.statuses.error}`);
      }

      const docRef = doc(db, 'users', firebaseUser.uid, 'accounts', accountId);
      try {
        await setDoc(docRef, {
          ownerId: firebaseUser.uid,
          label: item.label,
          username: item.username,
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
        label: item.label,
        username: item.username,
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
      ...next,
      ownerId: firebaseUser.uid,
    };
    try {
      await setDoc(doc(db, 'users', firebaseUser.uid, 'settings', 'scheduler'), {
        ...cleanNext,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/settings/scheduler`);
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
    });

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
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `users/${firebaseUser.uid}/settings/automation`,
      );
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
    await authFetch('/api/vault/timeout', {
      method: 'POST',
      body: JSON.stringify({ timeoutMinutes: minutes }),
    });
    setProfile({ ...profile, sessionTimeoutMinutes: minutes });
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        sessionTimeoutMinutes: minutes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
    }
    await recordAudit(firebaseUser.uid, {
      category: 'security',
      action: 'Session Timeout Updated',
      details: `Auto-expiration set to ${minutes} minutes.`,
      status: 'info',
    });
    showToast('success', `${minutes} ${t.securitySettings.minutesUnit}`);
  };

  const handleChangePassphrase = async (currentPassphrase: string, newPassphrase: string) => {
    if (!firebaseUser || !profile) return;
    const res = await authFetch('/api/vault/change-passphrase', {
      method: 'POST',
      body: JSON.stringify({
        currentPassphrase,
        newPassphrase,
        vaultSalt: profile.vaultSalt,
        vaultVerifier: profile.vaultVerifier,
        timeoutMinutes: profile.sessionTimeoutMinutes,
        accounts: accounts.map((a) => ({
          id: a.id,
          rememberAccount: a.rememberAccount,
          encryptedPassword: a.encryptedPassword,
          encryptionIv: a.encryptionIv,
          encryptionTag: a.encryptionTag,
        })),
        groqSettings: groqSettings
          ? {
              encryptedApiKey: groqSettings.encryptedApiKey,
              keyIv: groqSettings.keyIv,
              keyTag: groqSettings.keyTag,
            }
          : null,
      }),
    });
    const data = await readJsonSafe<{
      salt: string;
      verifier: string;
      reencryptedAccounts?: Array<{
        id: string;
        encryptedPassword: string;
        encryptionIv: string;
        encryptionTag: string;
      }>;
      reencryptedGroq?: {
        encryptedApiKey: string;
        keyIv: string;
        keyTag: string;
      } | null;
      error?: string;
    }>(res);
    if (!res.ok) throw new Error(data.error || t.auth.wrongPassphrase);

    await updateDoc(doc(db, 'users', firebaseUser.uid), {
      vaultSalt: data.salt,
      vaultVerifier: data.verifier,
      updatedAt: serverTimestamp(),
    });
    volatilePassphraseRef.current = newPassphrase;
    if (getDeviceVaultPassphrase(firebaseUser.uid)) {
      saveDeviceVaultPassphrase(firebaseUser.uid, newPassphrase);
    }
    setProfile({ ...profile, vaultSalt: data.salt, vaultVerifier: data.verifier });

    for (const reenc of data.reencryptedAccounts || []) {
      const target = accounts.find((a) => a.id === reenc.id);
      if (!target) continue;
      await updateDoc(doc(db, 'users', firebaseUser.uid, 'accounts', reenc.id), {
        label: target.label,
        username: target.username,
        encryptedPassword: reenc.encryptedPassword,
        encryptionIv: reenc.encryptionIv,
        encryptionTag: reenc.encryptionTag,
        rememberAccount: target.rememberAccount,
        updatedAt: serverTimestamp(),
      });
    }
    setAccounts((prev) =>
      prev.map((a) => {
        const match = (data.reencryptedAccounts || []).find(
          (r: { id: string }) => r.id === a.id,
        );
        return match
          ? {
              ...a,
              encryptedPassword: match.encryptedPassword,
              encryptionIv: match.encryptionIv,
              encryptionTag: match.encryptionTag,
            }
          : a;
      }),
    );

    if (data.reencryptedGroq && groqSettings) {
      const nextGroq: GroqSettings = {
        ...groqSettings,
        encryptedApiKey: data.reencryptedGroq.encryptedApiKey,
        keyIv: data.reencryptedGroq.keyIv,
        keyTag: data.reencryptedGroq.keyTag,
      };
      await setDoc(doc(db, 'users', firebaseUser.uid, 'settings', 'groq'), {
        ...nextGroq,
        updatedAt: serverTimestamp(),
      });
      setGroqSettings(nextGroq);
    }

    await recordAudit(firebaseUser.uid, {
      category: 'security',
      action: 'Master Passphrase Rotated',
      details: 'Re-encrypted all stored vault secrets with a new scrypt + AES-256 key.',
      status: 'success',
    });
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
  };

  const handleBrowseGrades = async (id: string) => {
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
  };

  const handleInspectLogin = async (id: string) => {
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
          lastLoginAt: snap.lastLoginAt || '',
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
  };

  const handleSolveCaptcha = async (id: string) => {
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
  };

  const handlePauseSession = async (id: string) => {
    const res = await authFetch(`/api/sessions/${id}/pause`, { method: 'POST' });
    const data = await readJsonSafe<{ session?: SessionSnapshot }>(res);
    if (res.ok && data.session) {
      setSessions((prev) => ({ ...prev, [id]: data.session! }));
    }
  };

  const handleResumeSession = async (id: string) => {
    const res = await authFetch(`/api/sessions/${id}/resume`, { method: 'POST' });
    const data = await readJsonSafe<{ session?: SessionSnapshot }>(res);
    if (res.ok && data.session) {
      setSessions((prev) => ({ ...prev, [id]: data.session! }));
    }
  };

  const handleBatchControl = async (action: 'pause' | 'resume' | 'stop') => {
    const res = await authFetch(`/api/batch/${action}`, { method: 'POST' });
    const data = await readJsonSafe<{ job?: BatchLoginJob }>(res);
    if (res.ok && data.job) {
      setBatchJob(data.job);
    }
  };

  const handleRunControl = async (runId: string, action: 'pause' | 'resume' | 'stop') => {
    const res = await authFetch(`/api/ai/runs/${runId}/${action}`, { method: 'POST' });
    const data = await readJsonSafe<{ run?: ExecutionRunState }>(res);
    if (res.ok && data.run) {
      const updated = data.run;
      setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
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
        needsSetup={Boolean(firebaseUser && !profile)}
        language={language}
        onChangeLanguage={(lang) => void handleChangeLanguage(lang)}
        t={t}
        rememberedGoogle={rememberedGoogle}
        rememberedLogin={rememberedLogin}
        onGoogleSignIn={handleGoogleSignIn}
        onForgetRememberedGoogle={handleForgetRememberedGoogle}
        onEmailSignIn={handleEmailSignIn}
        onEmailRegister={handleEmailRegister}
        onCreateVault={(p, rem) => handleCreateVault(p, 'manual', rem)}
        onQuickCreateVault={handleQuickCreateVault}
        onUnlockVault={handleUnlockVault}
        onResetVault={handleResetAndUnlockVault}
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
    <div className="min-h-screen text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-sm lg:hidden"
        />
      )}

      {/* Sticky Full-Height Sidebar (256px Desktop + Mobile Slide-over) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[256px] shrink-0 bg-[#090D17]/95 backdrop-blur-xl border-r border-white/[0.07] flex flex-col transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 via-blue-600 to-blue-700 border border-blue-400/40 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_0_20px_rgba(59,130,246,0.4)] shrink-0">
              <Shield className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="font-display text-sm font-bold tracking-tight text-white truncate">
              {t.brandName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {(['operations', 'config'] as const).map((grp) => (
            <div key={grp} className="space-y-1">
              {grp === 'config' && <div className="mx-2 mb-2.5 border-t border-white/[0.06]" />}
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
                      className={`group relative w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
                        active
                          ? isAiTab
                            ? 'bg-gradient-to-r from-violet-500/18 to-violet-500/5 text-violet-100 border border-violet-500/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                            : 'bg-gradient-to-r from-blue-500/18 to-blue-500/5 text-blue-100 border border-blue-500/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                          : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            active
                              ? isAiTab
                                ? 'text-violet-400'
                                : 'text-blue-400'
                              : 'text-slate-500 group-hover:text-slate-300'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'live_browser' && activeSessionsCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 font-mono text-[10px] font-semibold text-emerald-300 tabular-nums shrink-0">
                          {activeSessionsCount}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="p-3.5 border-t border-white/[0.07] space-y-2 shrink-0 bg-[#070A12]">
          <div className="px-2 py-1 rounded-lg bg-white/[0.025] border border-white/[0.05] text-[11px] text-slate-300 truncate font-medium">
            {formatAccountHandle(firebaseUser.email) || firebaseUser.displayName}
          </div>
          <button
            type="button"
            onClick={() => void handleLockVault()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl nexus-btn-ghost text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">{t.auth.lockVaultBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-transparent hover:bg-rose-500/10 border border-white/[0.06] hover:border-rose-500/30 text-xs font-medium text-slate-400 hover:text-rose-200 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="truncate">{t.auth.signOutAndSwitch}</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-4 px-5 sm:px-6 border-b border-white/[0.07] bg-[#060910]/85 backdrop-blur-xl">
          {/* Zone 1: Mobile Menu + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-[#0D121E] border border-white/[0.08] text-slate-300 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs whitespace-nowrap truncate">
              <span className="text-slate-500 hidden sm:inline font-medium">{t.brandName}</span>
              <span aria-hidden="true" className="text-slate-600 hidden sm:inline">
                /
              </span>
              <span className="font-semibold text-white">{activeNavLabel}</span>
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
                  ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                  : 'bg-blue-500/12 border-blue-500/30 text-blue-300 hover:bg-blue-500/20'
              }`}
            >
              <Zap className="w-3 h-3 shrink-0" />
              <span>{automationSettings.speedMultiplier}x</span>
            </button>

            <div className="flex items-center gap-0.5 p-1 bg-[#0C111C] border border-white/[0.08] rounded-lg shrink-0">
              {(['uz', 'en', 'ru'] as Language[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => void handleChangeLanguage(lang)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    language === lang
                      ? 'bg-blue-600 text-white shadow-[0_0_10px_rgba(37,99,235,0.4)]'
                      : 'text-slate-400 hover:text-slate-100'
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
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                splitDockOpen
                  ? 'bg-violet-600 text-white shadow-[0_0_16px_rgba(124,58,237,0.45)]'
                  : 'nexus-btn-ghost text-slate-200'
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
              className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-4 shadow-lg backdrop-blur-md ${
                toast.type === 'error'
                  ? 'bg-rose-500/12 border-rose-500/35 text-rose-200'
                  : toast.type === 'success'
                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                    : 'bg-blue-500/12 border-blue-500/35 text-blue-200'
              }`}
            >
              <span className="font-medium">{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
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
              sessionTimeoutMinutes={profile?.sessionTimeoutMinutes || 30}
              automationSettings={automationSettings}
              onSaveAutomationSettings={handleSaveAutomationSettings}
              onOpenApiSettings={() => setSection('api_settings')}
              onUpdateTimeout={handleUpdateTimeout}
              onChangePassphrase={handleChangePassphrase}
              onLockVault={handleLockVault}
              onLogout={handleLogout}
            />
          )}

          {/* Optional Dual-Window Split Dock: LIVE BROWSER ACTIVITY + AI EXECUTION CENTER */}
          {splitDockOpen && (
            <section className="pt-6 border-t border-white/[0.07] grid grid-cols-1 xl:grid-cols-2 gap-6">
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
