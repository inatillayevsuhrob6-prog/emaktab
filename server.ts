import 'dotenv/config';
import express, { type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  requireFirebaseAuth,
  type AuthenticatedRequest,
} from './src/server/firebaseAdmin.ts';
import {
  createVaultSetupMaterial,
  decryptWithKey,
  encryptWithKey,
  getVaultSession,
  lockVaultSession,
  maskApiKey,
  openVaultSession,
  setSessionGroqKey,
  sweepExpiredVaultSessions,
  touchVaultSession,
  updateVaultTimeout,
  verifyPassphrase,
} from './src/server/vaultCrypto.ts';
import {
  browserManager,
  type PageInspectionResult,
  type SessionSnapshot,
} from './src/server/browserManager.ts';
import {
  GROQ_MODELS,
  generateCompletionReport,
  generateExecutionPlan,
  isBuiltInGeminiConfigured,
  readVerificationCodeWithGemini,
  testGroqConnection,
  type SafeActionType,
} from './src/server/groqService.ts';

const PORT = process.env.RENDER ? Number(process.env.PORT || 3000) : 3000;
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

process.on('uncaughtException', (err) => {
  console.error('[nexus] Uncaught exception (kept server alive):', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[nexus] Unhandled promise rejection (kept server alive):', reason);
});

// ============================================================================
// Live SSE Client Registry (Browser Activity + Vault + AI Execution Center)
// ============================================================================
const sseClients = new Map<string, Set<Response>>();

function sendSseEvent(uid: string, eventName: string, payload: unknown): void {
  const clients = sseClients.get(uid);
  if (!clients || clients.size === 0) return;
  const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of Array.from(clients)) {
    if (res.destroyed || res.writableEnded) {
      clients.delete(res);
      continue;
    }
    try {
      res.write(serialized);
    } catch {
      clients.delete(res);
    }
  }
}

browserManager.on('update', () => {});
browserManager.setCaptchaSolver(readVerificationCodeWithGemini);
const attachedUidListeners = new Set<string>();

function ensureBrowserListenerForUser(uid: string): void {
  if (attachedUidListeners.has(uid)) return;
  attachedUidListeners.add(uid);
  browserManager.on(`update:${uid}`, (snapshot: SessionSnapshot) => {
    sendSseEvent(uid, 'session:update', snapshot);
  });
}

setInterval(() => {
  sweepExpiredVaultSessions(
    (expiredUid) => {
      void browserManager.stopAllUserSessions(expiredUid);
    },
    (uid) => {
      const hasSse = (sseClients.get(uid)?.size || 0) > 0;
      const hasLiveBrowsers = browserManager
        .getUserSnapshots(uid)
        .some((s) => s.status !== 'disconnected');
      const hasScheduler = Boolean(armedSchedulers.get(uid)?.enabled);
      return hasSse || hasLiveBrowsers || hasScheduler;
    },
  );
}, 30000);

// ============================================================================
// Batch Queue (30+ Accounts) & Daily Auto-Login Scheduler
// ============================================================================
export interface EncryptedAccountInput {
  id: string;
  label: string;
  username: string;
  encryptedPassword: string;
  encryptionIv: string;
  encryptionTag: string;
}

export interface BatchJobItem {
  accountId: string;
  accountLabel: string;
  username: string;
  status: 'queued' | 'connecting' | 'connected' | 'requires_action' | 'error' | 'skipped';
  currentUrl: string;
  error: string | null;
  updatedAt: string;
  lastLoginAt?: string | null;
  portalLastActivityAt?: string | null;
  portalLastDevice?: string | null;
  portalDeviceType?: 'mobile' | 'desktop' | 'unknown';
  portalLoginSource?: string | null;
}

export interface BatchLoginJob {
  jobId: string;
  uid: string;
  trigger: 'manual' | 'daily_schedule';
  status: 'running' | 'paused' | 'completed' | 'stopped';
  speedMultiplier: number;
  elapsedMs: number;
  total: number;
  completed: number;
  succeeded: number;
  requiresAction: number;
  failed: number;
  activeAccountId: string | null;
  activeAccountLabel: string | null;
  visitFeedAfterLogin: boolean;
  keepContextsOpen: boolean;
  paused: boolean;
  stopped: boolean;
  startedAt: string;
  finishedAt: string | null;
  items: BatchJobItem[];
}

interface ArmedSchedulerConfig {
  uid: string;
  enabled: boolean;
  dailyTime: string;
  timezone: string;
  visitFeedAfterLogin: boolean;
  keepContextsOpen: boolean;
  lastRunDate: string;
  accounts: EncryptedAccountInput[];
}

export interface UserAutomationConfig {
  autoSolveCaptcha: boolean;
  captchaMaxAttempts: number;
  autoRefreshCaptchaOnRetry: boolean;
  autoBrowseGradesAfterLogin: boolean;
  speedMultiplier: number;
}

const DEFAULT_AUTOMATION_CONFIG: UserAutomationConfig = {
  autoSolveCaptcha: true,
  captchaMaxAttempts: 3,
  autoRefreshCaptchaOnRetry: true,
  autoBrowseGradesAfterLogin: true,
  speedMultiplier: 3,
};

const activeBatchJobs = new Map<string, BatchLoginJob>();
const armedSchedulers = new Map<string, ArmedSchedulerConfig>();
const userAutomationConfigs = new Map<string, UserAutomationConfig>();

function normalizeSpeed(val?: number): number {
  return Math.max(1, Math.min(5, Math.round(val ?? 3)));
}

function getUserAutomationConfig(uid: string): UserAutomationConfig {
  return userAutomationConfigs.get(uid) || DEFAULT_AUTOMATION_CONFIG;
}

function getZonedDateAndTime(timezone: string): { date: string; time: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return {
      date: `${map.year}-${map.month}-${map.day}`,
      time: `${map.hour === '24' ? '00' : map.hour}:${map.minute}`,
    };
  } catch {
    const now = new Date();
    return {
      date: now.toISOString().slice(0, 10),
      time: now.toISOString().slice(11, 16),
    };
  }
}

function startBatchLoginJob(params: {
  uid: string;
  trigger: 'manual' | 'daily_schedule';
  accounts: EncryptedAccountInput[];
  visitFeedAfterLogin: boolean;
  keepContextsOpen: boolean;
  speedMultiplier?: number;
}): BatchLoginJob | null {
  const session = getVaultSession(params.uid);
  if (!session) return null;

  const validAccounts = params.accounts.filter(
    (a) => a.encryptedPassword && a.encryptedPassword !== 'ephemeral',
  );
  if (validAccounts.length === 0) return null;

  const existing = activeBatchJobs.get(params.uid);
  if (existing && (existing.status === 'running' || existing.status === 'paused')) {
    existing.stopped = true;
    existing.paused = false;
    existing.status = 'stopped';
  }

  const autoCfgSnapshot = getUserAutomationConfig(params.uid);
  const speed = normalizeSpeed(params.speedMultiplier ?? autoCfgSnapshot.speedMultiplier);
  const workerCount = Math.min(validAccounts.length, speed);
  const jobStartMs = Date.now();

  const job: BatchLoginJob = {
    jobId: `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    uid: params.uid,
    trigger: params.trigger,
    status: 'running',
    speedMultiplier: speed,
    elapsedMs: 0,
    total: validAccounts.length,
    completed: 0,
    succeeded: 0,
    requiresAction: 0,
    failed: 0,
    activeAccountId: null,
    activeAccountLabel: null,
    visitFeedAfterLogin: params.visitFeedAfterLogin,
    keepContextsOpen: params.keepContextsOpen,
    paused: false,
    stopped: false,
    startedAt: new Date(jobStartMs).toISOString(),
    finishedAt: null,
    items: validAccounts.map((a) => ({
      accountId: a.id,
      accountLabel: a.label,
      username: a.username,
      status: 'queued',
      currentUrl: '',
      error: null,
      updatedAt: new Date().toISOString(),
    })),
  };

  activeBatchJobs.set(params.uid, job);
  sendSseEvent(params.uid, 'batch:update', job);

  void (async () => {
    let nextIdx = 0;

    const isCurrentJob = () => activeBatchJobs.get(params.uid) === job;

    const runWorker = async () => {
      while (true) {
        while (job.paused && !job.stopped && isCurrentJob()) {
          await new Promise((r) => setTimeout(r, 250));
        }
        if (!isCurrentJob()) break;

        const idx = nextIdx++;
        if (idx >= validAccounts.length) break;

        const acc = validAccounts[idx];
        const item = job.items[idx];

        if (job.stopped) {
          item.status = 'skipped';
          item.updatedAt = new Date().toISOString();
          continue;
        }

        const activeVault = getVaultSession(params.uid);
        if (!activeVault) {
          job.stopped = true;
          job.status = 'stopped';
          item.status = 'error';
          item.error = 'Security session expired — please refresh or sign in again.';
          item.updatedAt = new Date().toISOString();
          continue;
        }

        job.activeAccountId = acc.id;
        job.activeAccountLabel = acc.label;
        item.status = 'connecting';
        item.updatedAt = new Date().toISOString();
        job.elapsedMs = Date.now() - jobStartMs;
        if (isCurrentJob()) {
          sendSseEvent(params.uid, 'batch:update', job);
        }

        try {
          let plain: string;
          try {
            plain = decryptWithKey(
              {
                ciphertext: acc.encryptedPassword,
                iv: acc.encryptionIv,
                tag: acc.encryptionTag,
              },
              activeVault.key,
            );
          } catch {
            throw new Error(
              'Saved password could not be decrypted with the current vault key — please re-save this account password.',
            );
          }

          const liveCfg = getUserAutomationConfig(params.uid);
          const effectiveSpeed = normalizeSpeed(liveCfg.speedMultiplier ?? speed);
          let snap = await browserManager.connectAccount({
            uid: params.uid,
            accountId: acc.id,
            accountLabel: acc.label,
            username: acc.username,
            password: plain,
            visitFeedAfterLogin:
              params.visitFeedAfterLogin && liveCfg.autoBrowseGradesAfterLogin,
            autoSolveCaptcha: liveCfg.autoSolveCaptcha,
            captchaMaxAttempts: liveCfg.captchaMaxAttempts,
            autoRefreshCaptchaOnRetry: liveCfg.autoRefreshCaptchaOnRetry,
            speedMultiplier: effectiveSpeed,
          });
          plain = '';

          item.lastLoginAt = snap.lastLoginAt;
          item.portalLastActivityAt = snap.portalLastActivityAt;
          item.portalLastDevice = snap.portalLastDevice;
          item.portalDeviceType = snap.portalDeviceType;
          item.portalLoginSource = snap.portalLoginSource;

          if (snap.status === 'connected') {
            item.status = 'connected';
            item.currentUrl = snap.currentUrl;
            job.succeeded += 1;
            if (!params.keepContextsOpen) {
              snap = (await browserManager.archiveAndReleaseContext(params.uid, acc.id)) || snap;
            }
          } else if (snap.status === 'requires_action') {
            item.status = 'requires_action';
            item.currentUrl = snap.currentUrl;
            item.error = snap.currentOperation;
            job.requiresAction += 1;
          } else {
            item.status = 'error';
            item.currentUrl = snap.currentUrl;
            item.error = snap.lastError || snap.currentOperation;
            job.failed += 1;
          }
        } catch (err) {
          item.status = 'error';
          item.error = err instanceof Error ? err.message : 'Batch login error';
          job.failed += 1;
        }

        item.updatedAt = new Date().toISOString();
        job.completed += 1;
        job.elapsedMs = Date.now() - jobStartMs;
        const stillConnecting = job.items.find((it) => it.status === 'connecting');
        job.activeAccountId = stillConnecting?.accountId || null;
        job.activeAccountLabel = stillConnecting?.accountLabel || null;
        if (isCurrentJob()) {
          sendSseEvent(params.uid, 'batch:update', job);
        }

        const gapMs = speed >= 5 ? 0 : speed === 4 ? 20 : speed === 3 ? 60 : speed === 2 ? 120 : 220;
        if (gapMs > 0 && !job.stopped && isCurrentJob() && nextIdx < validAccounts.length) {
          await new Promise((r) => setTimeout(r, gapMs));
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    if (!isCurrentJob()) return;
    job.activeAccountId = null;
    job.activeAccountLabel = null;
    job.elapsedMs = Date.now() - jobStartMs;
    job.finishedAt = new Date().toISOString();
    if (!job.stopped) {
      job.status = 'completed';
    }
    sendSseEvent(params.uid, 'batch:update', job);
  })();

  return job;
}

setInterval(() => {
  for (const [uid, cfg] of armedSchedulers.entries()) {
    if (!cfg.enabled || cfg.accounts.length === 0) continue;
    const vault = getVaultSession(uid);
    if (!vault) continue;

    const { date, time } = getZonedDateAndTime(cfg.timezone);
    if (cfg.lastRunDate === date) continue;
    if (time < cfg.dailyTime) continue;

    const currentJob = activeBatchJobs.get(uid);
    if (currentJob && (currentJob.status === 'running' || currentJob.status === 'paused')) {
      continue;
    }

    cfg.lastRunDate = date;
    const job = startBatchLoginJob({
      uid,
      trigger: 'daily_schedule',
      accounts: cfg.accounts,
      visitFeedAfterLogin: cfg.visitFeedAfterLogin,
      keepContextsOpen: cfg.keepContextsOpen,
    });
    if (job) {
      sendSseEvent(uid, 'scheduler:triggered', {
        date,
        time,
        jobId: job.jobId,
        total: job.total,
      });
    }
  }
}, 25000);

// ============================================================================
// AI Execution Center Run Store
// ============================================================================
export type StepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
export type RunStatus =
  | 'planning'
  | 'awaiting_confirmation'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'stopped';

export interface ExecutionStepState {
  id: string;
  title: string;
  action: SafeActionType;
  target?: string;
  requiresConfirmation: boolean;
  rationale: string;
  status: StepStatus;
  output?: string;
  error?: string;
}

export interface ExecutionLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface ExecutionRunState {
  id: string;
  uid: string;
  accountId: string;
  accountLabel: string;
  username: string;
  prompt: string;
  model: string;
  language: 'uz' | 'en' | 'ru';
  summary: string;
  report: string;
  status: RunStatus;
  requiresConfirmation: boolean;
  steps: ExecutionStepState[];
  logs: ExecutionLogEntry[];
  startedAt: number;
  durationMs: number;
  paused: boolean;
  stopped: boolean;
  createdAt: string;
}

const executionRuns = new Map<string, ExecutionRunState>();

function getUserRuns(uid: string): ExecutionRunState[] {
  return Array.from(executionRuns.values())
    .filter((r) => r.uid === uid)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, 30);
}

function appendRunLog(
  run: ExecutionRunState,
  level: ExecutionLogEntry['level'],
  message: string,
): void {
  run.logs = [
    ...run.logs,
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      level,
      message,
    },
  ].slice(-180);
  run.durationMs = Date.now() - run.startedAt;
  sendSseEvent(run.uid, 'ai:update', run);
}

async function runExecutionSteps(
  run: ExecutionRunState,
  credentials?: {
    encryptedPassword?: string;
    encryptionIv?: string;
    encryptionTag?: string;
    ephemeralPassword?: string;
  },
): Promise<void> {
  const session = getVaultSession(run.uid);
  if (!session) {
    run.status = 'failed';
    appendRunLog(run, 'error', 'Vault is locked. Unlock vault before executing.');
    return;
  }

  run.status = 'running';
  run.startedAt = Date.now();
  appendRunLog(run, 'info', `Starting execution on "${run.accountLabel}" with ${run.model}.`);

  const observations: Array<{ step: string; action: string; data?: unknown; error?: string }> = [];

  for (const step of run.steps) {
    if (run.stopped) {
      step.status = 'skipped';
      continue;
    }

    while (run.paused && !run.stopped) {
      await new Promise((r) => setTimeout(r, 350));
    }
    if (run.stopped) {
      step.status = 'skipped';
      continue;
    }

    step.status = 'running';
    appendRunLog(run, 'info', `Running step: ${step.title}`);

    try {
      const snap = browserManager.getSessionSnapshot(run.uid, run.accountId);

      if (step.action === 'connect_account') {
        if (
          snap &&
          snap.status === 'connected' &&
          browserManager.hasLiveBrowserContext(run.uid, run.accountId)
        ) {
          step.status = 'completed';
          step.output = `Already connected at ${snap.currentUrl}`;
          appendRunLog(run, 'success', step.output);
          observations.push({
            step: step.title,
            action: step.action,
            data: { url: snap.currentUrl, alreadyConnected: true },
          });
          continue;
        }

        let plainPassword = credentials?.ephemeralPassword || '';
        if (
          !plainPassword &&
          credentials?.encryptedPassword &&
          credentials?.encryptedPassword !== 'ephemeral' &&
          credentials?.encryptionIv &&
          credentials?.encryptionTag
        ) {
          plainPassword = decryptWithKey(
            {
              ciphertext: credentials.encryptedPassword,
              iv: credentials.encryptionIv,
              tag: credentials.encryptionTag,
            },
            session.key,
          );
        }

        if (!plainPassword) {
          throw new Error(
            'Account password is required to connect this session. Connect from My Accounts or provide credentials.',
          );
        }

        const autoCfg = getUserAutomationConfig(run.uid);
        const resultSnap = await browserManager.connectAccount({
          uid: run.uid,
          accountId: run.accountId,
          accountLabel: run.accountLabel,
          username: run.username,
          password: plainPassword,
          visitFeedAfterLogin: autoCfg.autoBrowseGradesAfterLogin,
          autoSolveCaptcha: autoCfg.autoSolveCaptcha,
          captchaMaxAttempts: autoCfg.captchaMaxAttempts,
          autoRefreshCaptchaOnRetry: autoCfg.autoRefreshCaptchaOnRetry,
          speedMultiplier: autoCfg.speedMultiplier,
        });
        plainPassword = '';

        if (resultSnap.status === 'connected') {
          step.status = 'completed';
          step.output = `Authenticated at ${resultSnap.currentUrl}`;
          appendRunLog(run, 'success', step.output);
          observations.push({ step: step.title, action: step.action, data: { url: resultSnap.currentUrl } });
        } else if (resultSnap.status === 'requires_action') {
          step.status = 'failed';
          step.error = resultSnap.currentOperation;
          appendRunLog(
            run,
            'warning',
            `Paused for user verification: ${resultSnap.currentOperation}`,
          );
          observations.push({
            step: step.title,
            action: step.action,
            data: { status: resultSnap.status, operation: resultSnap.currentOperation },
          });
          run.status = 'failed';
          break;
        } else {
          throw new Error(resultSnap.lastError || resultSnap.currentOperation);
        }
      } else if (step.action === 'report_limitation') {
        step.status = 'completed';
        step.output = step.rationale;
        appendRunLog(run, 'warning', step.rationale);
        observations.push({ step: step.title, action: step.action, data: step.rationale });
      } else {
        // Actions requiring an active live browser context
        if (
          !snap ||
          snap.status === 'disconnected' ||
          !browserManager.hasLiveBrowserContext(run.uid, run.accountId)
        ) {
          throw new Error(
            'No active browser session for this account. Connect the account first.',
          );
        }
        if (snap.status === 'requires_action') {
          throw new Error(
            'Session requires CAPTCHA or 2FA completion in Live Browser Activity first.',
          );
        }

        let inspection: PageInspectionResult | null = null;
        let clickedText: string | null = null;

        if (step.action === 'open_dashboard') {
          const updated = await browserManager.navigateAllowedUrl(
            run.uid,
            run.accountId,
            'https://emaktab.uz/userfeed',
          );
          inspection = await browserManager.inspectCurrentPage(run.uid, run.accountId);
          step.output = `Opened ${updated?.currentUrl || 'eMaktab dashboard'}`;
        } else if (step.action === 'check_grades') {
          const res = await browserManager.clickVisibleLinkByKeywords(run.uid, run.accountId, [
            'baholar',
            'оценки',
            'marks',
            'grades',
            'diary',
            'kundalik',
            'дневник',
          ]);
          clickedText = res.clickedText;
          inspection = res.inspection;
          step.output = clickedText
            ? `Navigated to "${clickedText}" (${inspection?.tables.length || 0} tables found)`
            : 'Inspected current page (grades section extracted)';
        } else if (step.action === 'check_timetable') {
          const res = await browserManager.clickVisibleLinkByKeywords(run.uid, run.accountId, [
            'jadval',
            'dars jadvali',
            'расписание',
            'schedule',
            'timetable',
            'lessons',
            'урок',
            'dars',
          ]);
          clickedText = res.clickedText;
          inspection = res.inspection;
          step.output = clickedText
            ? `Navigated to "${clickedText}" (${inspection?.tables.length || 0} tables found)`
            : 'Inspected current page (timetable section extracted)';
        } else if (step.action === 'check_notifications') {
          const res = await browserManager.clickVisibleLinkByKeywords(run.uid, run.accountId, [
            'xabar',
            'bildirish',
            'yangilik',
            'лента',
            'уведомл',
            'сообщ',
            'notifications',
            'messages',
            'userfeed',
            'feed',
            'chat',
          ]);
          clickedText = res.clickedText;
          inspection = res.inspection;
          step.output = clickedText
            ? `Opened "${clickedText}"`
            : 'Checked visible feed and notification blocks on current page';
        } else if (step.action === 'click_navigation_link' && step.target) {
          const res = await browserManager.clickVisibleLinkByKeywords(run.uid, run.accountId, [
            step.target,
          ]);
          clickedText = res.clickedText;
          inspection = res.inspection;
          step.output = clickedText
            ? `Clicked "${clickedText}"`
            : `Link "${step.target}" was not found on current page`;
        } else {
          inspection = await browserManager.inspectCurrentPage(run.uid, run.accountId);
          step.output = `Inspected ${inspection?.url || snap.currentUrl}`;
        }

        step.status = 'completed';
        appendRunLog(run, 'success', step.output || 'Step completed.');
        observations.push({
          step: step.title,
          action: step.action,
          data: inspection,
        });
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Step execution failed.';
      step.status = 'failed';
      step.error = msg;
      appendRunLog(run, 'error', `Step failed: ${msg}`);
      observations.push({ step: step.title, action: step.action, error: msg });
      run.status = 'failed';
      break;
    }
  }

  if (run.stopped) {
    run.status = 'stopped';
    appendRunLog(run, 'warning', 'Execution stopped by user.');
  } else if (run.status !== 'failed') {
    run.status = 'completed';
    appendRunLog(run, 'success', 'All execution steps completed.');
  }

  run.report = await generateCompletionReport({
    groqApiKey: session.groqApiKey,
    groqModel: run.model,
    prompt: run.prompt,
    language: run.language,
    observations,
  });

  run.durationMs = Date.now() - run.startedAt;
  sendSseEvent(run.uid, 'ai:update', run);
}

// ============================================================================
// Health & Vault Security API Routes
// ============================================================================
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    builtInAi: isBuiltInGeminiConfigured(),
    uptimeSec: Math.round(process.uptime()),
  });
});

app.get('/api/vault/status', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const session = getVaultSession(uid);
  res.json({
    unlocked: Boolean(session),
    expiresAt: session?.expiresAt ?? null,
    timeoutMinutes: session?.timeoutMinutes ?? 30,
    hasGroqKeyInSession: Boolean(session?.groqApiKey),
    hasBuiltInAi: isBuiltInGeminiConfigured(),
  });
});

app.post('/api/vault/setup', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const { passphrase, timeoutMinutes } = req.body as {
    passphrase?: string;
    timeoutMinutes?: number;
  };
  if (typeof passphrase !== 'string' || passphrase.length < 8 || passphrase.length > 128) {
    res.status(400).json({ error: 'Master passphrase must be between 8 and 128 characters.' });
    return;
  }

  const { salt, verifier, key } = createVaultSetupMaterial(passphrase);
  const session = openVaultSession(uid, key, timeoutMinutes ?? 30);

  res.json({
    salt,
    verifier,
    expiresAt: session.expiresAt,
    timeoutMinutes: session.timeoutMinutes,
    hasBuiltInAi: isBuiltInGeminiConfigured(),
  });
});

app.post('/api/vault/unlock', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const {
    passphrase,
    vaultSalt,
    vaultVerifier,
    timeoutMinutes,
    encryptedGroq,
  } = req.body as {
    passphrase?: string;
    vaultSalt?: string;
    vaultVerifier?: string;
    timeoutMinutes?: number;
    encryptedGroq?: { encryptedApiKey: string; keyIv: string; keyTag: string } | null;
  };

  if (
    typeof passphrase !== 'string' ||
    typeof vaultSalt !== 'string' ||
    typeof vaultVerifier !== 'string'
  ) {
    res.status(400).json({ error: 'Missing passphrase or vault verification data.' });
    return;
  }

  const key = verifyPassphrase(passphrase, vaultSalt, vaultVerifier);
  if (!key) {
    res.json({
      unlocked: false,
      errorCode: 'INVALID_PASSPHRASE',
      error: 'Invalid Master Vault Passphrase.',
    });
    return;
  }

  const session = openVaultSession(uid, key, timeoutMinutes ?? 30);

  if (
    encryptedGroq &&
    encryptedGroq.encryptedApiKey &&
    encryptedGroq.keyIv &&
    encryptedGroq.keyTag
  ) {
    try {
      const apiKey = decryptWithKey(
        {
          ciphertext: encryptedGroq.encryptedApiKey,
          iv: encryptedGroq.keyIv,
          tag: encryptedGroq.keyTag,
        },
        key,
      );
      setSessionGroqKey(uid, apiKey);
    } catch {
      setSessionGroqKey(uid, undefined);
    }
  }

  res.json({
    unlocked: true,
    expiresAt: session.expiresAt,
    timeoutMinutes: session.timeoutMinutes,
    hasGroqKeyInSession: Boolean(session.groqApiKey),
    hasBuiltInAi: isBuiltInGeminiConfigured(),
  });
});

app.post('/api/vault/lock', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  armedSchedulers.delete(uid);
  const activeJob = activeBatchJobs.get(uid);
  if (activeJob && (activeJob.status === 'running' || activeJob.status === 'paused')) {
    activeJob.stopped = true;
    activeJob.paused = false;
    activeJob.status = 'stopped';
  }
  lockVaultSession(uid);
  await browserManager.stopAllUserSessions(uid);
  sendSseEvent(uid, 'vault:locked', { reason: 'manual' });
  res.json({ unlocked: false });
});

app.post('/api/vault/timeout', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const { timeoutMinutes } = req.body as { timeoutMinutes?: number };
  if (typeof timeoutMinutes !== 'number' || timeoutMinutes < 5 || timeoutMinutes > 1440) {
    res.status(400).json({ error: 'Timeout must be between 5 and 1440 minutes.' });
    return;
  }
  const session = updateVaultTimeout(uid, timeoutMinutes);
  res.json({
    updated: true,
    expiresAt: session?.expiresAt ?? null,
    timeoutMinutes,
  });
});

app.post('/api/vault/encrypt', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const session = getVaultSession(uid);
  if (!session) {
    res.status(423).json({ error: 'Vault is locked. Unlock your vault first.' });
    return;
  }
  const { plaintext } = req.body as { plaintext?: string };
  if (typeof plaintext !== 'string' || plaintext.length === 0 || plaintext.length > 1024) {
    res.status(400).json({ error: 'Invalid secret payload.' });
    return;
  }
  const encrypted = encryptWithKey(plaintext, session.key);
  res.json(encrypted);
});

app.post('/api/vault/change-passphrase', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const {
    currentPassphrase,
    newPassphrase,
    vaultSalt,
    vaultVerifier,
    timeoutMinutes,
    accounts,
    groqSettings,
  } = req.body as {
    currentPassphrase?: string;
    newPassphrase?: string;
    vaultSalt?: string;
    vaultVerifier?: string;
    timeoutMinutes?: number;
    accounts?: Array<{
      id: string;
      rememberAccount: boolean;
      encryptedPassword: string;
      encryptionIv: string;
      encryptionTag: string;
    }>;
    groqSettings?: {
      encryptedApiKey: string;
      keyIv: string;
      keyTag: string;
    } | null;
  };

  if (
    typeof currentPassphrase !== 'string' ||
    typeof newPassphrase !== 'string' ||
    newPassphrase.length < 8 ||
    typeof vaultSalt !== 'string' ||
    typeof vaultVerifier !== 'string'
  ) {
    res.status(400).json({ error: 'Invalid passphrase update parameters.' });
    return;
  }

  const oldKey = verifyPassphrase(currentPassphrase, vaultSalt, vaultVerifier);
  if (!oldKey) {
    res.status(401).json({ error: 'Current Master Vault Passphrase is incorrect.' });
    return;
  }

  const { salt: newSalt, verifier: newVerifier, key: newKey } = createVaultSetupMaterial(newPassphrase);

  const reencryptedAccounts: Array<{
    id: string;
    encryptedPassword: string;
    encryptionIv: string;
    encryptionTag: string;
  }> = [];

  for (const acc of accounts || []) {
    if (!acc.rememberAccount || acc.encryptedPassword === 'ephemeral') {
      reencryptedAccounts.push({
        id: acc.id,
        encryptedPassword: acc.encryptedPassword,
        encryptionIv: acc.encryptionIv,
        encryptionTag: acc.encryptionTag,
      });
      continue;
    }
    const plain = decryptWithKey(
      {
        ciphertext: acc.encryptedPassword,
        iv: acc.encryptionIv,
        tag: acc.encryptionTag,
      },
      oldKey,
    );
    const enc = encryptWithKey(plain, newKey);
    reencryptedAccounts.push({
      id: acc.id,
      encryptedPassword: enc.ciphertext,
      encryptionIv: enc.iv,
      encryptionTag: enc.tag,
    });
  }

  let reencryptedGroq: { encryptedApiKey: string; keyIv: string; keyTag: string } | null = null;
  let groqPlain: string | undefined;
  if (groqSettings?.encryptedApiKey && groqSettings.keyIv && groqSettings.keyTag) {
    groqPlain = decryptWithKey(
      {
        ciphertext: groqSettings.encryptedApiKey,
        iv: groqSettings.keyIv,
        tag: groqSettings.keyTag,
      },
      oldKey,
    );
    const encG = encryptWithKey(groqPlain, newKey);
    reencryptedGroq = {
      encryptedApiKey: encG.ciphertext,
      keyIv: encG.iv,
      keyTag: encG.tag,
    };
  }

  oldKey.fill(0);
  const newSession = openVaultSession(uid, newKey, timeoutMinutes ?? 30);
  if (groqPlain) {
    setSessionGroqKey(uid, groqPlain);
  }

  res.json({
    salt: newSalt,
    verifier: newVerifier,
    expiresAt: newSession.expiresAt,
    reencryptedAccounts,
    reencryptedGroq,
  });
});

// ============================================================================
// Groq API Settings Routes (API key never returned to browser)
// ============================================================================
app.get('/api/groq/models', requireFirebaseAuth, (_req, res) => {
  res.json({ models: GROQ_MODELS });
});

app.post('/api/groq/save', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const session = getVaultSession(uid);
  if (!session) {
    res.status(423).json({ error: 'Vault is locked. Unlock your vault before saving API keys.' });
    return;
  }

  const { apiKey, selectedModel } = req.body as {
    apiKey?: string;
    selectedModel?: string;
  };

  const model = (selectedModel || 'llama-3.3-70b-versatile').trim();
  const effectiveKey = typeof apiKey === 'string' && apiKey.trim().length > 0
    ? apiKey.trim()
    : session.groqApiKey;

  if (!effectiveKey) {
    res.status(400).json({ error: 'Please enter a valid Groq API key.' });
    return;
  }

  const encrypted = encryptWithKey(effectiveKey, session.key);
  setSessionGroqKey(uid, effectiveKey);

  res.json({
    encryptedApiKey: encrypted.ciphertext,
    keyIv: encrypted.iv,
    keyTag: encrypted.tag,
    keyHint: maskApiKey(effectiveKey),
    selectedModel: model,
    hasGroqKeyInSession: true,
  });
});

app.post('/api/groq/test', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const session = getVaultSession(uid);
  if (!session) {
    res.status(423).json({ error: 'Vault is locked.' });
    return;
  }

  const { apiKey, selectedModel } = req.body as {
    apiKey?: string;
    selectedModel?: string;
  };

  const keyToTest = typeof apiKey === 'string' && apiKey.trim().length > 0
    ? apiKey.trim()
    : session.groqApiKey;

  if (!keyToTest) {
    res.status(400).json({ ok: false, error: 'No Groq API key configured yet.' });
    return;
  }

  const result = await testGroqConnection(
    keyToTest,
    selectedModel || 'llama-3.3-70b-versatile',
  );
  res.json(result);
});

// ============================================================================
// Pro Automation & AI Auto-CAPTCHA Settings Routes
// ============================================================================
app.get('/api/automation/settings', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  res.json({ settings: getUserAutomationConfig(req.user!.uid) });
});

app.post('/api/automation/settings', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const body = req.body as Partial<UserAutomationConfig>;
  const current = getUserAutomationConfig(uid);
  const next: UserAutomationConfig = {
    autoSolveCaptcha:
      typeof body.autoSolveCaptcha === 'boolean' ? body.autoSolveCaptcha : current.autoSolveCaptcha,
    captchaMaxAttempts:
      typeof body.captchaMaxAttempts === 'number'
        ? Math.max(1, Math.min(5, Math.round(body.captchaMaxAttempts)))
        : current.captchaMaxAttempts,
    autoRefreshCaptchaOnRetry:
      typeof body.autoRefreshCaptchaOnRetry === 'boolean'
        ? body.autoRefreshCaptchaOnRetry
        : current.autoRefreshCaptchaOnRetry,
    autoBrowseGradesAfterLogin:
      typeof body.autoBrowseGradesAfterLogin === 'boolean'
        ? body.autoBrowseGradesAfterLogin
        : current.autoBrowseGradesAfterLogin,
    speedMultiplier:
      typeof body.speedMultiplier === 'number'
        ? normalizeSpeed(body.speedMultiplier)
        : current.speedMultiplier,
  };
  userAutomationConfigs.set(uid, next);
  browserManager.updateUserSessionsSpeed(uid, next.speedMultiplier);
  res.json({ settings: next });
});

// ============================================================================
// Live Browser Session & SSE Streaming Routes
// ============================================================================
app.get('/api/sessions', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  res.json({
    sessions: browserManager.getUserSnapshots(uid),
  });
});

app.get('/api/sessions/stream', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  touchVaultSession(uid);

  req.setTimeout(0);
  res.setTimeout(0);
  req.socket?.setKeepAlive?.(true, 10000);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  ensureBrowserListenerForUser(uid);
  browserManager.addSubscriber(uid);

  if (!sseClients.has(uid)) {
    sseClients.set(uid, new Set());
  }
  sseClients.get(uid)!.add(res);

  // Send initial snapshots immediately
  try {
    res.write(
      `event: init\ndata: ${JSON.stringify({
        vaultUnlocked: Boolean(getVaultSession(uid)),
        sessions: browserManager.getUserSnapshots(uid),
        runs: getUserRuns(uid),
        batchJob: activeBatchJobs.get(uid) || null,
      })}\n\n`,
    );
  } catch {
    sseClients.get(uid)?.delete(res);
    browserManager.removeSubscriber(uid);
    return;
  }

  const heartbeat = setInterval(() => {
    if (res.destroyed || res.writableEnded) {
      clearInterval(heartbeat);
      sseClients.get(uid)?.delete(res);
      return;
    }
    try {
      touchVaultSession(uid);
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.get(uid)?.delete(res);
    }
  }, 10000);

  const cleanup = () => {
    clearInterval(heartbeat);
    browserManager.removeSubscriber(uid);
    sseClients.get(uid)?.delete(res);
  };

  res.on('error', cleanup);
  req.on('close', cleanup);
});

app.post('/api/sessions/:accountId/connect', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const session = getVaultSession(uid);
  if (!session) {
    res.status(423).json({ error: 'Vault is locked. Unlock your vault first.' });
    return;
  }

  const accountId = String(req.params.accountId || '');
  const {
    accountLabel,
    username,
    encryptedPassword,
    encryptionIv,
    encryptionTag,
    ephemeralPassword,
    visitFeedAfterLogin,
    autoSolveCaptcha,
    captchaMaxAttempts,
    autoRefreshCaptchaOnRetry,
    speedMultiplier,
  } = req.body as {
    accountLabel?: string;
    username?: string;
    encryptedPassword?: string;
    encryptionIv?: string;
    encryptionTag?: string;
    ephemeralPassword?: string;
    visitFeedAfterLogin?: boolean;
    autoSolveCaptcha?: boolean;
    captchaMaxAttempts?: number;
    autoRefreshCaptchaOnRetry?: boolean;
    speedMultiplier?: number;
  };

  if (!accountId || !username) {
    res.status(400).json({ error: 'Missing account identifier or username.' });
    return;
  }

  let password = ephemeralPassword || '';
  if (!password && encryptedPassword && encryptionIv && encryptionTag && encryptedPassword !== 'ephemeral') {
    try {
      password = decryptWithKey(
        {
          ciphertext: encryptedPassword,
          iv: encryptionIv,
          tag: encryptionTag,
        },
        session.key,
      );
    } catch {
      res.status(400).json({ error: 'Unable to decrypt saved account credentials with current vault key.' });
      return;
    }
  }

  if (!password) {
    res.status(400).json({ error: 'Account password is required to start an authenticated session.' });
    return;
  }

  const autoCfg = getUserAutomationConfig(uid);

  try {
    const snapshot = await browserManager.connectAccount({
      uid,
      accountId,
      accountLabel: accountLabel || username,
      username,
      password,
      visitFeedAfterLogin: (visitFeedAfterLogin ?? true) && autoCfg.autoBrowseGradesAfterLogin,
      autoSolveCaptcha: autoSolveCaptcha ?? autoCfg.autoSolveCaptcha,
      captchaMaxAttempts: captchaMaxAttempts ?? autoCfg.captchaMaxAttempts,
      autoRefreshCaptchaOnRetry: autoRefreshCaptchaOnRetry ?? autoCfg.autoRefreshCaptchaOnRetry,
      speedMultiplier: normalizeSpeed(speedMultiplier ?? autoCfg.speedMultiplier),
    });
    password = '';
    res.json({ session: snapshot });
  } catch (err) {
    password = '';
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to start Playwright browser session.',
    });
  }
});

app.post('/api/sessions/connect-all', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const session = getVaultSession(uid);
  if (!session) {
    res.status(423).json({ error: 'Vault is locked.' });
    return;
  }

  const { accounts, visitFeedAfterLogin, keepContextsOpen, speedMultiplier } = req.body as {
    accounts?: EncryptedAccountInput[];
    visitFeedAfterLogin?: boolean;
    keepContextsOpen?: boolean;
    speedMultiplier?: number;
  };

  if (!Array.isArray(accounts) || accounts.length === 0) {
    res.status(400).json({
      errorCode: 'NO_REMEMBERED_ACCOUNTS',
      error: 'No remembered accounts available to connect.',
    });
    return;
  }

  const job = startBatchLoginJob({
    uid,
    trigger: 'manual',
    accounts: accounts.slice(0, 120),
    visitFeedAfterLogin: visitFeedAfterLogin ?? true,
    keepContextsOpen: keepContextsOpen ?? false,
    speedMultiplier,
  });

  if (!job) {
    res.status(400).json({
      errorCode: 'NO_REMEMBERED_ACCOUNTS',
      error: 'No remembered accounts with saved passwords found.',
    });
    return;
  }

  res.json({ job });
});

app.get('/api/batch/status', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  res.json({ job: activeBatchJobs.get(uid) || null });
});

app.post('/api/batch/pause', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const job = activeBatchJobs.get(req.user!.uid);
  if (!job || job.status !== 'running') {
    res.status(404).json({ error: 'No running batch job.' });
    return;
  }
  job.paused = true;
  job.status = 'paused';
  sendSseEvent(req.user!.uid, 'batch:update', job);
  res.json({ job });
});

app.post('/api/batch/resume', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const job = activeBatchJobs.get(req.user!.uid);
  if (!job || job.status !== 'paused') {
    res.status(404).json({ error: 'No paused batch job.' });
    return;
  }
  job.paused = false;
  job.status = 'running';
  sendSseEvent(req.user!.uid, 'batch:update', job);
  res.json({ job });
});

app.post('/api/batch/stop', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const job = activeBatchJobs.get(req.user!.uid);
  if (!job) {
    res.status(404).json({ error: 'No active batch job.' });
    return;
  }
  job.stopped = true;
  job.paused = false;
  job.status = 'stopped';
  sendSseEvent(req.user!.uid, 'batch:update', job);
  res.json({ job });
});

app.post('/api/scheduler/arm', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const session = getVaultSession(uid);
  if (!session) {
    res.status(423).json({ error: 'Vault is locked.' });
    return;
  }

  const {
    enabled,
    dailyTime,
    timezone,
    visitFeedAfterLogin,
    keepContextsOpen,
    lastRunDate,
    accounts,
  } = req.body as Partial<ArmedSchedulerConfig>;

  armedSchedulers.set(uid, {
    uid,
    enabled: Boolean(enabled),
    dailyTime: typeof dailyTime === 'string' && dailyTime ? dailyTime : '08:00',
    timezone: typeof timezone === 'string' && timezone ? timezone : 'Asia/Tashkent',
    visitFeedAfterLogin: visitFeedAfterLogin ?? true,
    keepContextsOpen: keepContextsOpen ?? false,
    lastRunDate: typeof lastRunDate === 'string' ? lastRunDate : '',
    accounts: Array.isArray(accounts) ? accounts.slice(0, 120) : [],
  });

  res.json({
    armed: Boolean(enabled),
    dailyTime: armedSchedulers.get(uid)!.dailyTime,
    timezone: armedSchedulers.get(uid)!.timezone,
    accountCount: armedSchedulers.get(uid)!.accounts.length,
  });
});

app.post('/api/sessions/:accountId/pause', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const snap = browserManager.pauseSession(req.user!.uid, String(req.params.accountId));
  if (!snap) {
    res.status(404).json({ error: 'No active session found for this account.' });
    return;
  }
  res.json({ session: snap });
});

app.post('/api/sessions/:accountId/resume', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const snap = browserManager.resumeSession(req.user!.uid, String(req.params.accountId));
  if (!snap) {
    res.status(404).json({ error: 'No active session found for this account.' });
    return;
  }
  res.json({ session: snap });
});

app.post('/api/sessions/:accountId/stop', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    await browserManager.stopSession(req.user!.uid, String(req.params.accountId));
    res.json({ stopped: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to stop session.' });
  }
});

app.post('/api/sessions/:accountId/reload', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const snap = await browserManager.reloadSession(req.user!.uid, String(req.params.accountId));
    if (!snap) {
      res.status(404).json({ error: 'No active session found for this account.' });
      return;
    }
    res.json({ session: snap });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reload session.' });
  }
});

app.post('/api/sessions/:accountId/inspect-login', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const snap = await browserManager.refreshPortalLoginActivity(
      req.user!.uid,
      String(req.params.accountId),
    );
    if (!snap) {
      res.status(404).json({ error: 'No active session found for this account.' });
      return;
    }
    res.json({ session: snap });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to inspect portal login activity.',
    });
  }
});

app.post('/api/sessions/:accountId/browse-grades', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const snap = await browserManager.browseGrades(req.user!.uid, String(req.params.accountId));
    if (!snap) {
      res.status(404).json({ error: 'No active session found for this account.' });
      return;
    }
    res.json({ session: snap });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to browse student grades.',
    });
  }
});

app.post('/api/sessions/:accountId/solve-captcha', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const autoCfg = getUserAutomationConfig(uid);
    const snap = await browserManager.solveActiveCaptcha(uid, String(req.params.accountId), {
      maxAttempts: autoCfg.captchaMaxAttempts,
      autoRefresh: autoCfg.autoRefreshCaptchaOnRetry,
      visitFeedAfterLogin: autoCfg.autoBrowseGradesAfterLogin,
      speedMultiplier: autoCfg.speedMultiplier,
    });
    if (!snap) {
      res.status(404).json({ error: 'No active session found for this account.' });
      return;
    }
    res.json({ session: snap });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to solve verification code with AI.',
    });
  }
});

app.post('/api/sessions/:accountId/interact', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const accountId = String(req.params.accountId);
  const { type, x, y, text, submitEnter, key, url } = req.body as {
    type?: 'click' | 'type' | 'key' | 'navigate';
    x?: number;
    y?: number;
    text?: string;
    submitEnter?: boolean;
    key?: string;
    url?: string;
  };

  try {
    let snap: SessionSnapshot | null = null;
    if (type === 'click' && typeof x === 'number' && typeof y === 'number') {
      snap = await browserManager.interactClick(uid, accountId, x, y);
    } else if (type === 'type' && typeof text === 'string') {
      snap = await browserManager.interactType(uid, accountId, text, Boolean(submitEnter));
    } else if (type === 'key' && typeof key === 'string') {
      snap = await browserManager.interactKey(uid, accountId, key);
    } else if (type === 'navigate' && typeof url === 'string') {
      snap = await browserManager.navigateAllowedUrl(uid, accountId, url);
    } else {
      res.status(400).json({ error: 'Unsupported interaction payload.' });
      return;
    }

    if (!snap) {
      res.status(404).json({ error: 'No active browser session for this account.' });
      return;
    }
    res.json({ session: snap });
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : 'Interaction failed.',
    });
  }
});

// ============================================================================
// Groq AI Assistant & Execution Center Routes
// ============================================================================
app.get('/api/ai/runs', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  res.json({ runs: getUserRuns(req.user!.uid) });
});

app.post('/api/ai/plan', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const session = getVaultSession(uid);
  if (!session) {
    res.status(423).json({ error: 'Vault is locked. Unlock your vault first.' });
    return;
  }
  if (!session.groqApiKey && !isBuiltInGeminiConfigured()) {
    res.status(400).json({ error: 'No AI engine is configured on the server yet.' });
    return;
  }

  const {
    accountId,
    accountLabel,
    username,
    encryptedPassword,
    encryptionIv,
    encryptionTag,
    prompt,
    model,
    language,
  } = req.body as {
    accountId?: string;
    accountLabel?: string;
    username?: string;
    encryptedPassword?: string;
    encryptionIv?: string;
    encryptionTag?: string;
    prompt?: string;
    model?: string;
    language?: 'uz' | 'en' | 'ru';
  };

  if (!accountId || !username || !prompt?.trim()) {
    res.status(400).json({ error: 'Account and natural language command are required.' });
    return;
  }

  const snap = browserManager.getSessionSnapshot(uid, accountId);
  const hasLiveContext = browserManager.hasLiveBrowserContext(uid, accountId);
  let inspection: PageInspectionResult | null = null;
  if (snap && snap.status === 'connected' && hasLiveContext) {
    inspection = await browserManager.inspectCurrentPage(uid, accountId).catch(() => null);
  }

  try {
    const selectedModel = model || 'llama-3.3-70b-versatile';
    const lang = language === 'uz' || language === 'ru' ? language : 'en';

    const { plan, engineModel, fallbackNotice } = await generateExecutionPlan({
      groqApiKey: session.groqApiKey,
      groqModel: selectedModel,
      prompt: prompt.trim(),
      language: lang,
      sanitizedContext: {
        accountLabel: accountLabel || username,
        username,
        connectionStatus: hasLiveContext ? snap?.status || 'disconnected' : 'disconnected',
        currentUrl: hasLiveContext ? snap?.currentUrl || 'Not connected' : 'Not connected',
        pageTitle: hasLiveContext ? snap?.pageTitle || '' : '',
        visibleHeadings: inspection?.headings || [],
        visibleNavLinks: (inspection?.navLinks || []).map((l) => l.text),
      },
    });

    const needsSessionAction = plan.steps.some((s) =>
      [
        'open_dashboard',
        'check_grades',
        'check_timetable',
        'check_notifications',
        'inspect_current_page',
        'click_navigation_link',
      ].includes(s.action),
    );
    const hasConnectStep = plan.steps.some((s) => s.action === 'connect_account');
    const hasRememberedCreds = Boolean(
      encryptedPassword &&
        encryptedPassword !== 'ephemeral' &&
        encryptionIv &&
        encryptionTag,
    );

    const isConnected = snap?.status === 'connected' && hasLiveContext;

    const rawSteps =
      !isConnected && needsSessionAction && !hasConnectStep
        ? [
            {
              id: 'step_0_connect',
              title:
                lang === 'uz'
                  ? 'eMaktab hisobiga ulanish'
                  : lang === 'ru'
                    ? 'Подключение к аккаунту eMaktab'
                    : 'Connect to eMaktab account',
              action: 'connect_account' as const,
              requiresConfirmation: !hasRememberedCreds,
              rationale:
                lang === 'uz'
                  ? 'Avval saqlangan hisobga haqiqiy kirish amalga oshiriladi.'
                  : lang === 'ru'
                    ? 'Сначала выполняется вход в сохранённый аккаунт.'
                    : 'Account must be authenticated before running portal actions.',
            },
            ...plan.steps,
          ]
        : plan.steps;

    const READ_ONLY_SAFE_ACTIONS = new Set([
      'connect_account',
      'open_dashboard',
      'check_grades',
      'check_timetable',
      'check_notifications',
      'inspect_current_page',
      'report_limitation',
    ]);

    // When the user explicitly initiates an AI inspection command using an already-remembered
    // vault account, connect + inspect immediately without halting on a redundant modal gate.
    // Still require confirmation if credentials are missing (ephemeral) or a mutating/uncertain
    // navigation step asks for confirmation.
    const hasExplicitMutationConfirmation = rawSteps.some(
      (s) => !READ_ONLY_SAFE_ACTIONS.has(s.action) && s.requiresConfirmation,
    );
    const needsEphemeralConnect =
      !isConnected && !hasRememberedCreds && rawSteps.some((s) => s.action === 'connect_account');

    const finalSteps = rawSteps.map((s) =>
      s.action === 'connect_account' && hasRememberedCreds && !hasExplicitMutationConfirmation
        ? { ...s, requiresConfirmation: false }
        : s,
    );

    const effectiveRequiresConfirmation =
      needsEphemeralConnect || hasExplicitMutationConfirmation;

    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const initialLogs: ExecutionLogEntry[] = [
      {
        id: `${Date.now()}-plan`,
        timestamp: new Date().toISOString(),
        level: 'info',
        message: `Generated ${finalSteps.length}-step plan using ${engineModel}.`,
      },
    ];
    if (fallbackNotice) {
      initialLogs.unshift({
        id: `${Date.now()}-fallback`,
        timestamp: new Date().toISOString(),
        level: 'warning',
        message: fallbackNotice,
      });
    }

    const run: ExecutionRunState = {
      id: runId,
      uid,
      accountId,
      accountLabel: accountLabel || username,
      username,
      prompt: prompt.trim(),
      model: engineModel,
      language: lang,
      summary: plan.summary,
      report: '',
      status: effectiveRequiresConfirmation ? 'awaiting_confirmation' : 'running',
      requiresConfirmation: effectiveRequiresConfirmation,
      steps: finalSteps.map((s) => ({
        ...s,
        status: 'pending',
      })),
      logs: initialLogs,
      startedAt: Date.now(),
      durationMs: 0,
      paused: false,
      stopped: false,
      createdAt: new Date().toISOString(),
    };

    executionRuns.set(runId, run);
    sendSseEvent(uid, 'ai:update', run);

    // If no extra confirmation is required, execute right away using volatile credentials!
    if (!effectiveRequiresConfirmation) {
      void runExecutionSteps(
        run,
        hasRememberedCreds
          ? {
              encryptedPassword,
              encryptionIv,
              encryptionTag,
            }
          : undefined,
      );
    }

    res.json({ run });
  } catch (error) {
    res.status(422).json({
      error: error instanceof Error ? error.message : 'Failed to generate AI execution plan.',
    });
  }
});

app.post('/api/ai/runs/:runId/confirm', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const run = executionRuns.get(String(req.params.runId));
  if (!run || run.uid !== uid) {
    res.status(404).json({ error: 'Execution run not found.' });
    return;
  }
  if (run.status !== 'awaiting_confirmation' && run.status !== 'planning') {
    res.status(400).json({ error: 'Run is not awaiting confirmation.' });
    return;
  }

  const { encryptedPassword, encryptionIv, encryptionTag, ephemeralPassword } = req.body as {
    encryptedPassword?: string;
    encryptionIv?: string;
    encryptionTag?: string;
    ephemeralPassword?: string;
  };

  void runExecutionSteps(run, {
    encryptedPassword,
    encryptionIv,
    encryptionTag,
    ephemeralPassword,
  });

  res.json({ run });
});

app.post('/api/ai/runs/:runId/pause', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const run = executionRuns.get(String(req.params.runId));
  if (!run || run.uid !== req.user!.uid) {
    res.status(404).json({ error: 'Execution run not found.' });
    return;
  }
  run.paused = true;
  run.status = 'paused';
  appendRunLog(run, 'warning', 'Execution paused by user.');
  res.json({ run });
});

app.post('/api/ai/runs/:runId/resume', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const run = executionRuns.get(String(req.params.runId));
  if (!run || run.uid !== req.user!.uid) {
    res.status(404).json({ error: 'Execution run not found.' });
    return;
  }
  run.paused = false;
  run.status = 'running';
  appendRunLog(run, 'info', 'Execution resumed.');
  res.json({ run });
});

app.post('/api/ai/runs/:runId/stop', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const run = executionRuns.get(String(req.params.runId));
  if (!run || run.uid !== req.user!.uid) {
    res.status(404).json({ error: 'Execution run not found.' });
    return;
  }
  run.stopped = true;
  run.paused = false;
  run.status = 'stopped';
  appendRunLog(run, 'warning', 'Execution stopped by user.');
  res.json({ run });
});

app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  if (!res.headersSent) {
    res.status(500).json({ error: msg });
  }
});

// ============================================================================
// Vite Dev Middleware / Production Static Serving
// ============================================================================
async function startServer(): Promise<void> {
  const httpServer = http.createServer(app);
  // Prevent Node's default 5-minute requestTimeout from severing long-lived SSE streams
  httpServer.requestTimeout = 0;
  httpServer.headersTimeout = 60000;
  httpServer.keepAliveTimeout = 65000;

  const hmrDisabled = process.env.DISABLE_HMR === 'true';

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    if (hmrDisabled || vite.config.server.hmr === false) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) return next();
          const patched = result.code.replace(
            /transport\.connect\(createHMRHandler\(handleMessage\)\);?/,
            '/* HMR disabled: WebSocket connection skipped */',
          );
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`EMAKTAB NEXUS AI control server running on http://0.0.0.0:${PORT}`);
    browserManager.warmupBrowser();
  });
}

void startServer();
