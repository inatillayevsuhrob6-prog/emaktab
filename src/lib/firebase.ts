import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const signOutFirebase = () => signOut(auth);

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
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
