import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { Language } from '../types/nexus.ts';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const googleAuthProvider = new GoogleAuthProvider();

void setPersistence(auth, browserLocalPersistence).catch(() => {});

const GOOGLE_MEMORY_KEY = 'nexus_remembered_google_account';
const LOGIN_MEMORY_KEY = 'nexus_remembered_login_account';
const VAULT_MODE_PREFIX = 'nexus_vault_mode_';
const DEVICE_VAULT_PREFIX = 'nexus_device_vault_';
const SYNTHETIC_LOGIN_DOMAIN = 'user.emaktabnexus.uz';

export interface RememberedGoogleAccount {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  lastSignedInAt: string;
}

export interface RememberedLoginAccount {
  loginInput: string;
  resolvedEmail: string;
  displayName: string;
  lastSignedInAt: string;
}

export function getRememberedGoogleAccount(): RememberedGoogleAccount | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GOOGLE_MEMORY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedGoogleAccount>;
    if (!parsed.email || typeof parsed.email !== 'string') return null;
    return {
      uid: typeof parsed.uid === 'string' ? parsed.uid : '',
      email: parsed.email,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : parsed.email,
      photoURL: typeof parsed.photoURL === 'string' ? parsed.photoURL : '',
      lastSignedInAt: typeof parsed.lastSignedInAt === 'string' ? parsed.lastSignedInAt : '',
    };
  } catch {
    return null;
  }
}

export function saveRememberedGoogleAccount(user: User): RememberedGoogleAccount | null {
  if (typeof window === 'undefined' || !user.email) return null;
  const isGoogle = user.providerData?.some((p) => p.providerId === 'google.com');
  if (!isGoogle) return null;

  const entry: RememberedGoogleAccount = {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName || user.email.split('@')[0] || user.email,
    photoURL: user.photoURL || '',
    lastSignedInAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(GOOGLE_MEMORY_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
  return entry;
}

export function clearRememberedGoogleAccount(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(GOOGLE_MEMORY_KEY);
  } catch {
    // Ignore
  }
}

export function getRememberedLoginAccount(): RememberedLoginAccount | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOGIN_MEMORY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedLoginAccount>;
    if (!parsed.loginInput || !parsed.resolvedEmail) return null;
    return {
      loginInput: parsed.loginInput,
      resolvedEmail: parsed.resolvedEmail,
      displayName: parsed.displayName || parsed.loginInput,
      lastSignedInAt: parsed.lastSignedInAt || '',
    };
  } catch {
    return null;
  }
}

export function saveRememberedLoginAccount(loginInput: string, user: User): void {
  if (typeof window === 'undefined' || !user.email) return;
  const cleanLabel = loginInput.trim() || formatAccountHandle(user.email);
  const entry: RememberedLoginAccount = {
    loginInput: cleanLabel,
    resolvedEmail: user.email,
    displayName: user.displayName || cleanLabel,
    lastSignedInAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(LOGIN_MEMORY_KEY, JSON.stringify(entry));
  } catch {
    // Ignore
  }
}

export function formatAccountHandle(email?: string | null): string {
  if (!email) return '';
  if (email.endsWith(`@${SYNTHETIC_LOGIN_DOMAIN}`)) {
    return email.slice(0, email.length - SYNTHETIC_LOGIN_DOMAIN.length - 1);
  }
  return email;
}

export function resolveAuthEmail(loginOrEmail: string): string {
  const trimmed = loginOrEmail.trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) {
    return trimmed.toLowerCase();
  }
  const normalized = trimmed.toLowerCase().replace(/[^a-z0-9._-]/g, '');
  if (normalized.length < 3) {
    throw new Error('INVALID_LOGIN_FORMAT');
  }
  return `${normalized}@${SYNTHETIC_LOGIN_DOMAIN}`;
}

export const signInWithGoogle = async (options?: {
  loginHint?: string;
  forceSelectAccount?: boolean;
}) => {
  const provider = new GoogleAuthProvider();
  const customParams: Record<string, string> = {};
  if (options?.loginHint) {
    customParams.login_hint = options.loginHint;
  }
  if (options?.forceSelectAccount) {
    customParams.prompt = 'select_account';
  }
  if (Object.keys(customParams).length > 0) {
    provider.setCustomParameters(customParams);
  }
  const cred = await signInWithPopup(auth, provider);
  saveRememberedGoogleAccount(cred.user);
  return cred;
};

export const signInWithEmailOrLogin = async (loginOrEmail: string, password: string) => {
  const email = resolveAuthEmail(loginOrEmail);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  saveRememberedLoginAccount(loginOrEmail, cred.user);
  return cred;
};

export function getRememberedVaultMode(uid: string): 'auto' | 'manual' {
  if (typeof window === 'undefined' || !uid) return 'manual';
  try {
    return window.localStorage.getItem(`${VAULT_MODE_PREFIX}${uid}`) === 'auto' ? 'auto' : 'manual';
  } catch {
    return 'manual';
  }
}

export function setRememberedVaultMode(uid: string, mode: 'auto' | 'manual'): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${VAULT_MODE_PREFIX}${uid}`, mode);
  } catch {
    // Ignore storage errors
  }
}

export function getDeviceVaultPassphrase(uid: string): string | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const val = window.localStorage.getItem(`${DEVICE_VAULT_PREFIX}${uid}`);
    return val && val.length >= 8 ? val : null;
  } catch {
    return null;
  }
}

export function saveDeviceVaultPassphrase(uid: string, passphrase: string): void {
  if (typeof window === 'undefined' || !uid || !passphrase) return;
  try {
    window.localStorage.setItem(`${DEVICE_VAULT_PREFIX}${uid}`, passphrase);
  } catch {
    // Ignore storage errors
  }
}

export function clearDeviceVaultPassphrase(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(`${DEVICE_VAULT_PREFIX}${uid}`);
  } catch {
    // Ignore storage errors
  }
}

export async function deriveQuickVaultSecret(uid: string, secret = 'google-quick-vault'): Promise<string> {
  const input = `emaktab-nexus-vault-v1:${uid}:${secret}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
    const hex = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `nxv1_${hex.slice(0, 48)}`;
  }
  return `nxv1_${uid.slice(0, 16)}_${secret.slice(0, 16)}_fallback`;
}

export const registerWithEmailOrLogin = async (
  loginOrEmail: string,
  password: string,
  displayName?: string,
) => {
  const email = resolveAuthEmail(loginOrEmail);
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const label = (displayName || '').trim() || loginOrEmail.trim();
    if (label) {
      await updateProfile(cred.user, { displayName: label }).catch(() => {});
    }
    if (!email.endsWith(`@${SYNTHETIC_LOGIN_DOMAIN}`)) {
      await sendEmailVerification(cred.user).catch(() => {});
    }
    saveRememberedLoginAccount(loginOrEmail, cred.user);
    return cred;
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/email-already-in-use') {
      try {
        const existingCred = await signInWithEmailAndPassword(auth, email, password);
        saveRememberedLoginAccount(loginOrEmail, existingCred.user);
        return existingCred;
      } catch {
        const mismatchErr = new Error('EXISTING_ACCOUNT_WRONG_PASSWORD') as Error & { code?: string };
        mismatchErr.code = 'auth/existing-account-wrong-password';
        throw mismatchErr;
      }
    }
    throw err;
  }
};

export function createFormattedAuthError(err: unknown, lang: Language): Error & { code?: string } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const error = new Error(formatFirebaseAuthError(err, lang)) as Error & { code?: string };
  if (code) error.code = code;
  return error;
}

export function formatFirebaseAuthError(err: unknown, lang: Language): string {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  if (rawMessage === 'INVALID_LOGIN_FORMAT' || code === 'auth/invalid-email') {
    if (lang === 'uz') {
      return 'Login kamida 3 ta lotin harf/raqamdan iborat bo‘lishi yoki to‘g‘ri email manzili kiritilishi kerak.';
    }
    if (lang === 'ru') {
      return 'Введите корректный email или логин минимум из 3 латинских символов/цифр.';
    }
    return 'Enter a valid email address or a login of at least 3 letters/digits.';
  }

  if (code === 'auth/operation-not-allowed') {
    if (lang === 'uz') {
      return 'Firebase Console’da Email/Password usuli hali yoqilmagan. Authentication → Sign-in method → Email/Password bo‘limini yoqing yoki Google orqali kiring.';
    }
    if (lang === 'ru') {
      return 'Вход по логину/паролю ещё не включён в Firebase Console. Включите Email/Password в Authentication → Sign-in method или войдите через Google.';
    }
    return 'Email/Password sign-in is not enabled yet in Firebase Console. Enable Email/Password under Authentication → Sign-in method, or sign in with Google.';
  }

  if (code === 'auth/existing-account-wrong-password' || rawMessage === 'EXISTING_ACCOUNT_WRONG_PASSWORD') {
    if (lang === 'uz') {
      return 'Bu login/email bilan hisob allaqachon bor, lekin kiritilgan parol boshqa. «Kirish» yorlig‘ida to‘g‘ri parolni kiriting.';
    }
    if (lang === 'ru') {
      return 'Аккаунт с этим логином/email уже существует, но указан другой пароль. Войдите через «Вход».';
    }
    return 'An account with this login/email already exists, but the password differs. Sign in with the existing password.';
  }

  if (code === 'auth/email-already-in-use') {
    if (lang === 'uz') {
      return 'Bu login yoki email bilan hisob allaqachon yaratilgan. «Kirish» yorlig‘iga o‘tib parolingiz bilan kiring.';
    }
    if (lang === 'ru') {
      return 'Аккаунт с этим логином/email уже существует. Переключитесь на «Вход».';
    }
    return 'An account with this login or email already exists. Switch to Sign In.';
  }

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    if (lang === 'uz') return 'Login/email yoki parol noto‘g‘ri.';
    if (lang === 'ru') return 'Неверный логин/email или пароль.';
    return 'Incorrect login/email or password.';
  }

  if (code === 'auth/weak-password') {
    if (lang === 'uz') return 'Parol juda oddiy — kamida 6 ta belgi kiriting.';
    if (lang === 'ru') return 'Слишком слабый пароль — минимум 6 символов.';
    return 'Password is too weak — use at least 6 characters.';
  }

  if (code === 'auth/too-many-requests') {
    if (lang === 'uz') return 'Juda ko‘p urinish. Bir necha daqiqadan so‘ng qayta urinib ko‘ring.';
    if (lang === 'ru') return 'Слишком много попыток. Попробуйте через пару минут.';
    return 'Too many attempts. Please wait a moment and try again.';
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    if (lang === 'uz') return 'Google kirish oynasi yopildi. Qayta urinib ko‘ring.';
    if (lang === 'ru') return 'Окно входа Google было закрыто. Попробуйте ещё раз.';
    return 'Google sign-in popup was closed. Please try again.';
  }

  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    if (lang === 'uz') {
      return `Ushbu domen (${host || 'joriy manzil'}) Firebase Console’da ruxsat etilgan domenlarga qo‘shilmagan. Authentication → Settings → Authorized domains bo‘limiga "${host}" ni qo‘shing yoki «Login / Parol» orqali kiring.`;
    }
    if (lang === 'ru') {
      return `Домен (${host || 'текущий адрес'}) не добавлен в разрешённые в Firebase Console. Добавьте "${host}" в Authentication → Settings → Authorized domains или войдите через «Логин / Пароль».`;
    }
    return `Domain (${host || 'current host'}) is not in Firebase Authorized domains. Add "${host}" under Authentication → Settings → Authorized domains, or use Login / Password.`;
  }

  return rawMessage || 'Authentication failed.';
}

export const signOutFirebase = () => signOut(auth);

export function isFirestoreOfflineError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code === 'unavailable' ||
    code.endsWith('/unavailable') ||
    msg.includes('the client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('network error') ||
    msg.includes('failed to get document because the client is offline')
  );
}

export async function reconnectFirestoreNetwork(): Promise<void> {
  await enableNetwork(db).catch(() => {});
}

export async function runFirestoreWithRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 2,
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastErr = err;
      if (!isFirestoreOfflineError(err) || attempt === maxRetries) {
        throw err;
      }
      await reconnectFirestoreNetwork();
      await new Promise((resolve) => setTimeout(resolve, 650 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export function getFirestoreOfflineMessage(lang: Language): string {
  if (lang === 'uz') {
    return 'Cloud Firestore bazasiga ulanib bo‘lmadi. Internet aloqasi yoki brauzer kengaytmalarini tekshirib, «Qayta ulanish» tugmasini bosing.';
  }
  if (lang === 'ru') {
    return 'Не удалось подключиться к базе Cloud Firestore. Проверьте интернет или блокировщики в браузере и нажмите «Повторить».';
  }
  return 'Could not reach Cloud Firestore backend. Check your connection or browser privacy blockers and click Retry.';
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await runFirestoreWithRetry(() => getDocFromServer(doc(db, 'test', 'connection')), 1);
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      console.error('Firestore client is offline. Check Firebase configuration.');
    }
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

type VaultRecoveryHandler = () => Promise<boolean>;

let vaultRecoveryHandler: VaultRecoveryHandler | null = null;
let inFlightVaultRecovery: Promise<boolean> | null = null;

export function registerVaultRecoveryHandler(handler: VaultRecoveryHandler | null): void {
  vaultRecoveryHandler = handler;
}

async function attemptVaultRecovery(): Promise<boolean> {
  if (!vaultRecoveryHandler) return false;
  if (!inFlightVaultRecovery) {
    inFlightVaultRecovery = vaultRecoveryHandler().finally(() => {
      inFlightVaultRecovery = null;
    });
  }
  return inFlightVaultRecovery;
}

function isWarmupSplashHtml(contentType: string | null, bodyText: string): boolean {
  const lowerCt = (contentType || '').toLowerCase();
  const trimmed = bodyText.trim().toLowerCase();
  return (
    (lowerCt.includes('text/html') || trimmed.startsWith('<!doctype') || trimmed.startsWith('<html')) &&
    (bodyText.includes('Starting Server') || bodyText.includes('color-scheme: light dark'))
  );
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const isApi = input.startsWith('/api/');
  const maxAttempts = isApi ? 10 : 1;
  const retryDelays = [1000, 1500, 2000, 2000, 2500, 2500, 3000, 3000, 3000];

  let res: Response | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      res = await fetch(input, { ...init, headers });
    } catch (err) {
      if (isApi && attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt] || 2000));
        continue;
      }
      throw err;
    }

    const ct = res.headers.get('content-type');
    const shouldInspectWarmup =
      isApi &&
      (res.status === 502 ||
        res.status === 503 ||
        res.status === 504 ||
        (ct !== null && ct.toLowerCase().includes('text/html')));

    if (shouldInspectWarmup && attempt < maxAttempts - 1) {
      const peek = await res.clone().text().catch(() => '');
      if (
        res.status === 502 ||
        res.status === 503 ||
        res.status === 504 ||
        isWarmupSplashHtml(ct, peek)
      ) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt] || 2000));
        continue;
      }
    }
    break;
  }

  if (!res) {
    res = await fetch(input, { ...init, headers });
  }

  if (
    isApi &&
    res.status === 423 &&
    !input.startsWith('/api/vault/unlock') &&
    !input.startsWith('/api/vault/setup')
  ) {
    const recovered = await attemptVaultRecovery();
    if (recovered) {
      return fetch(input, { ...init, headers });
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nexus:vault-locked'));
    }
  }

  return res;
}

export async function readJsonSafe<T = Record<string, unknown>>(res: Response): Promise<T> {
  const raw = await res.text();
  if (!raw) {
    return {} as T;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    if (isWarmupSplashHtml(res.headers.get('content-type'), raw)) {
      throw new Error('Server is restarting or warming up — please try again in a few seconds.');
    }
    const cleanSnippet = raw
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
    throw new Error(
      `HTTP ${res.status}: ${cleanSnippet || res.statusText || 'Non-JSON server response'}`,
    );
  }
}
