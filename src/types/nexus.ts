export type Language = 'uz' | 'en' | 'ru';

export type DashboardSection =
  | 'overview'
  | 'accounts'
  | 'live_browser'
  | 'ai_assistant'
  | 'execution_center'
  | 'activity_history'
  | 'api_settings'
  | 'security_settings';

export type SessionStatus =
  | 'disconnected'
  | 'connecting'
  | 'requires_action'
  | 'connected'
  | 'paused'
  | 'error';

export interface UserVaultProfile {
  uid: string;
  email: string;
  vaultSalt: string;
  vaultVerifier: string;
  sessionTimeoutMinutes: number;
  preferredLanguage: Language;
}

export type PortalDeviceType = 'mobile' | 'desktop' | 'unknown';

export interface PortalLoginRecord {
  timestamp: string;
  device: string;
  deviceType: PortalDeviceType;
  ip?: string;
  raw: string;
}

export interface EmaktabAccount {
  id: string;
  ownerId: string;
  label: string;
  username: string;
  encryptedPassword: string;
  encryptionIv: string;
  encryptionTag: string;
  rememberAccount: boolean;
  lastStatus: SessionStatus;
  lastUrl: string;
  lastLoginAt: string;
  portalLastActivityAt?: string;
  portalLastDevice?: string;
  portalDeviceType?: PortalDeviceType | '';
  portalLoginSource?: string;
}

export interface GroqSettings {
  ownerId: string;
  encryptedApiKey: string;
  keyIv: string;
  keyTag: string;
  keyHint: string;
  selectedModel: string;
  lastTestStatus: 'untested' | 'connected' | 'error';
  lastTestedAt: string;
}

export interface TimelineEntry {
  id: string;
  timestamp: string;
  type: 'info' | 'action' | 'warning' | 'error' | 'success';
  message: string;
}

export interface SessionSnapshot {
  accountId: string;
  accountLabel: string;
  username: string;
  status: SessionStatus;
  currentUrl: string;
  pageTitle: string;
  currentOperation: string;
  lastError: string | null;
  lastLoginAt: string | null;
  portalLastActivityAt?: string | null;
  portalLastDevice?: string | null;
  portalDeviceType?: PortalDeviceType;
  portalLoginSource?: string | null;
  portalRecentLogins?: PortalLoginRecord[];
  paused: boolean;
  frameDataUrl: string | null;
  frameUpdatedAt: string | null;
  timeline: TimelineEntry[];
}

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
  action: string;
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
  uid?: string;
  accountId: string;
  accountLabel: string;
  username?: string;
  prompt: string;
  model: string;
  language: Language;
  summary: string;
  report: string;
  status: RunStatus;
  requiresConfirmation: boolean;
  steps: ExecutionStepState[];
  logs: ExecutionLogEntry[];
  startedAt?: number;
  durationMs: number;
  paused?: boolean;
  stopped?: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  ownerId: string;
  accountId: string;
  accountLabel: string;
  category: 'auth' | 'vault' | 'browser' | 'ai' | 'security';
  action: string;
  details: string;
  status: 'success' | 'warning' | 'error' | 'info';
  createdAt: string;
}

export interface SchedulerSettings {
  ownerId: string;
  enabled: boolean;
  dailyTime: string;
  timezone: string;
  visitFeedAfterLogin: boolean;
  keepContextsOpen: boolean;
  lastRunDate: string;
  lastRunSummary: string;
}

export interface AutomationSettings {
  ownerId: string;
  autoSolveCaptcha: boolean;
  captchaMaxAttempts: number;
  autoRefreshCaptchaOnRetry: boolean;
  autoBrowseGradesAfterLogin: boolean;
  speedMultiplier: number;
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
  portalDeviceType?: PortalDeviceType;
  portalLoginSource?: string | null;
}

export interface BatchLoginJob {
  jobId: string;
  trigger: 'manual' | 'daily_schedule';
  status: 'running' | 'paused' | 'completed' | 'stopped';
  speedMultiplier?: number;
  elapsedMs?: number;
  total: number;
  completed: number;
  succeeded: number;
  requiresAction: number;
  failed: number;
  activeAccountId: string | null;
  activeAccountLabel: string | null;
  visitFeedAfterLogin: boolean;
  keepContextsOpen: boolean;
  startedAt: string;
  finishedAt: string | null;
  items: BatchJobItem[];
}

