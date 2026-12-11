import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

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

  const cacheRoots = ['/ms-playwright', path.join(os.homedir(), '.cache', 'ms-playwright')];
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

class BrowserSessionManager extends EventEmitter {
  private browser: Browser | null = null;
  private browserLaunchPromise: Promise<Browser> | null = null;
  private sessions = new Map<string, ManagedSession>();
  private sseSubscriberCounts = new Map<string, number>();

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
    const executablePath = resolveChromiumExecutablePath();
    this.browserLaunchPromise = chromium
      .launch({
        headless: true,
        ...(executablePath ? { executablePath } : {}),
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      })
      .then((b) => {
        this.browser = b;
        b.on('disconnected', () => {
          this.browser = null;
        });
        this.browserLaunchPromise = null;
        return b;
      })
      .catch((err) => {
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
        await new Promise((r) => setTimeout(r, 60));
      }
      if (session.capturing || session.page.isClosed()) return;
    }
    if (!force && (this.sseSubscriberCounts.get(session.uid) || 0) === 0) return;

    session.capturing = true;
    try {
      session.currentUrl = session.page.url();
      session.pageTitle = await session.page.title().catch(() => '');
      const buf = await session.page.screenshot({ type: 'jpeg', quality: 58, timeout: 4500 });
      session.frameDataUrl = `data:image/jpeg;base64,${buf.toString('base64')}`;
      session.frameUpdatedAt = new Date().toISOString();
      this.emitSessionUpdate(session);
    } catch {
      // Page might be mid-navigation; next tick will capture cleanly
    } finally {
      session.capturing = false;
    }
  }

  private async createOrResetSession(params: {
    uid: string;
    accountId: string;
    accountLabel: string;
    username: string;
  }): Promise<ManagedSession> {
    const key = this.sessionKey(params.uid, params.accountId);
    this.archivedProofs.delete(key);
    const existing = this.sessions.get(key);
    if (existing) {
      await this.stopSession(params.uid, params.accountId);
    }

    const browser = await this.ensureBrowser();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 780 },
      locale: 'uz-UZ',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    });

    // Block heavy external analytics/chat trackers so pages become interactive quickly
    await context.route(
      /mc\.yandex|yandex\.ru\/metrika|google-analytics\.com|googletagmanager\.com|doubleclick\.net|jivosite|carrotquest|vk\.com\/rtrg|facebook\.net|amplitude\.com/i,
      (route) => route.abort().catch(() => {}),
    );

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
      currentOperation: 'Initializing isolated browser context',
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
    };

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
    }, 550);

    this.sessions.set(key, session);
    this.pushTimeline(session, 'info', 'Created isolated Chromium BrowserContext.');
    this.emitSessionUpdate(session);
    return session;
  }

  public async connectAccount(params: {
    uid: string;
    accountId: string;
    accountLabel: string;
    username: string;
    password: string;
    visitFeedAfterLogin?: boolean;
  }): Promise<SessionSnapshot> {
    const session = await this.createOrResetSession(params);

    try {
      session.status = 'connecting';
      session.currentOperation = 'Navigating to https://login.emaktab.uz/';
      this.pushTimeline(session, 'action', 'Navigating to https://login.emaktab.uz/');
      this.emitSessionUpdate(session);

      await session.page.goto('https://login.emaktab.uz/', {
        waitUntil: 'domcontentloaded',
        timeout: 15000,
      });

      const loginLocator = session.page.locator('input[name="login"]');
      const passLocator = session.page.locator('input[name="password"]');
      await loginLocator.waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});

      if ((await loginLocator.count()) === 0 || (await passLocator.count()) === 0) {
        const curUrl = session.page.url();
        if (isAllowedEmaktabUrl(curUrl) && !curUrl.includes('login.emaktab.uz')) {
          session.status = 'connected';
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
      void this.captureFrame(session, false);

      // Check whether CAPTCHA is visible BEFORE submitting — never bypass!
      const captchaInput = session.page.locator('input[name="Captcha.Input"]');
      const captchaVisible = (await captchaInput.count()) > 0 && (await captchaInput.isVisible());

      if (captchaVisible) {
        session.status = 'requires_action';
        session.currentOperation = 'CAPTCHA verification required — complete on Live Browser view';
        this.pushTimeline(
          session,
          'warning',
          'eMaktab requires CAPTCHA verification. Waiting for user interaction on live viewport.',
        );
        await this.captureFrame(session, true);
        return this.toSnapshot(session);
      }

      session.currentOperation = 'Submitting login form to eMaktab';
      this.pushTimeline(session, 'action', 'Submitting authentication form.');
      const submitBtn = session.page.locator('input[type="submit"].login__submit, button[type="submit"]').first();
      await Promise.all([
        session.page
          .waitForURL((u) => !u.href.includes('login.emaktab.uz'), { timeout: 9000 })
          .catch(() => {}),
        submitBtn.click(),
      ]);

      await session.page
        .waitForFunction(
          () => {
            const hasNav =
              document.querySelectorAll(
                'a[href*="marks"], a[href*="diary"], a[href*="kundalik"], a[href*="schedule"], a[href*="lessons"], a[href*="schools"]',
              ).length > 0;
            const bodyLen = (document.body?.innerText || '').trim().length;
            return (hasNav && bodyLen > 120) || Boolean(document.querySelector('input[name="Captcha.Input"], .field-validation-error, .validation-summary-errors'));
          },
          undefined,
          { timeout: 6500 },
        )
        .catch(() => {});
      await session.page.waitForTimeout(450);
      await this.evaluateAuthState(session);
      await this.captureFrame(session, true);

      // Fast portal last-login / mobile-device inspection + grades browsing sequence
      if ((session.status as SessionConnectionStatus) === 'connected') {
        await this.inspectPortalLoginActivity(session);
        if (params.visitFeedAfterLogin !== false) {
          await this.browseGradesSequence(session);
        }
      }

      return this.toSnapshot(session);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Browser connection failed.';
      session.status = 'error';
      session.lastError = msg;
      session.currentOperation = 'Connection failed';
      this.pushTimeline(session, 'error', msg);
      await this.captureFrame(session, true);
      return this.toSnapshot(session);
    }
  }

  private async waitForEmaktabHydration(session: ManagedSession, timeoutMs = 5500): Promise<void> {
    if (session.page.isClosed()) return;
    await session.page
      .waitForFunction(
        () => {
          const hasNav =
            document.querySelectorAll(
              'a[href*="marks"], a[href*="diary"], a[href*="kundalik"], a[href*="schedule"], a[href*="lessons"], a[href*="schools"], table',
            ).length > 0;
          const bodyLen = (document.body?.innerText || '').trim().length;
          return hasNav && bodyLen > 140;
        },
        undefined,
        { timeout: timeoutMs },
      )
      .catch(() => {});
  }

  private async browseGradesSequence(session: ManagedSession): Promise<void> {
    if (session.page.isClosed()) return;
    try {
      const curUrl = session.page.url();
      if (
        !curUrl.includes('userfeed') &&
        !curUrl.includes('marks') &&
        !curUrl.includes('diary') &&
        !curUrl.includes('kundalik')
      ) {
        await session.page
          .goto('https://emaktab.uz/userfeed', { waitUntil: 'domcontentloaded', timeout: 12000 })
          .catch(() => {});
      }

      await this.waitForEmaktabHydration(session, 6000);
      await session.page.waitForTimeout(450);
      await this.captureFrame(session, true);

      session.currentOperation = 'Stepping through recent grades on feed';
      this.pushTimeline(session, 'action', 'Scanning recent grades carousel on eMaktab feed.');
      this.emitSessionUpdate(session);

      // Step through the grades/marks carousel visibly on /userfeed (arrow > button next to grade cards)
      for (let step = 1; step <= 3; step++) {
        const clickedArrow = await session.page
          .evaluate(() => {
            const explicitSelectors = [
              '[class*="marks"] button[class*="next" i]',
              '[class*="marks"] [class*="arrow" i]',
              '[class*="mark" i] [class*="next" i]',
              '[class*="carousel"] button[class*="next" i]',
              '[class*="slider"] button[class*="next" i]',
              '[aria-label*="next" i]',
              '[aria-label*="вперед" i]',
              '[aria-label*="keyingi" i]',
            ];
            for (const sel of explicitSelectors) {
              const candidates = Array.from(document.querySelectorAll<HTMLElement>(sel));
              const visible = candidates.find((el) => {
                const r = el.getBoundingClientRect();
                return r.width >= 10 && r.height >= 10 && r.top >= 100 && r.top <= 620;
              });
              if (visible) {
                visible.click();
                return 'selector';
              }
            }

            // Fallback: look for circular SVG arrow button positioned near top-middle feed cards (y: 220..520, x: 340..660)
            const clickables = Array.from(
              document.querySelectorAll<HTMLElement>('button, a, [role="button"], span[class*="arrow" i], div[class*="arrow" i], div[class*="next" i]'),
            );
            const rightChevron = clickables.find((el) => {
              const r = el.getBoundingClientRect();
              const hasSvgOrChevron = Boolean(el.querySelector('svg')) || /^[>›→]$/.test((el.textContent || '').trim());
              return (
                hasSvgOrChevron &&
                r.width >= 16 &&
                r.width <= 54 &&
                r.height >= 16 &&
                r.height <= 54 &&
                r.top >= 220 &&
                r.top <= 520 &&
                r.left >= 340 &&
                r.left <= 700
              );
            });
            if (rightChevron) {
              rightChevron.click();
              return 'chevron';
            }
            return null;
          })
          .catch(() => null);

        if (!clickedArrow) break;
        session.currentOperation = `Advancing grades view (${step}/3)`;
        this.pushTimeline(session, 'action', `Advancing grade cards (${step}/3) on live viewport.`);
        await session.page.waitForTimeout(550);
        await this.captureFrame(session, true);
      }

      // 2. Navigate directly to Student Diary / Marks page (Дневник / Kundalik / Baholar / Оценки)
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
          .goto(gradesLink.href, { waitUntil: 'domcontentloaded', timeout: 12000 })
          .catch(() => {});
        await this.waitForEmaktabHydration(session, 5500);
        await session.page.waitForTimeout(450);
        await this.captureFrame(session, true);

        // If on diary page and there is an inner Marks / Grades / Quarter tab, step into it too
        const innerTab = await session.page
          .evaluate(() => {
            const links = Array.from(document.querySelectorAll('a[href]')) as HTMLAnchorElement[];
            const kws = ['оценки', 'baholar', 'marks', 'итог', 'chorak'];
            for (const kw of kws) {
              const found = links.find((a) => {
                const text = (a.textContent || '').toLowerCase();
                const href = (a.href || '').toLowerCase();
                return (
                  href.includes('emaktab.uz') &&
                  href !== window.location.href &&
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
            return null;
          })
          .catch(() => null);

        if (innerTab && isAllowedEmaktabUrl(innerTab.href)) {
          await session.page
            .goto(innerTab.href, { waitUntil: 'domcontentloaded', timeout: 10000 })
            .catch(() => {});
          await this.waitForEmaktabHydration(session, 4500);
          await session.page.waitForTimeout(450);
          await this.captureFrame(session, true);
        }

        // Scroll through the grades list/table so grades are clearly visible on screen
        await session.page.evaluate(() => window.scrollBy(0, 320)).catch(() => {});
        await session.page.waitForTimeout(350);
        await this.captureFrame(session, true);
      } else {
        // If no separate grades link was clicked, ensure feed is scrolled slightly to reveal grade cards clearly
        await session.page.evaluate(() => window.scrollBy(0, 140)).catch(() => {});
        await session.page.waitForTimeout(300);
        await this.captureFrame(session, true);
      }

      session.currentUrl = session.page.url();
      session.currentOperation = `Grades inspected (${session.currentUrl})`;
      this.pushTimeline(session, 'success', `Inspected student grades on ${session.currentUrl}`);
      this.emitSessionUpdate(session);
    } catch {
      // Non-fatal: keep authenticated session active even if grade navigation timed out
    }
  }

  private async inspectPortalLoginActivity(
    session: ManagedSession,
    deep = false,
  ): Promise<void> {
    if (session.page.isClosed()) return;
    try {
      const origin = new URL(session.page.url()).origin;
      if (!isAllowedEmaktabUrl(origin)) return;

      const extraction = await session.page.evaluate(async (probeDeep) => {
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

        const urlsToProbe = Array.from(discoveredUrls).slice(0, probeDeep ? 7 : 4);

        const fetchResults = await Promise.all(
          urlsToProbe.map(async (targetUrl) => {
            try {
              const ctrl = new AbortController();
              const timer = setTimeout(() => ctrl.abort(), probeDeep ? 3000 : 1800);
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
      }, deep);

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
    const captchaVisible = (await captchaInput.count()) > 0 && (await captchaInput.isVisible());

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
            '.message, .error, .field-validation-error, .validation-summary-errors, [class*="error"]',
          );
          const texts: string[] = [];
          candidates.forEach((el) => {
            const t = el.textContent?.trim();
            if (t && t.length > 2) texts.push(t);
          });
          return texts.slice(0, 3).join(' · ');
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
      session.status = 'connected';
      session.lastError = null;
      session.lastLoginAt = new Date().toISOString();
      session.currentOperation = 'Authenticated session active';
      this.pushTimeline(session, 'success', `Authenticated on ${url}`);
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
    const clampedX = Math.max(0, Math.min(1280, Math.round(x)));
    const clampedY = Math.max(0, Math.min(780, Math.round(y)));
    await session.page.mouse.click(clampedX, clampedY);
    this.pushTimeline(session, 'action', `Clicked viewport at (${clampedX}, ${clampedY}).`);
    await session.page.waitForTimeout(700);
    await this.evaluateAuthState(session);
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
      await session.page.keyboard.type(text, { delay: 25 });
      this.pushTimeline(session, 'action', 'Typed input into focused element on live page.');
    }
    if (submitEnter) {
      await session.page.keyboard.press('Enter');
      this.pushTimeline(session, 'action', 'Pressed Enter on live page.');
      await session.page.waitForTimeout(1200);
      await this.evaluateAuthState(session);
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
    await session.page.waitForTimeout(800);
    await this.evaluateAuthState(session);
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
