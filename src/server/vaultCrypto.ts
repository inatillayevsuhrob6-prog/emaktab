import crypto from 'node:crypto';

export interface VaultSession {
  uid: string;
  key: Buffer;
  unlockedAt: number;
  lastActiveAt: number;
  expiresAt: number;
  timeoutMinutes: number;
  groqApiKey?: string;
}

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  tag: string;
}

const vaultSessions = new Map<string, VaultSession>();

export function deriveKeyFromPassphrase(passphrase: string, saltHex: string): Buffer {
  const saltBuf = Buffer.from(saltHex, 'hex');
  return crypto.scryptSync(passphrase, saltBuf, 32, { N: 16384, r: 8, p: 1 });
}

export function computeVerifier(key: Buffer): string {
  return crypto
    .createHmac('sha256', key)
    .update('emaktab-nexus-vault-verifier-v1')
    .digest('hex');
}

export function createVaultSetupMaterial(passphrase: string): {
  salt: string;
  verifier: string;
  key: Buffer;
} {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = deriveKeyFromPassphrase(passphrase, salt);
  const verifier = computeVerifier(key);
  return { salt, verifier, key };
}

export function verifyPassphrase(passphrase: string, saltHex: string, expectedVerifierHex: string): Buffer | null {
  const candidateKey = deriveKeyFromPassphrase(passphrase, saltHex);
  const candidateVerifier = computeVerifier(candidateKey);
  const a = Buffer.from(candidateVerifier, 'hex');
  const b = Buffer.from(expectedVerifierHex, 'hex');
  if (a.length !== b.length) {
    candidateKey.fill(0);
    return null;
  }
  if (!crypto.timingSafeEqual(a, b)) {
    candidateKey.fill(0);
    return null;
  }
  return candidateKey;
}

export function openVaultSession(uid: string, key: Buffer, timeoutMinutes = 1440): VaultSession {
  const existing = vaultSessions.get(uid);
  if (existing) {
    existing.key.fill(0);
  }
  const safeTimeout = Math.min(1440, Math.max(15, Math.round(timeoutMinutes || 1440)));
  const now = Date.now();
  const session: VaultSession = {
    uid,
    key,
    unlockedAt: now,
    lastActiveAt: now,
    expiresAt: now + safeTimeout * 60 * 1000,
    timeoutMinutes: safeTimeout,
  };
  vaultSessions.set(uid, session);
  return session;
}

export function touchVaultSession(uid: string): void {
  const session = vaultSessions.get(uid);
  if (!session) return;
  const now = Date.now();
  session.lastActiveAt = now;
  session.expiresAt = now + session.timeoutMinutes * 60 * 1000;
}

export function getVaultSession(uid: string): VaultSession | null {
  const session = vaultSessions.get(uid);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    lockVaultSession(uid);
    return null;
  }
  session.lastActiveAt = Date.now();
  session.expiresAt = session.lastActiveAt + session.timeoutMinutes * 60 * 1000;
  return session;
}

export function updateVaultTimeout(uid: string, timeoutMinutes: number): VaultSession | null {
  const session = getVaultSession(uid);
  if (!session) return null;
  const safeTimeout = Math.min(1440, Math.max(15, Math.round(timeoutMinutes)));
  session.timeoutMinutes = safeTimeout;
  session.expiresAt = Date.now() + safeTimeout * 60 * 1000;
  return session;
}

export function setSessionGroqKey(uid: string, apiKey: string | undefined): void {
  const session = vaultSessions.get(uid);
  if (session) {
    session.groqApiKey = apiKey;
  }
}

export function lockVaultSession(uid: string): void {
  const session = vaultSessions.get(uid);
  if (session) {
    session.key.fill(0);
    session.groqApiKey = undefined;
    vaultSessions.delete(uid);
  }
}

export function encryptWithKey(plaintext: string, key: Buffer): EncryptedPayload {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  };
}

export function decryptWithKey(payload: EncryptedPayload, key: Buffer): string {
  const iv = Buffer.from(payload.iv, 'base64');
  const tag = Buffer.from(payload.tag, 'base64');
  const data = Buffer.from(payload.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function sweepExpiredVaultSessions(
  onExpire: (uid: string) => void,
  isUidActive?: (uid: string) => boolean,
): void {
  const now = Date.now();
  for (const [uid, session] of vaultSessions.entries()) {
    if (isUidActive && isUidActive(uid)) {
      session.lastActiveAt = now;
      session.expiresAt = now + session.timeoutMinutes * 60 * 1000;
      continue;
    }
    if (now > session.expiresAt) {
      lockVaultSession(uid);
      onExpire(uid);
    }
  }
}
