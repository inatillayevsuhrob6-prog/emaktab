import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

const execFileAsync = promisify(execFile);

export type SessionConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'requires_action'
  | 'connected'
  | 'paused'
  | 'error';

export interface TimelineEntry {
  id: string;
  timestamp: string;
  type: 'info' | 'action' | 'warning' | 'error' | 'success';
  message: string;
}

export type PortalDeviceType = 'mobile' | 'desktop' | 'unknown';

export interface PortalLoginRecord {
  timestamp: string;
  device: string;
  deviceType: PortalDeviceType;
  ip?: string;
  raw: string;
}

export interface SessionSnapshot {
  accountId: string;
  accountLabel: string;
  username: string;
  status: SessionConnectionStatus;
  currentUrl: string;
  pageTitle: string;
  currentOperation: string;
  lastError: string | null;
  lastLoginAt: string | null;
  portalLastActivityAt: string | null;
  portalLastDevice: string | null;
  portalDeviceType: PortalDeviceType;
  portalLoginSource: string | null;
  portalRecentLogins: PortalLoginRecord[];
  paused: boolean;
  frameDataUrl: string | null;
  frameUpdatedAt: string | null;
  timeline: TimelineEntry[];
}

interface ManagedSession {
  key: string;
  uid: string;
  accountId: string;
  accountLabel: string;
  username: string;
  context: BrowserContext;
  page: Page;
  status: SessionConnectionStatus;
  previousActiveStatus: SessionConnectionStatus;
  currentUrl: string;
  pageTitle: string;
  currentOperation: string;
  lastError: string | null;
  lastLoginAt: string | null;
  portalLastActivityAt: string | null;
  portalLastDevice: string | null;
  portalDeviceType: PortalDeviceType;
  portalLoginSource: string | null;
  portalRecentLogins: PortalLoginRecord[];
  paused: boolean;
  frameDataUrl: string | null;
  frameUpdatedAt: string | null;
  timeline: TimelineEntry[];
  captureTimer: ReturnType<typeof setInterval> | null;
  capturing: boolean;
  speedMultiplier: number;
  tempPassword?: string;
  solvingCaptchaPromise: Promise<boolean> | null;
}

function normalizeSpeed(speed?: number): number {
  return Math.max(1, Math.min(5, Math.round(speed ?? 3)));
}

function scaledWait(baseMs: number, speed: number, minMs = 25): number {
  return Math.max(minMs, Math.round(baseMs / normalizeSpeed(speed)));
}

function frameIntervalMs(speed: number): number {
  return Math.max(260, Math.round(920 / normalizeSpeed(speed)));
}

function scaledJpegQuality(speed: number): number {
  const s = normalizeSpeed(speed);
  if (s >= 5) return 36;
  if (s === 4) return 40;
  return 44;
}

export interface PageInspectionResult {
  url: string;
  title: string;
  headings: string[];
  navLinks: Array<{ text: string; href: string }>;
  tables: Array<{ headers: string[]; rows: string[][] }>;
  textBlocks: string[];
}

const ALLOWED_HOST_SUFFIX = 'emaktab.uz';

export function isAllowedEmaktabUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === ALLOWED_HOST_SUFFIX || host.endsWith(`.${ALLOWED_HOST_SUFFIX}`);
  } catch {
    return false;
  }
}

function resolveChromiumExecutablePath(): string | undefined {
  const envCandidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    process.env.CHROMIUM_PATH,
    process.env.CHROME_PATH,
  ].filter((v): v is string => Boolean(v && v.trim()));

  for (const candidate of envCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) {
      return defaultPath;
    }
  } catch {
    // Ignore executablePath lookup failures
  }

  const directSymlink = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
  if (fs.existsSync(directSymlink)) {
    return directSymlink;
  }

  const cacheRoots = [
    path.join(process.cwd(), '.playwright-browsers'),
    path.join(process.cwd(), 'node_modules', 'playwright-core', '.local-browsers'),
    ...(process.env.PLAYWRIGHT_BROWSERS_PATH && process.env.PLAYWRIGHT_BROWSERS_PATH !== '0'
      ? [process.env.PLAYWRIGHT_BROWSERS_PATH]
      : []),
    '/ms-playwright',
    path.join(os.homedir(), '.cache', 'ms-playwright'),
  ];
  for (const root of cacheRoots) {
    try {
      if (!fs.existsSync(root)) continue;
      const entries = fs.readdirSync(root).sort().reverse();
      for (const entry of entries) {
        const candidates = [
          path.join(root, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
          path.join(root, entry, 'chrome-linux64', 'chrome'),
          path.join(root, entry, 'chrome-linux', 'chrome'),
          path.join(root, entry, 'chrome-linux', 'headless_shell'),
        ];
        for (const c of candidates) {
          if (fs.existsSync(c)) return c;
        }
      }
    } catch {
      // Ignore unreadable cache dirs
    }
  }

  const systemCandidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ];
  for (const candidate of systemCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  return undefined;
}

export const BROWSER_VIEWPORT_WIDTH = 1120;
export const BROWSER_VIEWPORT_HEIGHT = 680;

type CaptchaSolverFn = (
  imageBase64: string,
  mimeType: string,
) => Promise<{ code: string; confidence: string; error?: string }>;

class BrowserSessionManager extends EventEmitter {
  private browser: Browser | null = null;
  private browserLaunchPromise: Promise<Browser> | null = null;
  private sessions = new Map<string, ManagedSession>();
  private sseSubscriberCounts = new Map<string, number>();
  private captchaSolver: CaptchaSolverFn | null = null;

  public setCaptchaSolver(solver: CaptchaSolverFn): void {
    this.captchaSolver = solver;
  }

  public warmupBrowser(): void {
    void this.ensureBrowser().catch(() => {});
  }

  private sessionKey(uid: string, accountId: string): string {
    return `${uid}::${accountId}`;
  }

  private async ensureBrowser(): Promise<Browser> {
    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }
    if (this.browserLaunchPromise) {
      return this.browserLaunchPromise;
    }
    const launchArgs = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-sync',
      '--no-first-run',
      '--mute-audio',
    ];

    this.browserLaunchPromise = (async () => {
      let executablePath = resolveChromiumExecutablePath();
      if (!executablePath) {
        const localBrowsersDir = path.join(process.cwd(), '.playwright-browsers');
        try {
          await execFileAsync(
            process.platform === 'win32' ? 'npx.cmd' : 'npx',
            ['playwright', 'install', 'chromium'],
            {
              env: {
                ...process.env,
                PLAYWRIGHT_BROWSERS_PATH: localBrowsersDir,
              },
              timeout: 180000,
            },
          );
          executablePath = resolveChromiumExecutablePath();
        } catch {
          // Proceed and let Playwright surface the exact diagnostic if auto-install fails
        }
      }

      const b = await chromium.launch({
        headless: true,
        ...(executablePath ? { executablePath } : {}),
        args: launchArgs,
      });
      this.browser = b;
      b.on('disconnected', () => {
        this.browser = null;
      });
      this.browserLaunchPromise = null;
      return b;
    })().catch((err) => {
      this.browserLaunchPromise = null;
      throw err;
    });
    return this.browserLaunchPromise;
  }

  public addSubscriber(uid: string): void {
    this.sseSubscriberCounts.set(uid, (this.sseSubscriberCounts.get(uid) || 0) + 1);
  }

  public removeSubscriber(uid: string): void {
    const next = Math.max(0, (this.sseSubscriberCounts.get(uid) || 0) - 1);
    this.sseSubscriberCounts.set(uid, next);
  }

  private pushTimeline(
    session: ManagedSession,
    type: TimelineEntry['type'],
    message: string,
  ): void {
    const entry: TimelineEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      type,
      message,
    };
    session.timeline = [entry, ...session.timeline].slice(0, 80);
  }

  private toSnapshot(session: ManagedSession): SessionSnapshot {
    return {
      accountId: session.accountId,
      accountLabel: session.accountLabel,
      username: session.username,
      status: session.status,
      currentUrl: session.currentUrl,
      pageTitle: session.pageTitle,
      currentOperation: session.currentOperation,
      lastError: session.lastError,
      lastLoginAt: session.lastLoginAt,
      portalLastActivityAt: session.portalLastActivityAt,
      portalLastDevice: session.portalLastDevice,
      portalDeviceType: session.portalDeviceType,
      portalLoginSource: session.portalLoginSource,
      portalRecentLogins: session.portalRecentLogins,
      paused: session.paused,
      frameDataUrl: session.frameDataUrl,
      frameUpdatedAt: session.frameUpdatedAt,
      timeline: session.timeline,
    };
  }

  private emitSessionUpdate(session: ManagedSession): void {
    this.emit(`update:${session.uid}`, this.toSnapshot(session));
  }

  private archivedProofs = new Map<string, SessionSnapshot>();

  public getUserSnapshots(uid: string): SessionSnapshot[] {
    const result = new Map<string, SessionSnapshot>();
    for (const [key, proof] of this.archivedProofs.entries()) {
      if (key.startsWith(`${uid}::`)) {
        result.set(proof.accountId, proof);
      }
    }
    for (const session of this.sessions.values()) {
      if (session.uid === uid) {
        result.set(session.accountId, this.toSnapshot(session));
      }
    }
    return Array.from(result.values());
  }

  public getSessionSnapshot(uid: string, accountId: string): SessionSnapshot | null {
    const key = this.sessionKey(uid, accountId);
    const session = this.sessions.get(key);
    if (session) return this.toSnapshot(session);
    return this.archivedProofs.get(key) || null;
  }

  public hasLiveBrowserContext(uid: string, accountId: string): boolean {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    return Boolean(session && !session.page.isClosed());
  }

  private async captureFrame(session: ManagedSession, force = false): Promise<void> {
    if (session.page.isClosed()) return;
    if (session.capturing) {
      if (!force) return;
      for (let i = 0; i < 12 && session.capturing; i++) {
        await new Promise((r) => setTimeout(r, 50));
      }
      if (session.capturing || session.page.isClosed()) return;
    }
    if (!force && (this.sseSubscriberCounts.get(session.uid) || 0) === 0 && session.frameDataUrl) {
      return;
    }

    session.capturing = true;
    try {
      const nextUrl = session.page.url();
      const nextTitle = await session.page.title().catch(() => '');
      const buf = await session.page.screenshot({
        type: 'jpeg',
        quality: scaledJpegQuality(session.speedMultiplier),
        timeout: 5500,
      });
      const nextDataUrl = `data:image/jpeg;base64,${buf.toString('base64')}`;
      const changed =
        force ||
        nextDataUrl !== session.frameDataUrl ||
        nextUrl !== session.currentUrl ||
        nextTitle !== session.pageTitle;
      session.currentUrl = nextUrl;
      session.pageTitle = nextTitle;
      session.frameDataUrl = nextDataUrl;
      session.frameUpdatedAt = new Date().toISOString();
      if (changed) {
        this.emitSessionUpdate(session);
      }
    } catch {
      // Page might be mid-navigation; next tick will capture cleanly
    } finally {
      session.capturing = false;
    }
  }

  public updateUserSessionsSpeed(uid: string, speedMultiplier: number): void {
    const speed = normalizeSpeed(speedMultiplier);
    for (const session of this.sessions.values()) {
      if (session.uid !== uid) continue;
      if (session.speedMultiplier === speed) continue;
      session.speedMultiplier = speed;
      if (session.captureTimer) {
        clearInterval(session.captureTimer);
      }
      session.captureTimer = setInterval(() => {
        void this.captureFrame(session, false);
      }, frameIntervalMs(speed));
    }
  }

  private async createOrResetSession(params: {
    uid: string;
    accountId: string;
    accountLabel: string;
    username: string;
    speedMultiplier?: number;
  }): Promise<ManagedSession> {
    const speed = normalizeSpeed(params.speedMultiplier);
    const key = this.sessionKey(params.uid, params.accountId);
    this.archivedProofs.delete(key);
    const existing = this.sessions.get(key);
    if (existing) {
      await this.stopSession(params.uid, params.accountId);
    }

    const browser = await this.ensureBrowser();
    const context = await browser.newContext({
      viewport: { width: BROWSER_VIEWPORT_WIDTH, height: BROWSER_VIEWPORT_HEIGHT },
      locale: 'uz-UZ',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    });

    // Block heavy trackers, video/audio, chat widgets, and fonts; at 4x-5x Turbo also skip non-CAPTCHA decorative images post-login
    await context.route('**/*', (route) => {
      const req = route.request();
      const resourceType = req.resourceType();
      const url = req.url();
      const isTrackerOrMedia =
        resourceType === 'media' ||
        resourceType === 'font' ||
        /mc\.yandex|yandex\.ru\/metrika|mc\.webvisor|google-analytics\.com|googletagmanager\.com|doubleclick\.net|jivosite|carrotquest|vk\.com\/rtrg|ok\.ru|facebook\.net|amplitude\.com|sentry\.io|youtube\.com|mail\.ru|top-fwz1|tns-counter|clarity\.ms|hotjar\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(
          url,
        );
      if (isTrackerOrMedia) {
        return route.abort().catch(() => {});
      }
      if (
        speed >= 4 &&
        resourceType === 'image' &&
        !url.includes('emaktab.uz') &&
        !/captcha|kaptcha|verify|secur|code|logo/i.test(url)
      ) {
        return route.abort().catch(() => {});
      }
      return route.continue().catch(() => {});
    });

    const page = await context.newPage();

    const session: ManagedSession = {
      key,
      uid: params.uid,
      accountId: params.accountId,
      accountLabel: params.accountLabel,
      username: params.username,
      context,
      page,
      status: 'connecting',
      previousActiveStatus: 'connecting',
      currentUrl: 'about:blank',
      pageTitle: '',
      currentOperation: `Initializing isolated browser context (${speed}x)`,
      lastError: null,
      lastLoginAt: null,
      portalLastActivityAt: null,
      portalLastDevice: null,
      portalDeviceType: 'unknown',
      portalLoginSource: null,
      portalRecentLogins: [],
      paused: false,
      frameDataUrl: null,
      frameUpdatedAt: null,
      timeline: [],
      captureTimer: null,
      capturing: false,
      speedMultiplier: speed,
      solvingCaptchaPromise: null,
    };

    const handleUnexpectedClose = () => {
      if (session.captureTimer) {
        clearInterval(session.captureTimer);
        session.captureTimer = null;
      }
      if (this.sessions.get(key) === session) {
        this.sessions.delete(key);
        session.tempPassword = undefined;
        session.status = 'disconnected';
        session.currentOperation = 'Browser context closed — click Connect to reopen';
        this.pushTimeline(session, 'info', 'Browser context closed.');
        this.emitSessionUpdate(session);
      }
    };

    page.on('close', handleUnexpectedClose);
    context.on('close', handleUnexpectedClose);

    page.on('framenavigated', (frame) => {
      try {
        if (frame === page.mainFrame() && !page.isClosed()) {
          session.currentUrl = page.url();
          this.emitSessionUpdate(session);
        }
      } catch {
        // Ignore navigation events during context teardown
      }
    });

    session.captureTimer = setInterval(() => {
      void this.captureFrame(session, false);
    }, frameIntervalMs(speed));

    this.sessions.set(key, session);
    this.pushTimeline(session, 'info', `Created isolated Chromium BrowserContext (${speed}x engine).`);
    this.emitSessionUpdate(session);
    return session;
  }

  private async captureCaptchaImageBase64(session: ManagedSession): Promise<string | null> {
    if (session.page.isClosed()) return null;
    try {
      const explicitImg = session.page
        .locator(
          'img[src*="captcha" i], img[id*="captcha" i], img[class*="captcha" i], [class*="captcha" i] img',
        )
        .first();
      const explicitCount = await explicitImg.count().catch(() => 0);
      const explicitVisible =
        explicitCount > 0 && (await explicitImg.isVisible().catch(() => false));
      if (explicitVisible) {
        const buf = await explicitImg.screenshot({ type: 'png', timeout: 4000 });
        return buf.toString('base64');
      }

      // Locate nearest visible image above/next to Captcha.Input
      const clipRect = await session.page.evaluate(() => {
        const input = document.querySelector<HTMLElement>('input[name="Captcha.Input"]');
        if (!input) return null;
        const ir = input.getBoundingClientRect();
        const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('img')).filter((img) => {
          const r = img.getBoundingClientRect();
          return (
            r.width >= 60 &&
            r.width <= 420 &&
            r.height >= 24 &&
            r.height <= 180 &&
            Math.abs(r.top - ir.top) <= 180
          );
        });
        if (imgs.length > 0) {
          imgs.sort(
            (a, b) =>
              Math.abs(a.getBoundingClientRect().top - ir.top) -
              Math.abs(b.getBoundingClientRect().top - ir.top),
          );
          const r = imgs[0].getBoundingClientRect();
          return {
            x: Math.max(0, Math.floor(r.left - 4)),
            y: Math.max(0, Math.floor(r.top - 4)),
            width: Math.ceil(r.width + 8),
            height: Math.ceil(r.height + 8),
          };
        }
        return {
          x: Math.max(0, Math.floor(ir.left - 24)),
          y: Math.max(0, Math.floor(ir.top - 140)),
          width: 340,
          height: 200,
        };
      });

      if (clipRect && clipRect.width > 10 && clipRect.height > 10) {
        const buf = await session.page.screenshot({
          type: 'png',
          clip: clipRect,
          timeout: 4500,
        });
        return buf.toString('base64');
      }

      const fullBuf = await session.page.screenshot({ type: 'png', timeout: 5000 });
      return fullBuf.toString('base64');
    } catch {
      return null;
    }
  }

  private async submitLoginAndWait(
    session: ManagedSession,
    submitBtn: ReturnType<Page['locator']>,
  ): Promise<void> {
    await Promise.all([
      session.page
        .waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 14000 })
        .catch(() => {}),
      submitBtn.click(),
    ]);

    await session.page
      .waitForFunction(
        () => {
          const isElVisible = (el: Element | null): boolean => {
            if (!el) return false;
            const r = (el as HTMLElement).getBoundingClientRect();
            const st = window.getComputedStyle(el);
            return (
              r.width > 0 &&
              r.height > 0 &&
              st.display !== 'none' &&
              st.visibility !== 'hidden'
            );
          };

          const hasNav =
            document.querySelectorAll(
              'a[href*="marks"], a[href*="diary"], a[href*="kundalik"], a[href*="schedule"], a[href*="lessons"], a[href*="schools"]',
            ).length > 0;
          const bodyLen = (document.body?.innerText || '').trim().length;
          if (hasNav && bodyLen > 100) return true;

          if (isElVisible(document.querySelector('input[name="Captcha.Input"]'))) {
            return true;
          }

          const errEls = document.querySelectorAll(
            '.message, .error, .login__error, .field-validation-error, .validation-summary-errors',
          );
          for (const errEl of errEls) {
            if (isElVisible(errEl) && (errEl.textContent || '').trim().length > 2) {
              return true;
            }
          }
          return false;
        },
        undefined,
        { timeout: scaledWait(3400, session.speedMultiplier, 1600) },
      )
      .catch(() => {});
    await session.page.waitForTimeout(scaledWait(140, session.speedMultiplier, 40));
  }

  private async refreshCaptchaImage(session: ManagedSession): Promise<boolean> {
    if (session.page.isClosed()) return false;
    try {
      const target = await session.page.evaluate(() => {
        const selectors = [
          'a[class*="refresh" i]',
          'button[class*="refresh" i]',
          '[class*="captcha" i] button',
          '[class*="captcha" i] a',
          '[title*="обнов" i]',
          '[title*="yangila" i]',
          '[title*="refresh" i]',
        ];
        for (const sel of selectors) {
          const el = document.querySelector<HTMLElement>(sel);
          if (el) {
            const r = el.getBoundingClientRect();
            if (r.width >= 10 && r.height >= 10) {
              return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
            }
          }
        }

        // Locate clickable element or SVG next to the CAPTCHA image
        const img =
          document.querySelector<HTMLImageElement>(
            'img[src*="captcha" i], img[id*="captcha" i], img[class*="captcha" i], [class*="captcha" i] img',
          ) || null;
        if (img) {
          const ir = img.getBoundingClientRect();
          const container = img.parentElement;
          const candidates = Array.from(
            (container || document).querySelectorAll<HTMLElement>('a, button, span, div, svg'),
          );
          for (const el of candidates) {
            if (el === (img as unknown as HTMLElement)) continue;
            const r = el.getBoundingClientRect();
            const isNearRight =
              r.width >= 12 &&
              r.width <= 48 &&
              r.height >= 12 &&
              r.height <= 48 &&
              r.left >= ir.right - 6 &&
              r.left <= ir.right + 72 &&
              Math.abs(r.top + r.height / 2 - (ir.top + ir.height / 2)) <= 36;
            if (isNearRight) {
              return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
            }
          }
        }
        return null;
      });

      if (!target) return false;
      await session.page.mouse.click(target.x, target.y).catch(() => {});
      await session.page.waitForTimeout(scaledWait(420, session.speedMultiplier, 160));
      return true;
    } catch {
      return false;
    }
  }

  private async trySolveCaptchaWithAi(
    session: ManagedSession,
    username?: string,
    password?: string,
    maxAttempts = 3,
    autoRefresh = true,
  ): Promise<boolean> {
    if (session.page.isClosed()) return false;
    if (!this.captchaSolver) return false;

    if (session.solvingCaptchaPromise) {
      return session.solvingCaptchaPromise;
    }

    const totalAttempts = Math.max(1, Math.min(5, Math.round(maxAttempts || 3)));

    const runner = (async (): Promise<boolean> => {
      for (let attempt = 1; attempt <= totalAttempts; attempt++) {
        if (session.page.isClosed()) return false;
        const captchaInput = session.page.locator('input[name="Captcha.Input"]');
        const capCount = await captchaInput.count().catch(() => 0);
        const visible = capCount > 0 && (await captchaInput.isVisible().catch(() => false));
        if (!visible) {
          await this.evaluateAuthState(session);
          return (session.status as SessionConnectionStatus) === 'connected';
        }

        if (attempt > 1 && autoRefresh) {
          const refreshed = await this.refreshCaptchaImage(session);
          if (refreshed) {
            this.pushTimeline(
              session,
              'info',
              `Refreshed eMaktab CAPTCHA image before AI retry (${attempt}/${totalAttempts}).`,
            );
          }
        }

        session.currentOperation = `AI tasdiq kodini avtomatik kiritmoqda (${attempt}/${totalAttempts})...`;
        this.pushTimeline(
          session,
          'action',
          `Auto-reading eMaktab verification code with AI (${attempt}/${totalAttempts}).`,
        );
        this.emitSessionUpdate(session);

        const imgBase64 = await this.captureCaptchaImageBase64(session);
        if (!imgBase64) break;

        const result = await this.captchaSolver!(imgBase64, 'image/png').catch(() => ({
          code: '',
          confidence: 'none',
          error: 'AI CAPTCHA solver error',
        }));

        if (!result.code) {
          this.pushTimeline(
            session,
            'warning',
            result.error || 'AI could not read CAPTCHA image clearly.',
          );
          continue;
        }

        // Ensure login & password fields remain populated if eMaktab cleared them after reload
        const effUser = username || session.username;
        const effPass = password || session.tempPassword;
        if (effUser) {
          const loginLoc = session.page.locator('input[name="login"]').first();
          const curUser = await loginLoc.inputValue().catch(() => '');
          if (!curUser) await loginLoc.fill(effUser).catch(() => {});
        }
        if (effPass) {
          const passLoc = session.page.locator('input[name="password"]').first();
          const curPass = await passLoc.inputValue().catch(() => '');
          if (!curPass) await passLoc.fill(effPass).catch(() => {});
        }

        await captchaInput.fill(result.code);
        this.pushTimeline(
          session,
          'info',
          `AI auto-entered code "${result.code}" (${result.confidence}) and submitted.`,
        );
        await this.captureFrame(session, true);

        const submitBtn = session.page
          .locator('input[type="submit"].login__submit, button[type="submit"]')
          .first();
        await this.submitLoginAndWait(session, submitBtn);
        await this.evaluateAuthState(session);
        await this.captureFrame(session, true);

        if (session.status === 'connected') {
          session.tempPassword = undefined;
          return true;
        }
        if (session.status === 'error') {
          break;
        }
      }

      return session.status === 'connected';
    })().finally(() => {
      session.solvingCaptchaPromise = null;
    });

    session.solvingCaptchaPromise = runner;
    return runner;
  }

  public async solveActiveCaptcha(
    uid: string,
    accountId: string,
    options?: {
      maxAttempts?: number;
      autoRefresh?: boolean;
      visitFeedAfterLogin?: boolean;
      speedMultiplier?: number;
    },
  ): Promise<SessionSnapshot | null> {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session || session.page.isClosed()) return null;
    if (options?.speedMultiplier) {
      session.speedMultiplier = normalizeSpeed(options.speedMultiplier);
    }
    const solved = await this.trySolveCaptchaWithAi(
      session,
      session.username,
      session.tempPassword,
      options?.maxAttempts ?? 3,
      options?.autoRefresh ?? true,
    );
    if (solved && session.status === 'connected') {
      session.tempPassword = undefined;
      await this.inspectPortalLoginActivity(session);
      if (options?.visitFeedAfterLogin !== false) {
        await this.browseGradesSequence(session);
      }
    }
    return this.toSnapshot(session);
  }

  public async connectAccount(params: {
    uid: string;
    accountId: string;
    accountLabel: string;
    username: string;
    password: string;
    visitFeedAfterLogin?: boolean;
    autoSolveCaptcha?: boolean;
    captchaMaxAttempts?: number;
    autoRefreshCaptchaOnRetry?: boolean;
    speedMultiplier?: number;
  }): Promise<SessionSnapshot> {
    const session = await this.createOrResetSession(params);
    session.tempPassword = params.password;
    const autoSolve = params.autoSolveCaptcha !== false;
    const maxAttempts = params.captchaMaxAttempts ?? 3;
    const autoRefresh = params.autoRefreshCaptchaOnRetry !== false;

    try {
      session.status = 'connecting';
      session.currentOperation = 'Navigating to https://login.emaktab.uz/';
      this.pushTimeline(session, 'action', 'Navigating to https://login.emaktab.uz/');
      this.emitSessionUpdate(session);

      await session.page.goto('https://login.emaktab.uz/', {
        waitUntil: 'domcontentloaded',
        timeout: 25000,
      });

      const loginLocator = session.page.locator('input[name="login"]');
      const passLocator = session.page.locator('input[name="password"]');
      await loginLocator.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});

      const loginCount = await loginLocator.count().catch(() => 0);
      const passCount = await passLocator.count().catch(() => 0);
      if (loginCount === 0 || passCount === 0) {
        const curUrl = session.page.url();
        if (isAllowedEmaktabUrl(curUrl) && !curUrl.includes('login.emaktab.uz')) {
          session.status = 'connected';
          session.tempPassword = undefined;
          session.lastLoginAt = new Date().toISOString();
          session.currentOperation = 'Authenticated session active';
          this.pushTimeline(session, 'success', 'Session already authenticated.');
          await this.captureFrame(session, true);
          await this.inspectPortalLoginActivity(session);
          if (params.visitFeedAfterLogin !== false) {
            await this.browseGradesSequence(session);
          }
          return this.toSnapshot(session);
        }
        throw new Error('Could not find login form fields on login.emaktab.uz.');
      }

      session.currentOperation = 'Entering authorized credentials';
      this.pushTimeline(session, 'action', `Filling username "${params.username}" into login form.`);
      await loginLocator.fill(params.username);
      await passLocator.fill(params.password);
      await this.captureFrame(session, true);

      // Check whether CAPTCHA is visible BEFORE submitting
      const captchaInput = session.page.locator('input[name="Captcha.Input"]');
      const preCapCount = await captchaInput.count().catch(() => 0);
      const captchaVisible =
        preCapCount > 0 && (await captchaInput.isVisible().catch(() => false));

      if (captchaVisible) {
        if (autoSolve) {
          const solvedByAi = await this.trySolveCaptchaWithAi(
            session,
            params.username,
            params.password,
            maxAttempts,
            autoRefresh,
          );
          if (!solvedByAi && (session.status as SessionConnectionStatus) !== 'connected') {
            session.status = 'requires_action';
            session.currentOperation = 'CAPTCHA verification required — complete on Live Browser view';
            this.pushTimeline(
              session,
              'warning',
              'eMaktab requires CAPTCHA verification after auto-attempts. Waiting for user interaction.',
            );
            await this.captureFrame(session, true);
            return this.toSnapshot(session);
          }
        } else {
          session.status = 'requires_action';
          session.currentOperation = 'Auto-CAPTCHA off — enter code or trigger AI manually';
          this.pushTimeline(
            session,
            'warning',
            'CAPTCHA detected; waiting for manual entry (Auto-CAPTCHA disabled in Settings).',
          );
          await this.captureFrame(session, true);
          return this.toSnapshot(session);
        }
      } else {
        session.currentOperation = 'Submitting login form to eMaktab';
        this.pushTimeline(session, 'action', 'Submitting authentication form.');
        const submitBtn = session.page
          .locator('input[type="submit"].login__submit, button[type="submit"]')
          .first();
        await this.submitLoginAndWait(session, submitBtn);
        await this.evaluateAuthState(session);
        await this.captureFrame(session, true);

        // If eMaktab challenged with CAPTCHA right after submitting, auto-solve when enabled
        const postCapCount = await captchaInput.count().catch(() => 0);
        const postCaptchaVisible =
          postCapCount > 0 && (await captchaInput.isVisible().catch(() => false));
        if ((session.status as SessionConnectionStatus) !== 'connected' && postCaptchaVisible) {
          if (autoSolve) {
            await this.trySolveCaptchaWithAi(
              session,
              params.username,
              params.password,
              maxAttempts,
              autoRefresh,
            );
          } else {
            session.status = 'requires_action';
            session.currentOperation = 'Auto-CAPTCHA off — enter code or trigger AI manually';
            this.pushTimeline(
              session,
              'warning',
              'CAPTCHA detected; waiting for manual entry (Auto-CAPTCHA disabled in Settings).',
            );
            await this.captureFrame(session, true);
          }
        }
      }

      // Fast portal last-login / mobile-device inspection + grades browsing sequence
      if ((session.status as SessionConnectionStatus) === 'connected') {
        session.tempPassword = undefined;
        await this.inspectPortalLoginActivity(session);
        if (params.visitFeedAfterLogin !== false) {
          await this.browseGradesSequence(session);
        }
      }

      return this.toSnapshot(session);
    } catch (error) {
      session.tempPassword = undefined;
      const msg = error instanceof Error ? error.message : 'Browser connection failed.';
      session.status = 'error';
      session.lastError = msg;
      session.currentOperation = 'Connection failed';
      this.pushTimeline(session, 'error', msg);
      await this.captureFrame(session, true);
      return this.toSnapshot(session);
    }
  }

  private async waitForEmaktabHydration(session: ManagedSession, timeoutMs = 3500): Promise<void> {
    if (session.page.isClosed()) return;
    await session.page
      .waitForFunction(
        () => {
          const hasNav =
            document.querySelectorAll(
              'a[href*="marks"], a[href*="diary"], a[href*="kundalik"], a[href*="schedule"], a[href*="lessons"], a[href*="schools"], table',
            ).length > 0;
          const bodyLen = (document.body?.innerText || '').trim().length;
          return hasNav && bodyLen > 120;
        },
        undefined,
        { timeout: timeoutMs },
      )
      .catch(() => {});
  }

  private async waitForEmaktabContentReady(session: ManagedSession, timeoutMs = 2800): Promise<void> {
    if (session.page.isClosed()) return;
    await this.waitForEmaktabHydration(session, Math.min(timeoutMs, 2200));
    await session.page
      .waitForFunction(
        () => {
          const mainNodes = Array.from(
            document.querySelectorAll<HTMLElement>(
              'table td, [class*="mark" i], [class*="grade" i], [class*="lesson" i], [class*="subject" i], [class*="diary" i], [class*="feed" i] [class*="card" i]',
            ),
          );
          const visibleContent = mainNodes.filter((el) => {
            if (el.closest('nav, header')) return false;
            const r = el.getBoundingClientRect();
            const txt = (el.innerText || '').trim();
            return r.width > 18 && r.height > 14 && r.top >= 150 && r.top <= 760 && txt.length > 0;
          });
          return visibleContent.length >= 2;
        },
        undefined,
        { timeout: timeoutMs },
      )
      .catch(() => {});
  }

  private async hasVisibleGradesContent(session: ManagedSession): Promise<boolean> {
    if (session.page.isClosed()) return false;
    return session.page
      .evaluate(() => {
        // Check visible non-header, non-arrow text/cards/cells inside main viewport body (y: 230..760)
        const candidates = Array.from(
          document.querySelectorAll<HTMLElement>(
            'table, table td, table tr, [class*="mark" i], [class*="grade" i], [class*="subject" i], [class*="lesson" i], [class*="card" i], [class*="cell" i], [class*="row" i], [class*="item" i]',
          ),
        );

        let meaningfulCount = 0;
        for (const el of candidates) {
          if (el.closest('nav, header')) continue;
          const cls = `${el.className || ''}`.toLowerCase();
          if (cls.includes('arrow') || cls.includes('prev') || cls.includes('next')) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 24 || r.height < 16) continue;
          if (r.bottom < 235 || r.top > 760 || r.right < 80 || r.left > 1200) continue;
          const txt = (el.innerText || '').replace(/\s+/g, ' ').trim();
          // Ignore header/tab strip labels if matched accidentally
          if (
            !txt ||
            /^(текущая|по четвертям|рейтинг|100\s*%|\+|\-|сегодня|bugun|today)$/i.test(txt)
          ) {
            continue;
          }
          if (txt.length >= 1 && txt.length <= 280) {
            meaningfulCount += 1;
            if (meaningfulCount >= 3) return true;
          }
        }

        // Also check for non-blank <canvas> rendering in the central area
        const canvases = Array.from(document.querySelectorAll('canvas'));
        for (const canvas of canvases) {
          const r = canvas.getBoundingClientRect();
          if (r.width >= 200 && r.height >= 150 && r.bottom >= 260 && r.top <= 720) {
            try {
              const ctx = canvas.getContext('2d');
              if (ctx && canvas.width > 10 && canvas.height > 10) {
                const sample = ctx.getImageData(
                  Math.floor(canvas.width / 3),
                  Math.floor(canvas.height / 3),
                  Math.min(80, Math.floor(canvas.width / 3)),
                  Math.min(80, Math.floor(canvas.height / 3)),
                ).data;
                for (let i = 0; i < sample.length; i += 16) {
                  const rC = sample[i];
                  const gC = sample[i + 1];
                  const bC = sample[i + 2];
                  const aC = sample[i + 3];
                  if (aC > 20 && (rC < 245 || gC < 245 || bC < 245)) {
                    return true;
                  }
                }
              }
            } catch {
              // Ignore tainted canvas
            }
          }
        }

        // Check visible non-empty iframes in main viewport
        const iframes = Array.from(document.querySelectorAll('iframe'));
        for (const frame of iframes) {
          const r = frame.getBoundingClientRect();
          if (r.width >= 300 && r.height >= 200 && r.bottom >= 260 && r.top <= 740) {
            try {
              const doc = frame.contentDocument;
              if (doc && (doc.body?.innerText || '').trim().length > 25) {
                return true;
              }
            } catch {
              // Cross-origin iframe might still carry live grades
              return true;
            }
          }
        }

        return false;
      })
      .catch(() => false);
  }

  private async getVisibleGradesFingerprint(session: ManagedSession): Promise<string> {
    if (session.page.isClosed()) return '';
    return session.page
      .evaluate(() => {
        const els = Array.from(
          document.querySelectorAll<HTMLElement>(
            '[class*="mark" i], [class*="grade" i], [class*="card" i], table td',
          ),
        );
        const visibleTexts: string[] = [];
        for (const el of els) {
          if (el.closest('nav, header')) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 24 || r.height < 16) continue;
          if (r.right < 0 || r.left > window.innerWidth || r.bottom < 120 || r.top > 740) continue;
          const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
          if (t && t.length <= 120) visibleTexts.push(t);
          if (visibleTexts.length >= 18) break;
        }
        return visibleTexts.join('|');
      })
      .catch(() => '');
  }

  private async clickRightGradesArrow(
    session: ManagedSession,
    mode: 'feed' | 'diary',
  ): Promise<{ clicked: boolean; method: string }> {
    if (session.page.isClosed()) return { clicked: false, method: 'closed' };

    const target = await session.page
      .evaluate((activeMode) => {
        const isExcluded = (el: HTMLElement): boolean => {
          const meta = `${el.className || ''} ${el.id || ''} ${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''} ${el.getAttribute('data-testid') || ''}`.toLowerCase();
          const txt = (el.textContent || '').replace(/\s+/g, '').trim();
          if (
            meta.includes('prev') ||
            meta.includes('left') ||
            meta.includes('back') ||
            meta.includes('назад') ||
            meta.includes('orqa')
          ) {
            return true;
          }
          if (/^[<‹←]$/.test(txt)) return true;
          if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') {
            return true;
          }
          const style = window.getComputedStyle(el);
          if (
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.pointerEvents === 'none' ||
            Number(style.opacity || '1') < 0.15
          ) {
            return true;
          }
          return false;
        };

        const isVisibleRect = (r: DOMRect, minY: number, maxY: number, minX: number, maxX: number) =>
          r.width >= 16 &&
          r.width <= 68 &&
          r.height >= 16 &&
          r.height <= 68 &&
          r.top >= minY &&
          r.bottom <= maxY &&
          r.left >= minX &&
          r.right <= maxX;

        if (activeMode === 'feed') {
          // 1. Locate the "СЕГОДНЯ / BUGUN / TODAY" recent grades widget first
          const headings = Array.from(
            document.querySelectorAll<HTMLElement>('h1, h2, h3, h4, div, span, p, section'),
          );
          const todayNode = headings.find((el) => {
            if (el.children.length > 2) return false;
            const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
            return /^(сегодня|bugun|today)$/i.test(t);
          });

          const scopeRoot =
            todayNode?.closest('section, article, [class*="widget" i], [class*="block" i], [class*="card" i], [class*="marks" i]') ||
            todayNode?.parentElement?.parentElement ||
            null;

          if (scopeRoot) {
            const scopedCandidates = Array.from(
              scopeRoot.querySelectorAll<HTMLElement>(
                'button, a, [role="button"], [class*="next" i], [class*="arrow" i], [class*="right" i]',
              ),
            )
              .filter((el) => !isExcluded(el))
              .map((el) => ({ el, r: el.getBoundingClientRect() }))
              .filter(({ r }) => isVisibleRect(r, 120, 620, 200, 1180))
              .sort((a, b) => b.r.left - a.r.left);

            const scopedNext = scopedCandidates.find(({ el }) => {
              const meta = `${el.className || ''} ${el.getAttribute('aria-label') || ''}`.toLowerCase();
              const hasSvg = Boolean(el.querySelector('svg'));
              const txt = (el.textContent || '').trim();
              return (
                hasSvg ||
                /^[>›→]$/.test(txt) ||
                meta.includes('next') ||
                meta.includes('right') ||
                meta.includes('arrow')
              );
            });

            if (scopedNext) {
              return {
                x: Math.round(scopedNext.r.left + scopedNext.r.width / 2),
                y: Math.round(scopedNext.r.top + scopedNext.r.height / 2),
                method: 'feed-scoped-right',
              };
            }
          }
        }

        // 2. Explicit right/next selectors anywhere in upper-middle content area
        const explicitSelectors = [
          '[class*="marks" i] [class*="next" i]',
          '[class*="marks" i] [class*="right" i]',
          '[class*="mark" i] [class*="next" i]',
          '[class*="carousel" i] [class*="next" i]',
          '[class*="slider" i] [class*="next" i]',
          '[aria-label*="next" i]',
          '[aria-label*="вперед" i]',
          '[aria-label*="keyingi" i]',
        ];

        const explicitMatches: Array<{ x: number; y: number; left: number; method: string }> = [];
        for (const sel of explicitSelectors) {
          const els = Array.from(document.querySelectorAll<HTMLElement>(sel));
          for (const el of els) {
            if (el.closest('nav, header') || isExcluded(el)) continue;
            const r = el.getBoundingClientRect();
            if (isVisibleRect(r, 140, 680, 240, 1260)) {
              explicitMatches.push({
                x: Math.round(r.left + r.width / 2),
                y: Math.round(r.top + r.height / 2),
                left: r.left,
                method: 'explicit-next',
              });
            }
          }
        }
        if (explicitMatches.length > 0) {
          explicitMatches.sort((a, b) => b.left - a.left);
          const pick = explicitMatches[0];
          return { x: pick.x, y: pick.y, method: pick.method };
        }

        // 3. Fallback: rightmost circular SVG/chevron button in content band
        const clickables = Array.from(
          document.querySelectorAll<HTMLElement>(
            'button, [role="button"], span[class*="arrow" i], div[class*="arrow" i], div[class*="next" i]',
          ),
        );
        const chevrons = clickables
          .filter((el) => !el.closest('nav, header') && !isExcluded(el))
          .map((el) => ({ el, r: el.getBoundingClientRect() }))
          .filter(({ el, r }) => {
            const hasSvgOrChevron =
              Boolean(el.querySelector('svg')) || /^[>›→]$/.test((el.textContent || '').trim());
            const minX = activeMode === 'feed' ? 320 : 850;
            return hasSvgOrChevron && isVisibleRect(r, 170, 620, minX, 1260);
          })
          .sort((a, b) => b.r.left - a.r.left);

        if (chevrons.length > 0) {
          const pick = chevrons[0];
          return {
            x: Math.round(pick.r.left + pick.r.width / 2),
            y: Math.round(pick.r.top + pick.r.height / 2),
            method: 'rightmost-chevron',
          };
        }

        return null;
      }, mode)
      .catch(() => null);

    if (!target) return { clicked: false, method: 'not-found' };

    await session.page.mouse.move(target.x, target.y).catch(() => {});
    await session.page.mouse.click(target.x, target.y).catch(() => {});
    return { clicked: true, method: target.method };
  }

  private async clickLeftDiaryArrow(session: ManagedSession): Promise<boolean> {
    if (session.page.isClosed()) return false;
    const target = await session.page
      .evaluate(() => {
        const clickables = Array.from(
          document.querySelectorAll<HTMLElement>(
            'button, [role="button"], [class*="prev" i], [class*="left" i], [class*="arrow" i]',
          ),
        );
        const match = clickables.find((el) => {
          if (el.closest('nav, header')) return false;
          if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') {
            return false;
          }
          const r = el.getBoundingClientRect();
          const hasSvgOrChevron =
            Boolean(el.querySelector('svg')) || /^[<‹←]$/.test((el.textContent || '').trim());
          return (
            hasSvgOrChevron &&
            r.width >= 16 &&
            r.width <= 68 &&
            r.height >= 16 &&
            r.height <= 68 &&
            r.top >= 200 &&
            r.bottom <= 650 &&
            r.left >= 10 &&
            r.left <= 240
          );
        });
        if (!match) return null;
        const r = match.getBoundingClientRect();
        return {
          x: Math.round(r.left + r.width / 2),
          y: Math.round(r.top + r.height / 2),
        };
      })
      .catch(() => null);

    if (!target) return false;
    await session.page.mouse.click(target.x, target.y).catch(() => {});
    return true;
  }

  private async browseGradesSequence(session: ManagedSession): Promise<void> {
    if (session.page.isClosed()) return;
    try {
      // 1. Always start on /userfeed so the "СЕГОДНЯ / BUGUN" grade cards carousel is visible
      const curUrl = session.page.url();
      if (!curUrl.includes('userfeed')) {
        await session.page
          .goto('https://emaktab.uz/userfeed', { waitUntil: 'domcontentloaded', timeout: 12000 })
          .catch(() => {});
      }

      const speed = session.speedMultiplier;
      await this.waitForEmaktabContentReady(session, scaledWait(2600, speed, 1000));
      await session.page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
      await session.page.waitForTimeout(scaledWait(220, speed, 40));
      await this.captureFrame(session, true);

      session.currentOperation = 'Showing grades and advancing arrow carousel';
      this.pushTimeline(session, 'action', 'Scanning recent grades carousel on eMaktab feed.');
      this.emitSessionUpdate(session);

      // Step through the grades carousel via the right arrow (>) visibly on /userfeed
      const maxCarouselSteps = speed >= 4 ? 1 : speed >= 2 ? 2 : 3;
      let prevFingerprint = await this.getVisibleGradesFingerprint(session);
      for (let step = 1; step <= maxCarouselSteps; step++) {
        const arrowRes = await this.clickRightGradesArrow(session, 'feed');
        if (!arrowRes.clicked) break;

        session.currentOperation = `Advancing grades carousel (${step}/${maxCarouselSteps})`;
        this.pushTimeline(session, 'action', `Clicked grades right arrow (${step}/${maxCarouselSteps}).`);
        await session.page.waitForTimeout(scaledWait(420, speed, 70));
        await this.captureFrame(session, true);

        const nextFingerprint = await this.getVisibleGradesFingerprint(session);
        if (nextFingerprint && nextFingerprint === prevFingerprint && step >= 2) {
          break;
        }
        prevFingerprint = nextFingerprint;
      }

      // 2. Check Diary / Marks page ("Дневник" / "Baholar"), protecting against blank white viewports
      const gradesLink = await session.page
        .evaluate(() => {
          const links = Array.from(document.querySelectorAll('a[href]')) as HTMLAnchorElement[];
          const priorityGroups = [
            ['marks', 'baholar', 'оценки', 'grades'],
            ['diary', 'kundalik', 'дневник'],
          ];
          for (const group of priorityGroups) {
            for (const kw of group) {
              const found = links.find((a) => {
                const text = (a.textContent || '').toLowerCase();
                const href = (a.href || '').toLowerCase();
                return (
                  href.includes('emaktab.uz') &&
                  !href.includes('#') &&
                  (text.includes(kw) || href.includes(kw))
                );
              });
              if (found) {
                return {
                  text: (found.textContent || '').replace(/\s+/g, ' ').trim(),
                  href: found.href,
                };
              }
            }
          }
          return null;
        })
        .catch(() => null);

      if (gradesLink && isAllowedEmaktabUrl(gradesLink.href)) {
        session.currentOperation = `Opening ${gradesLink.text || 'Grades / Diary'}`;
        this.pushTimeline(session, 'action', `Opening "${gradesLink.text}" (${gradesLink.href})`);
        await session.page
          .goto(gradesLink.href, { waitUntil: 'domcontentloaded', timeout: 10000 })
          .catch(() => {});
        await this.waitForEmaktabContentReady(session, scaledWait(2800, speed, 950));
        await session.page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
        await session.page.waitForTimeout(scaledWait(250, speed, 40));

        let diaryVisible = await this.hasVisibleGradesContent(session);

        // If Dnevnik "Текущая" renders blank white, try switching to "По четвертям / Quarter" tab
        if (!diaryVisible) {
          const clickedQuarterTab = await session.page
            .evaluate(() => {
              const buttons = Array.from(
                document.querySelectorAll<HTMLElement>('button, a, [role="tab"], [role="button"]'),
              );
              const tab = buttons.find((el) => {
                const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
                return (
                  txt.includes('четверт') ||
                  txt.includes('chorak') ||
                  txt.includes('quarter') ||
                  txt.includes('итог')
                );
              });
              if (!tab) return false;
              tab.click();
              return true;
            })
            .catch(() => false);

          if (clickedQuarterTab) {
            session.currentOperation = 'Opening quarter grades table';
            this.pushTimeline(session, 'action', 'Switched Diary view to Quarter grades tab.');
            await this.waitForEmaktabContentReady(session, scaledWait(2400, speed, 900));
            await session.page.waitForTimeout(scaledWait(380, speed, 70));
            diaryVisible = await this.hasVisibleGradesContent(session);
          }
        }

        // If still blank, try clicking the left (<) arrow on Dnevnik to reveal populated columns
        if (!diaryVisible) {
          const movedLeft = await this.clickLeftDiaryArrow(session);
          if (movedLeft) {
            await session.page.waitForTimeout(scaledWait(450, speed, 80));
            diaryVisible = await this.hasVisibleGradesContent(session);
          }
        }

        if (diaryVisible) {
          await this.captureFrame(session, true);
          const diaryArrow = await this.clickRightGradesArrow(session, 'diary');
          if (diaryArrow.clicked) {
            await session.page.waitForTimeout(scaledWait(420, speed, 70));
            const stillVisible = await this.hasVisibleGradesContent(session);
            if (stillVisible) {
              await this.captureFrame(session, true);
            }
          }
        }

        // Always return cleanly to eMaktab home page (/userfeed) after inspecting grades/diary
        if (!session.page.isClosed() && !session.page.url().includes('userfeed')) {
          session.currentOperation = 'Returning to eMaktab home page (/userfeed)';
          this.pushTimeline(
            session,
            'info',
            'Grades check complete; returning to eMaktab home page (/userfeed).',
          );
          await session.page
            .goto('https://emaktab.uz/userfeed', { waitUntil: 'domcontentloaded', timeout: 10000 })
            .catch(() => {});
          await this.waitForEmaktabContentReady(session, scaledWait(2400, speed, 900));
          await session.page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
          await session.page.waitForTimeout(scaledWait(250, speed, 40));
          await this.captureFrame(session, true);
        }
      }

      session.currentUrl = session.page.url();
      session.currentOperation = `Grades inspected · Home (${session.currentUrl})`;
      this.pushTimeline(session, 'success', `Completed grades check on ${session.currentUrl}`);
      this.emitSessionUpdate(session);
    } catch {
      // Non-fatal: keep authenticated session active even if grade navigation timed out
    }
  }

  public async browseGrades(uid: string, accountId: string): Promise<SessionSnapshot | null> {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session || session.page.isClosed()) return null;
    await this.browseGradesSequence(session);
    return this.toSnapshot(session);
  }

  private async inspectPortalLoginActivity(
    session: ManagedSession,
    deep = false,
  ): Promise<void> {
    if (session.page.isClosed()) return;
    try {
      const origin = new URL(session.page.url()).origin;
      if (!isAllowedEmaktabUrl(origin)) return;

      const extraction = await session.page.evaluate(async ({ probeDeep, speed }) => {
        const cleanText = (s: string | null | undefined): string =>
          (s || '').replace(/\s+/g, ' ').trim();

        const classifyDevice = (txt: string, hasMobileIcon = false): {
          deviceType: 'mobile' | 'desktop' | 'unknown';
          deviceLabel: string;
        } => {
          const low = txt.toLowerCase();
          const mobileMatch =
            low.match(
              /(android|iphone|ipad|ios|mobile\s*app|мобильн\S*\s*приложени\S*|с\s*мобильн\S*|mobil\s*ilova|telefondan|smartfon|xiaomi|redmi|samsung|huawei|poco|vivo|oppo|realme|emaktab\s*app|chrome\s*mobile|safari\s*mobile)/i,
            ) ||
            (hasMobileIcon ? ['Mobil qurilma / Phone'] : null);

          if (mobileMatch) {
            return {
              deviceType: 'mobile',
              deviceLabel: mobileMatch[0].trim(),
            };
          }
          const desktopMatch = low.match(
            /(windows(?:\s*\d+)?|mac\s*os|macintosh|linux|ubuntu|kompyuter|компьютер|desktop|chrome|firefox|edge|opera|yandex)/i,
          );
          if (desktopMatch) {
            return {
              deviceType: 'desktop',
              deviceLabel: desktopMatch[0].trim(),
            };
          }
          if (low.includes('мобил') || low.includes('phone') || low.includes('telefon')) {
            return { deviceType: 'mobile', deviceLabel: 'Mobile' };
          }
          return { deviceType: 'unknown', deviceLabel: '' };
        };

        const datePattern =
          /(\d{2}[./-]\d{2}[./-]\d{2,4}(?:\s*,?\s*\d{1,2}:\d{2}(?::\d{2})?)?|\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(?::\d{2})?|(?:сегодня|вчера|позавчера|bugun|kecha|today|yesterday)(?:\s*(?:в|at|soat)?\s*\d{1,2}:\d{2})?)/i;
        const ipPattern = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;

        const parseDoc = (
          doc: Document,
          sourceUrl: string,
        ): {
          lastActivityAt: string;
          lastDevice: string;
          deviceType: 'mobile' | 'desktop' | 'unknown';
          source: string;
          records: Array<{
            timestamp: string;
            device: string;
            deviceType: 'mobile' | 'desktop' | 'unknown';
            ip?: string;
            raw: string;
          }>;
        } => {
          const records: Array<{
            timestamp: string;
            device: string;
            deviceType: 'mobile' | 'desktop' | 'unknown';
            ip?: string;
            raw: string;
          }> = [];

          // 1. Look for explicit login / session / device history rows
          const rowSelectors =
            'table tr, [class*="session" i], [class*="history" i] li, [class*="login" i] li, [class*="device" i], [class*="activity" i] li';
          const rowCandidates = Array.from(doc.querySelectorAll(rowSelectors)).slice(0, 120);

          for (const el of rowCandidates) {
            const txt = cleanText(el.textContent);
            if (!txt || txt.length < 6 || txt.length > 320) continue;
            const dateMatch = txt.match(datePattern);
            const hasMobileIcon = Boolean(
              el.querySelector(
                '[class*="mobile" i], [class*="phone" i], [title*="мобил" i], [title*="phone" i], [title*="telefon" i]',
              ),
            );
            const dev = classifyDevice(txt, hasMobileIcon);

            const hasContextKw =
              /вход|сесси|устройств|kirish|sessiy|qurilma|login|session|device|android|iphone|ios|windows|chrome|safari|мобил/i.test(
                txt,
              );
            if ((dateMatch && (dev.deviceType !== 'unknown' || hasContextKw)) || (hasContextKw && dev.deviceType !== 'unknown')) {
              const ipMatch = txt.match(ipPattern);
              const ts = dateMatch ? dateMatch[0].trim() : '';
              records.push({
                timestamp: ts,
                device: dev.deviceLabel || (dev.deviceType === 'mobile' ? 'Mobile' : ''),
                deviceType: dev.deviceType,
                ip: ipMatch ? ipMatch[0] : undefined,
                raw: txt.slice(0, 220),
              });
            }
          }

          // 2. Look for "Last visit / Последний визит / Oxirgi tashrif" line in profile/header
          let visitAt = '';
          let visitDevice = '';
          let visitDeviceType: 'mobile' | 'desktop' | 'unknown' = 'unknown';

          const visitLabels =
            /(?:последний визит|последняя активность|был(?:а)? в сети|последний вход|oxirgi tashrif|so['‘’]nggi tashrif|oxirgi kirish|last visit|last login|last seen)\s*:?\s*([^\n|•]{3,120})/i;
          const containers = Array.from(
            doc.querySelectorAll('p, div, span, li, td, dd, dt, header'),
          ).slice(0, 350);

          for (const el of containers) {
            if (el.children.length > 6) continue;
            const txt = cleanText(el.textContent);
            if (!txt || txt.length > 220) continue;
            const match = txt.match(visitLabels);
            if (match && match[1]) {
              const candidateVal = cleanText(match[1]);
              const dateM = candidateVal.match(datePattern);
              visitAt = dateM ? dateM[0].trim() : candidateVal.slice(0, 80);
              const hasMobIcon = Boolean(
                el.querySelector(
                  '[class*="mobile" i], [class*="phone" i], [title*="мобил" i], [title*="phone" i], [title*="telefon" i]',
                ) ||
                  el.parentElement?.querySelector(
                    '[class*="mobile" i], [class*="phone" i], [title*="мобил" i]',
                  ),
              );
              const dev = classifyDevice(`${txt} ${candidateVal}`, hasMobIcon);
              visitDevice = dev.deviceLabel;
              visitDeviceType = dev.deviceType;
              break;
            }
          }

          const deduped: typeof records = [];
          const seen = new Set<string>();
          for (const r of records) {
            const key = `${r.timestamp}|${r.device}|${r.raw.slice(0, 60)}`;
            if (!seen.has(key)) {
              seen.add(key);
              deduped.push(r);
            }
          }

          const firstRec = deduped[0];
          const bestAt = visitAt || firstRec?.timestamp || '';
          const bestDev = visitDevice || firstRec?.device || '';
          const bestType =
            visitDeviceType !== 'unknown'
              ? visitDeviceType
              : firstRec?.deviceType || 'unknown';

          return {
            lastActivityAt: bestAt,
            lastDevice: bestDev,
            deviceType: bestType,
            source: sourceUrl,
            records: deduped.slice(0, 10),
          };
        };

        // Parse current page first
        const best = parseDoc(document, window.location.href);

        // Collect real profile/settings/security links from current DOM
        const discoveredUrls = new Set<string>();
        const links = Array.from(document.querySelectorAll('a[href]')) as HTMLAnchorElement[];
        for (const a of links) {
          const href = a.href || '';
          if (!href.startsWith('http') || !href.includes('emaktab.uz')) continue;
          const lowerHref = href.toLowerCase();
          const lowerText = cleanText(a.textContent).toLowerCase();
          if (
            lowerHref.includes('/user/settings') ||
            lowerHref.includes('/user/security') ||
            lowerHref.includes('/user/user') ||
            lowerHref.includes('profile') ||
            lowerHref.includes('security') ||
            lowerHref.includes('history') ||
            lowerHref.includes('session') ||
            /настройки|безопасност|история вход|профил|sozlamalar|xavfsizlik|kirish tarixi|profil/i.test(
              lowerText,
            )
          ) {
            discoveredUrls.add(href);
          }
        }

        // Add standard eMaktab / Dnevnik profile & security endpoints on same origin
        const candidatePaths = [
          '/user/settings',
          '/user/security',
          '/v2/user/settings',
          '/user/history',
          '/security',
        ];
        for (const p of candidatePaths) {
          discoveredUrls.add(`${window.location.origin}${p}`);
        }

        const urlsToProbe = Array.from(discoveredUrls).slice(
          0,
          probeDeep ? 6 : speed >= 4 ? 1 : 2,
        );

        const fetchResults = await Promise.all(
          urlsToProbe.map(async (targetUrl) => {
            try {
              const ctrl = new AbortController();
              const timer = setTimeout(
                () => ctrl.abort(),
                probeDeep ? 2800 : speed >= 4 ? 700 : 1200,
              );
              const res = await fetch(targetUrl, {
                credentials: 'include',
                signal: ctrl.signal,
              });
              clearTimeout(timer);
              if (!res.ok || res.url.includes('login.emaktab.uz')) return null;
              const ct = res.headers.get('content-type') || '';
              if (!ct.includes('text/html')) return null;
              const html = await res.text();
              if (!html || html.length < 200) return null;
              const doc = new DOMParser().parseFromString(html, 'text/html');
              return parseDoc(doc, res.url || targetUrl);
            } catch {
              return null;
            }
          }),
        );

        let finalAt = best.lastActivityAt;
        let finalDevice = best.lastDevice;
        let finalType = best.deviceType;
        let finalSource = best.lastActivityAt || best.records.length > 0 ? best.source : '';
        const mergedRecords = [...best.records];

        for (const res of fetchResults) {
          if (!res) continue;
          if (res.records.length > 0) {
            for (const rec of res.records) {
              if (!mergedRecords.some((m) => m.raw === rec.raw)) {
                mergedRecords.push(rec);
              }
            }
          }
          const scoreRes =
            (res.records.length > 0 ? 3 : 0) +
            (res.deviceType === 'mobile' ? 2 : res.deviceType === 'desktop' ? 1 : 0) +
            (res.lastActivityAt ? 1 : 0);
          const scoreBest =
            (finalAt ? 1 : 0) +
            (finalType === 'mobile' ? 2 : finalType === 'desktop' ? 1 : 0);
          if (scoreRes > scoreBest && (res.lastActivityAt || res.records.length > 0)) {
            finalAt = res.lastActivityAt || res.records[0]?.timestamp || finalAt;
            finalDevice = res.lastDevice || res.records[0]?.device || finalDevice;
            finalType = res.deviceType !== 'unknown' ? res.deviceType : finalType;
            finalSource = res.source;
          }
        }

        return {
          lastActivityAt: finalAt,
          lastDevice: finalDevice,
          deviceType: finalType,
          source: finalSource,
          records: mergedRecords.slice(0, 10),
        };
      }, { probeDeep: deep, speed: session.speedMultiplier });

      if (extraction.lastActivityAt || extraction.records.length > 0 || extraction.lastDevice) {
        session.portalLastActivityAt =
          extraction.lastActivityAt || extraction.records[0]?.timestamp || null;
        session.portalLastDevice =
          extraction.lastDevice || extraction.records[0]?.device || null;
        session.portalDeviceType = extraction.deviceType;
        session.portalLoginSource = extraction.source || session.currentUrl;
        session.portalRecentLogins = extraction.records;

        const devSuffix = session.portalLastDevice
          ? ` · ${session.portalLastDevice}`
          : session.portalDeviceType === 'mobile'
            ? ' · Mobile'
            : '';
        this.pushTimeline(
          session,
          'info',
          `Portal login info (${session.portalDeviceType}): ${session.portalLastActivityAt || 'Detected'}${devSuffix}`,
        );
        this.emitSessionUpdate(session);
      }
    } catch {
      // Non-fatal: portal history inspection never breaks authentication
    }
  }

  public async refreshPortalLoginActivity(
    uid: string,
    accountId: string,
  ): Promise<SessionSnapshot | null> {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session || session.page.isClosed()) return null;
    await this.inspectPortalLoginActivity(session, true);
    return this.toSnapshot(session);
  }

  public async archiveAndReleaseContext(uid: string, accountId: string): Promise<SessionSnapshot | null> {
    const key = this.sessionKey(uid, accountId);
    const session = this.sessions.get(key);
    if (!session) return this.archivedProofs.get(key) || null;
    session.tempPassword = undefined;

    await this.captureFrame(session, true);
    const snap = this.toSnapshot(session);
    snap.currentOperation = `${snap.currentOperation} (verified · context released)`;
    snap.timeline = [
      {
        id: `${Date.now()}-archive`,
        timestamp: new Date().toISOString(),
        type: 'info' as const,
        message: 'Verified login proof saved; browser memory released for batch queue.',
      },
      ...snap.timeline,
    ].slice(0, 80);

    if (session.captureTimer) {
      clearInterval(session.captureTimer);
      session.captureTimer = null;
    }
    this.sessions.delete(key);
    this.archivedProofs.set(key, snap);
    await session.context.close().catch(() => {});
    this.emit(`update:${uid}`, snap);
    return snap;
  }

  private async evaluateAuthState(session: ManagedSession): Promise<void> {
    const url = session.page.url();
    session.currentUrl = url;
    session.pageTitle = await session.page.title().catch(() => '');

    const captchaInput = session.page.locator('input[name="Captcha.Input"]');
    const capCount = await captchaInput.count().catch(() => 0);
    const captchaVisible =
      capCount > 0 && (await captchaInput.isVisible().catch(() => false));

    if (captchaVisible) {
      session.status = 'requires_action';
      session.lastError = null;
      session.currentOperation = 'CAPTCHA verification required — complete on Live Browser view';
      this.pushTimeline(
        session,
        'warning',
        'eMaktab displayed a CAPTCHA challenge. Complete it interactively in Live Browser Activity.',
      );
      return;
    }

    if (url.includes('login.emaktab.uz')) {
      const pageErrorText = await session.page
        .evaluate(() => {
          const candidates = document.querySelectorAll(
            '.message, .error, .login__error, .field-validation-error, .validation-summary-errors, [class*="error"]',
          );
          const texts: string[] = [];
          candidates.forEach((el) => {
            const rect = (el as HTMLElement).getBoundingClientRect();
            const style = window.getComputedStyle(el);
            if (
              rect.width <= 0 ||
              rect.height <= 0 ||
              style.display === 'none' ||
              style.visibility === 'hidden'
            ) {
              return;
            }
            const txt = el.textContent?.trim();
            if (txt && txt.length > 2) texts.push(txt);
          });
          return Array.from(new Set(texts)).slice(0, 3).join(' · ');
        })
        .catch(() => '');

      if (pageErrorText) {
        session.status = 'error';
        session.lastError = pageErrorText;
        session.currentOperation = 'Authentication rejected by eMaktab';
        this.pushTimeline(session, 'error', `eMaktab response: ${pageErrorText}`);
      } else {
        session.status = 'requires_action';
        session.currentOperation = 'Waiting on login.emaktab.uz — review live viewport';
        this.pushTimeline(session, 'warning', 'Still on login page; user review may be needed.');
      }
      return;
    }

    // Check if redirected to 2FA / phone verification / consent page
    const lowerUrl = url.toLowerCase();
    if (lowerUrl.includes('twofactor') || lowerUrl.includes('2fa') || lowerUrl.includes('verify')) {
      session.status = 'requires_action';
      session.currentOperation = 'Two-factor verification required on live browser';
      this.pushTimeline(session, 'warning', '2FA verification detected. Complete verification manually.');
      return;
    }

    if (isAllowedEmaktabUrl(url)) {
      const wasConnected = session.status === 'connected';
      session.status = 'connected';
      session.lastError = null;
      if (!session.lastLoginAt) {
        session.lastLoginAt = new Date().toISOString();
      }
      if (!wasConnected) {
        session.currentOperation = 'Authenticated session active';
        this.pushTimeline(session, 'success', `Authenticated on ${url}`);
      }
    }
  }

  public pauseSession(uid: string, accountId: string): SessionSnapshot | null {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session) return null;
    if (!session.paused) {
      session.previousActiveStatus = session.status;
      session.paused = true;
      session.status = 'paused';
      session.currentOperation = 'Automation paused by user';
      this.pushTimeline(session, 'warning', 'Automation paused.');
      this.emitSessionUpdate(session);
    }
    return this.toSnapshot(session);
  }

  public resumeSession(uid: string, accountId: string): SessionSnapshot | null {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session) return null;
    if (session.paused) {
      session.paused = false;
      session.status =
        session.previousActiveStatus === 'paused' ? 'connected' : session.previousActiveStatus;
      session.currentOperation = 'Automation resumed';
      this.pushTimeline(session, 'info', 'Automation resumed.');
      this.emitSessionUpdate(session);
    }
    return this.toSnapshot(session);
  }

  public async stopSession(uid: string, accountId: string): Promise<void> {
    const key = this.sessionKey(uid, accountId);
    const archived = this.archivedProofs.get(key);
    this.archivedProofs.delete(key);
    const session = this.sessions.get(key);
    if (!session) {
      if (archived) {
        this.emit(`update:${uid}`, {
          ...archived,
          status: 'disconnected',
          currentUrl: '',
          currentOperation: 'Session closed',
          frameDataUrl: null,
        } satisfies SessionSnapshot);
      }
      return;
    }
    if (session.captureTimer) {
      clearInterval(session.captureTimer);
      session.captureTimer = null;
    }
    session.tempPassword = undefined;
    this.sessions.delete(key);
    await session.context.close().catch(() => {});
    this.emit(`update:${uid}`, {
      accountId,
      accountLabel: session.accountLabel,
      username: session.username,
      status: 'disconnected',
      currentUrl: '',
      pageTitle: '',
      currentOperation: 'Session closed',
      lastError: null,
      lastLoginAt: session.lastLoginAt,
      portalLastActivityAt: session.portalLastActivityAt,
      portalLastDevice: session.portalLastDevice,
      portalDeviceType: session.portalDeviceType,
      portalLoginSource: session.portalLoginSource,
      portalRecentLogins: session.portalRecentLogins,
      paused: false,
      frameDataUrl: null,
      frameUpdatedAt: new Date().toISOString(),
      timeline: [
        {
          id: `${Date.now()}-stop`,
          timestamp: new Date().toISOString(),
          type: 'info' as const,
          message: 'Isolated browser context closed cleanly.',
        },
        ...session.timeline,
      ].slice(0, 80),
    } satisfies SessionSnapshot);
  }

  public async stopAllUserSessions(uid: string): Promise<void> {
    const keys: string[] = [];
    for (const session of this.sessions.values()) {
      if (session.uid === uid) {
        keys.push(session.accountId);
      }
    }
    for (const [k, proof] of this.archivedProofs.entries()) {
      if (k.startsWith(`${uid}::`) && !keys.includes(proof.accountId)) {
        keys.push(proof.accountId);
      }
    }
    await Promise.all(keys.map((accountId) => this.stopSession(uid, accountId)));
  }

  public async interactClick(
    uid: string,
    accountId: string,
    x: number,
    y: number,
  ): Promise<SessionSnapshot | null> {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session || session.page.isClosed()) return null;
    const clampedX = Math.max(0, Math.min(BROWSER_VIEWPORT_WIDTH, Math.round(x)));
    const clampedY = Math.max(0, Math.min(BROWSER_VIEWPORT_HEIGHT, Math.round(y)));
    await session.page.mouse.click(clampedX, clampedY);
    this.pushTimeline(session, 'action', `Clicked viewport at (${clampedX}, ${clampedY}).`);
    await session.page.waitForTimeout(scaledWait(450, session.speedMultiplier, 180));
    await this.evaluateAuthState(session).catch(() => {});
    await this.captureFrame(session, true);
    return this.toSnapshot(session);
  }

  public async interactType(
    uid: string,
    accountId: string,
    text: string,
    submitEnter = false,
  ): Promise<SessionSnapshot | null> {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session || session.page.isClosed()) return null;
    if (text) {
      await session.page.keyboard.type(text, { delay: 18 });
      this.pushTimeline(session, 'action', 'Typed input into focused element on live page.');
    }
    if (submitEnter) {
      await session.page.keyboard.press('Enter');
      this.pushTimeline(session, 'action', 'Pressed Enter on live page.');
      await session.page.waitForTimeout(scaledWait(850, session.speedMultiplier, 320));
      await this.evaluateAuthState(session).catch(() => {});
    }
    await this.captureFrame(session, true);
    return this.toSnapshot(session);
  }

  public async interactKey(
    uid: string,
    accountId: string,
    key: string,
  ): Promise<SessionSnapshot | null> {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session || session.page.isClosed()) return null;
    const allowedKeys = ['Enter', 'Tab', 'Backspace', 'Escape', 'ArrowDown', 'ArrowUp'];
    if (!allowedKeys.includes(key)) return this.toSnapshot(session);
    await session.page.keyboard.press(key);
    this.pushTimeline(session, 'action', `Pressed ${key}.`);
    await session.page.waitForTimeout(scaledWait(550, session.speedMultiplier, 220));
    await this.evaluateAuthState(session).catch(() => {});
    await this.captureFrame(session, true);
    return this.toSnapshot(session);
  }

  public async reloadSession(uid: string, accountId: string): Promise<SessionSnapshot | null> {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session || session.page.isClosed()) return null;
    session.currentOperation = 'Reloading active page';
    await session.page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
    this.pushTimeline(session, 'info', 'Reloaded current page.');
    await this.evaluateAuthState(session);
    await this.captureFrame(session, true);
    return this.toSnapshot(session);
  }

  public async navigateAllowedUrl(
    uid: string,
    accountId: string,
    targetUrl: string,
  ): Promise<SessionSnapshot | null> {
    if (!isAllowedEmaktabUrl(targetUrl)) {
      throw new Error('Blocked navigation: Only emaktab.uz domains are permitted.');
    }
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session || session.page.isClosed()) return null;
    session.currentOperation = `Navigating to ${targetUrl}`;
    this.pushTimeline(session, 'action', `Navigating to ${targetUrl}`);
    await session.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await session.page.waitForTimeout(800);
    await this.evaluateAuthState(session);
    await this.captureFrame(session, true);
    return this.toSnapshot(session);
  }

  public async inspectCurrentPage(uid: string, accountId: string): Promise<PageInspectionResult | null> {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session || session.page.isClosed()) return null;

    const inspection = await session.page.evaluate(() => {
      const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
        .map((el) => el.textContent?.trim() || '')
        .filter(Boolean)
        .slice(0, 12);

      const navLinks = Array.from(document.querySelectorAll('a[href]'))
        .map((a) => ({
          text: (a.textContent || '').replace(/\s+/g, ' ').trim(),
          href: (a as HTMLAnchorElement).href,
        }))
        .filter((l) => l.text.length > 0 && l.text.length < 60 && l.href.includes('emaktab.uz'))
        .slice(0, 25);

      const tables = Array.from(document.querySelectorAll('table'))
        .slice(0, 4)
        .map((table) => {
          const headers = Array.from(table.querySelectorAll('th'))
            .map((th) => th.textContent?.trim() || '')
            .filter(Boolean);
          const rows = Array.from(table.querySelectorAll('tbody tr, tr'))
            .slice(0, 20)
            .map((tr) =>
              Array.from(tr.querySelectorAll('td, th')).map((cell) =>
                (cell.textContent || '').replace(/\s+/g, ' ').trim(),
              ),
            )
            .filter((r) => r.some(Boolean));
          return { headers, rows };
        });

      const textBlocks = Array.from(
        document.querySelectorAll(
          'main p, main li, .feed-item, .notification, article, .panel, [class*="card" i], [class*="mark" i], [class*="lesson" i], [class*="schedule" i]',
        ),
      )
        .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
        .filter((t) => t.length > 6 && t.length < 320)
        .slice(0, 20);

      return {
        url: window.location.href,
        title: document.title,
        headings,
        navLinks,
        tables,
        textBlocks,
      };
    });

    return inspection;
  }

  public async clickVisibleLinkByKeywords(
    uid: string,
    accountId: string,
    keywords: string[],
  ): Promise<{ clickedText: string | null; inspection: PageInspectionResult | null }> {
    const session = this.sessions.get(this.sessionKey(uid, accountId));
    if (!session || session.page.isClosed()) {
      return { clickedText: null, inspection: null };
    }
    if (session.paused) {
      throw new Error('Automation is paused. Resume the session to continue.');
    }

    await this.waitForEmaktabHydration(session, 4500);

    const matchedHrefAndText = await session.page.evaluate((kws) => {
      const links = Array.from(document.querySelectorAll('a[href]')) as HTMLAnchorElement[];
      for (const kw of kws) {
        const lowerKw = kw.toLowerCase();
        const found = links.find((a) => {
          const text = (a.textContent || '').toLowerCase();
          const href = (a.href || '').toLowerCase();
          return (
            href.includes('emaktab.uz') &&
            (text.includes(lowerKw) || href.includes(lowerKw))
          );
        });
        if (found) {
          return {
            text: (found.textContent || '').replace(/\s+/g, ' ').trim(),
            href: found.href,
          };
        }
      }
      return null;
    }, keywords);

    if (!matchedHrefAndText || !isAllowedEmaktabUrl(matchedHrefAndText.href)) {
      const inspection = await this.inspectCurrentPage(uid, accountId);
      return { clickedText: null, inspection };
    }

    session.currentOperation = `Opening ${matchedHrefAndText.text || matchedHrefAndText.href}`;
    this.pushTimeline(
      session,
      'action',
      `Navigating to "${matchedHrefAndText.text}" (${matchedHrefAndText.href})`,
    );
    await session.page.goto(matchedHrefAndText.href, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    await this.waitForEmaktabHydration(session, 5000);
    await session.page.waitForTimeout(550);
    await this.evaluateAuthState(session);
    await this.captureFrame(session, true);
    const inspection = await this.inspectCurrentPage(uid, accountId);
    return { clickedText: matchedHrefAndText.text, inspection };
  }
}

export const browserManager = new BrowserSessionManager();
